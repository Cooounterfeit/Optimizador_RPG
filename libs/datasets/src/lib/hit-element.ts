/**
 * De que elemento es cada golpe, y por tanto que bono de dano aplica.
 *
 * POR QUE EXISTE
 * --------------
 * El bono de dano de un golpe depende de SU elemento, no del elemento del
 * personaje. Hoy la plantilla usa el flag del personaje (`base_sel_cryo`) para
 * todos sus golpes, y eso hace dos cosas mal:
 *
 *   1. **Suma cuando deberia elegir.** Eula lleva `sel_cryo` y `sel_physical`
 *      activos a la vez, asi que `cryo_dmg_ + physical_dmg_` se suman. En el
 *      juego son excluyentes: su normal es fisico y su burst es criogenico.
 *      Medido: 4 personajes (Razor, Xinyan, Eula, Freminet).
 *
 *   2. **Confunde los golpes fisicos de un personaje elemental.** El normal de
 *      Hu Tao es fisico y el de un catalizador nunca lo es, pero ambos reciben
 *      el bono del elemento del personaje.
 *
 * LA REGLA DEL JUEGO, que es lo que se codifica aqui:
 *
 *   - **Catalizador**: todo su dano es elemental. Nunca fisico.
 *   - **Resto**: normal, cargado y caida son FISICOS; habilidad y burst son del
 *     elemento del personaje.
 *   - **Infusion**: un talento puede convertir los golpes fisicos en elementales
 *     (Ayaka, Hu Tao, Yoimiya...). Eso no se puede deducir del dataset: es una
 *     decision del jugador y se declara con un condicional.
 */

/** Elemento de un golpe. `physical` es ausencia de elemento. */
export type HitElement =
  | 'physical'
  | 'pyro'
  | 'hydro'
  | 'electro'
  | 'cryo'
  | 'anemo'
  | 'geo'
  | 'dendro';

/** Stat del bono de dano que corresponde a cada elemento. */
export const DMG_BONUS_STAT: Record<HitElement, string> = {
  physical: 'physical_dmg_',
  pyro: 'pyro_dmg_',
  hydro: 'hydro_dmg_',
  electro: 'electro_dmg_',
  cryo: 'cryo_dmg_',
  anemo: 'anemo_dmg_',
  geo: 'geo_dmg_',
  dendro: 'dendro_dmg_',
};

/** Flags del perfil que declaran el elemento del personaje. */
const ELEMENT_FLAG: Record<Exclude<HitElement, 'physical'>, string> = {
  pyro: 'sel_pyro',
  hydro: 'sel_hydro',
  electro: 'sel_electro',
  cryo: 'sel_cryo',
  anemo: 'sel_anemo',
  geo: 'sel_geo',
  dendro: 'sel_dendro',
};

/** Habilidades cuyos golpes son fisicos por defecto. */
const HABILIDADES_FISICAS = new Set(['normal', 'charged', 'plunge']);

/**
 * Elemento de un golpe.
 *
 * @param habilidad `normal`, `skill`, `burst`, `charged`, `plunge`.
 * @param base      los stats del perfil, donde viven los flags `sel_*` y `wt_*`.
 * @param infusion  la infusion activa, si la hay: `null` es sin infusion.
 *
 * La infusion manda sobre todo lo demas: es exactamente lo que hace en el juego,
 * convertir en elemental lo que seria fisico.
 */
export function hitElement(
  habilidad: string,
  base: Record<string, number> | undefined,
  infusion: HitElement | null = null,
): HitElement {
  if (infusion && infusion !== 'physical') return infusion;

  const b = base ?? {};

  /**
   * Un catalizador no tiene golpes fisicos: hasta su ataque normal hace dano
   * elemental. Es la unica regla que depende del arma y no de la habilidad.
   */
  if (b.wt_catalyst === 1) return elementoDelPerfil(b) ?? 'physical';

  if (HABILIDADES_FISICAS.has(habilidad)) return 'physical';

  return elementoDelPerfil(b) ?? 'physical';
}

/**
 * Elemento declarado por los flags del perfil.
 *
 * Si el dataset marcara mas de uno (que es el defecto que este modulo arregla),
 * gana el que no sea fisico: el elemento del personaje es uno solo.
 */
function elementoDelPerfil(base: Record<string, number>): HitElement | null {
  for (const [elemento, flag] of Object.entries(ELEMENT_FLAG)) {
    if (base[flag] === 1) return elemento as HitElement;
  }
  return null;
}

/** Formula del bono de dano de un golpe, dado su elemento y su habilidad. */
export function dmgBonusFormula(elemento: HitElement, habilidad: string): string {
  const stat = DMG_BONUS_STAT[elemento];
  const porHabilidad: Record<string, string> = {
    normal: 'dmg_normal_',
    charged: 'dmg_charged_',
    plunge: 'dmg_plunge_',
    skill: 'dmg_skill_',
    burst: 'dmg_burst_',
  };
  const especifico = porHabilidad[habilidad];
  return especifico ? `allDmg_ + ${stat} + ${especifico}` : `allDmg_ + ${stat}`;
}

/** Los golpes que un catalizador nunca tiene: sirve para validar. */
export function tieneGolpesFisicos(base: Record<string, number> | undefined): boolean {
  return base?.wt_catalyst !== 1;
}

/** Infusión declarada por el autor: perfil -> elemento, o ausente. */
export type InfusionConfig = Record<string, HitElement>;

/**
 * Infusión de un perfil, si la plantilla la declara.
 *
 * POR QUE SE DECLARA Y NO SE DEDUCE
 * ---------------------------------
 * Si un personaje infunde no se puede leer del dataset de talentos: está en el
 * texto de la pasiva, en prosa. Y aunque se pudiera, la infusión es una DECISIÓN
 * del jugador: Ayaka puede pegar físico si no usa su dash. Por eso es un dato
 * declarado, no inferido: se activa cuando el jugador dice que la tiene puesta.
 *
 * Devuelve `null` cuando el perfil no la declara, que es el caso normal.
 */
export function infusionDe(
  config: InfusionConfig | undefined,
  perfilId: string | undefined,
): HitElement | null {
  if (!config || !perfilId) return null;
  return config[perfilId] ?? null;
}
