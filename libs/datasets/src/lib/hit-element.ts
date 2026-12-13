/**
 * De que elemento es cada golpe, y por tanto que bono de dano aplica.
 *
 * LA REGLA DEL JUEGO, que es lo que se codifica aqui:
 *
 *   - Un arma que hace dano elemental siempre (el catalizador en este juego): todo su
 *     dano es elemental. Nunca fisico.
 *   - El resto: normal, cargado y caida son fisicos; habilidad y burst son del elemento
 *     del personaje.
 *   - Una infusion convierte los golpes fisicos en elementales. Es una decision del
 *     jugador, asi que se declara aparte y no se deduce.
 *
 * ESTE MODULO NO CONOCE NINGUN ELEMENTO
 * -------------------------------------
 * Antes tenia una lista fija de elementos y un mapa de stats. Eso es dato de un
 * juego concreto, y el motor no puede saberlo: la guardia `check:genres` lo prohibe, y
 * con razon. Un juego con tres elementos o con doce debe funcionar igual.
 *
 * Todo se deriva de la convencion que la plantilla declara:
 *
 *   `sel_<clave>`   el flag que marca el elemento del personaje
 *   `<clave>_dmg_`  el stat del bono de dano de ese elemento
 *   `wt_<algo>`     los flags de tipo de arma
 *
 * Si un juego no declara `sel_*`, el elemento de sus golpes elementales es
 * DESCONOCIDO y el termino del elemento no se emite: no se inventa un bono.
 */

import { PHYSICAL_ELEMENT_POR_DEFECTO } from '@zenith/shared-types';

/**
 * La ausencia de elemento: un golpe al que no le toca bono de elemento.
 *
 * NO ES UN NOMBRE DE STAT. Antes valia `'physical'`, y como el stat del bono se
 * construye con `<clave>_dmg_`, un juego sin elementos emitia `physical_dmg_` en
 * todas sus formulas: un stat que su plantilla no declara y que rompe el calculo.
 * Una cadena vacia no construye ningun stat, asi que no hay nada que emitir.
 */
export const SIN_ELEMENTO = '';

/**
 * La clave del elemento de los golpes que NO son elementales.
 *
 * Es un DEFECTO, no una regla: la plantilla lo declara en
 * `talentVars.physicalElement`. Sin declararlo se usa el de las plantillas
 * publicadas, para que sus numeros no se muevan.
 */
export const ELEMENTO_FISICO_POR_DEFECTO = PHYSICAL_ELEMENT_POR_DEFECTO;

const PREFIJO_SEL = 'sel_';

/**
 * El stat del bono de dano de una clave de elemento. Derivado, no una tabla.
 *
 * Sin clave no hay stat: el centinela `SIN_ELEMENTO` no puede producir un
 * `_dmg_` que ninguna plantilla declara.
 */
export const bonusStatDe = (clave: string): string => (clave ? `${clave}_dmg_` : SIN_ELEMENTO);

/**
 * Habilidades cuyos golpes son fisicos por defecto.
 *
 * ES UN DEFECTO, NO UNA REGLA. Es la estructura de un juego de accion con ataque
 * normal, cargado y en caida; otro juego puede no tener cargado, o tener dos
 * normales. La plantilla lo declara en `talentVars.physicalAbilities` y esta lista
 * solo se usa cuando no lo declara, para no mover numeros ya verificados.
 */
export const HABILIDADES_FISICAS_POR_DEFECTO: readonly string[] = ['normal', 'charged', 'plunge'];

/**
 * La clave de elemento que el perfil declara con sus flags `sel_<clave>`.
 *
 * Se leen los flags del propio perfil, asi que no hace falta saber que elementos existen.
 * Si hay varias, gana la primera que no sea la de los golpes NO elementales: el
 * elemento del personaje es uno solo, y el dataset que traiga dos es el defecto que
 * este modulo arregla.
 *
 * QUE CLAVE ES LA NO ELEMENTAL LO DICE LA PLANTILLA
 * ------------------------------------------------
 * Antes se saltaba el literal `'physical'`; ahora se salta la clave que declara la
 * plantilla (`talentVars.physicalElement`) y que se pasa aqui. Asi un juego que
 * llame `fisico` a su dano no elemental no tiene que ver su nombre en el motor.
 *
 * Sin flags devuelve `null`: el elemento es DESCONOCIDO, no fisico.
 */
export function elementoDelPerfil(
  base: Record<string, number> | undefined,
  /** Clave del elemento de los golpes no elementales, segun la plantilla. */
  elementoFisico: string = ELEMENTO_FISICO_POR_DEFECTO,
): string | null {
  const b = base ?? {};
  for (const clave of Object.keys(b)) {
    if (!clave.startsWith(PREFIJO_SEL) || b[clave] !== 1) continue;
    const elemento = clave.slice(PREFIJO_SEL.length);
    if (elemento === elementoFisico) continue;
    return elemento;
  }
  return null;
}

/**
 * Si el perfil pega siempre elemental.
 *
 * EL MOTOR NO SABE QUE ARMAS EXISTEN
 * ----------------------------------
 * Antes esto era `base?.wt_catalyst === 1`: el motor conocia el nombre de un tipo de arma
 * de un juego concreto. La plantilla declara ahora, en `alwaysElemental`, que flags del
 * perfil significan "este personaje nunca pega fisico". Asi el motor lee una lista y no
 * un nombre.
 *
 * Si la lista esta vacia o no existe, ningun perfil pega siempre elemental, que es el
 * default correcto para un juego sin esa regla.
 */
const pegaSiempreElemental = (
  base: Record<string, number> | undefined,
  siempreElemental: readonly string[] | undefined,
): boolean => {
  if (!base || !siempreElemental?.length) return false;
  return siempreElemental.some((flag) => base[flag] === 1);
};

/**
 * Elemento de un golpe.
 *
 * @param habilidad `normal`, `skill`, `burst`, `charged`, `plunge`.
 * @param base      los stats del perfil, donde viven los flags `sel_*` y `wt_*`.
 * @param infusion  la clave del elemento activo, si la hay.
 *
 * La infusion manda sobre todo lo demas: es exactamente lo que hace, convertir en
 * elemental lo que seria fisico.
 *
 * DOS RESULTADOS, NO UNO
 * ----------------------
 * `SIN_ELEMENTO` (`''`) significa "a este golpe no le toca bono de elemento": ni un
 * stat inventado ni el de otro juego. Es lo que devuelve un perfil del que no se
 * sabe el elemento (sin flags `sel_*`, o con la plantilla cruda sin hidratar), y
 * `dmgBonusFormula` lo traduce a "sin termino de elemento".
 */
export function hitElement(
  habilidad: string,
  base: Record<string, number> | undefined,
  infusion: string | null = null,
  siempreElemental?: readonly string[],
  /** Las que la plantilla declara fisicas (`talentVars.physicalAbilities`). */
  fisicas: readonly string[] = HABILIDADES_FISICAS_POR_DEFECTO,
  /** El elemento de los golpes no elementales, segun la plantilla. */
  elementoFisico: string = ELEMENTO_FISICO_POR_DEFECTO,
): string {
  if (infusion && infusion !== SIN_ELEMENTO) return infusion;

  if (pegaSiempreElemental(base, siempreElemental)) {
    return elementoDelPerfil(base, elementoFisico) ?? SIN_ELEMENTO;
  }

  /**
   * Un golpe declarado NO elemental usa la clave de la plantilla: es su tipo de
   * dano, no un hueco. Los elementales, en cambio, no se inventan: sin `sel_*` no
   * hay elemento que valga.
   */
  if (fisicas.includes(habilidad)) return elementoFisico;

  return elementoDelPerfil(base, elementoFisico) ?? SIN_ELEMENTO;
}

/**
 * Las claves de habilidad que tienen stat de bono propio.
 *
 * DEFECTO, NO REGLA, por el mismo motivo que `HABILIDADES_FISICAS_POR_DEFECTO`: es
 * la estructura de las habilidades de un juego de accion. La plantilla declara las
 * suyas en `talentVars.abilitiesWithBonus`; sin declararlas se usan estas, para no
 * mover numeros ya verificados.
 *
 * POR QUE HACE FALTA UNA LISTA
 * ----------------------------
 * La validacion del motor rechaza una formula que nombre una variable inexistente
 * (`E_FORMULA`). Si se añadiera `dmg_<habilidad>_` a ciegas, un parametro que no fuera un
 * golpe (un enfriamiento, un coste) generaria `dmg_cd_`, que no existe, y la plantilla
 * entera dejaria de compilar.
 */
export const HABILIDADES_CON_BONO_POR_DEFECTO: readonly string[] = ['normal', 'charged', 'plunge', 'skill', 'burst'];

/**
 * Formula del bono de dano de un golpe, dado su elemento y su habilidad.
 *
 * TRES claves, y las tres se DERIVAN de la convencion de la plantilla:
 *
 *   `allDmg_`                el bono general
 *   `<elemento>_dmg_`        el bono del elemento que da el EQUIPO
 *   `base_<elemento>_dmg_`   el bono del elemento que da el PERSONAJE (su ascension)
 *   `dmg_<habilidad>_`       el bono del tipo de golpe, solo si la habilidad lo tiene
 *
 * POR QUE HACE FALTA `base_<elemento>_dmg_`
 * -----------------------------------------
 * El motor separa a proposito lo que aporta el equipo de lo que aporta el personaje:
 * `dendro_dmg_` es la pieza y `base_dendro_dmg_` es la ascension. Las formulas de los
 * derivados (`dmgBonusSkill`) suman las dos, pero ESTA funcion escribe su propia lista de
 * terminos para el golpe, y se dejaba la del personaje fuera.
 *
 * Medido: el golpe usaba 62,6 % de bono (16 de la pasiva del arma + 46,6 de la pieza) donde
 * el panel de referencia muestra 91,4 % (los mismos mas 28,8 de la ascension). Un 24 % de
 * dano de menos.
 *
 * A Eula y Zhongli no les afectaba porque sus golpes normales son fisicos, y el bono fisico
 * del personaje vale 0: el termino que faltaba se anulaba solo.
 *
 * SOLO SE NOMBRA LO QUE LA PLANTILLA DECLARA
 * ------------------------------------------
 * Antes se escribian los tres terminos a ciegas. Un juego sin `allDmg_` recibia una
 * formula que nombra `allDmg_`, y como el motor valida las formulas al compilar, la
 * plantilla entera dejaba de calcular. Ahora cada termino se emite solo si su stat
 * esta en `stats`; si no queda ninguno, el bono es `0` (ni `allDmg_` ni un nombre
 * inventado).
 *
 * `stats` es opcional: sin el no se filtra nada, que es el comportamiento de
 * siempre, para no cambiar a quien ya llamaba a esta funcion.
 */
export function dmgBonusFormula(
  elemento: string,
  habilidad: string,
  /** Las que la plantilla declara con bono propio (`talentVars.abilitiesWithBonus`). */
  conBono: readonly string[] = HABILIDADES_CON_BONO_POR_DEFECTO,
  /** Ids de las estadisticas que la plantilla declara. Sin esto, no se filtra. */
  stats?: ReadonlySet<string>,
): string {
  const existe = (id: string): boolean => !stats || stats.has(id);

  const terminos: string[] = [];
  if (existe('allDmg_')) terminos.push('allDmg_');

  /**
   * El elemento del EQUIPO y el del PERSONAJE van juntos entre parentesis porque
   * son el multiplicador del mismo elemento. Con `SIN_ELEMENTO` no hay ninguno:
   * un golpe sin elemento no recibe `_dmg_` de ningun sitio.
   */
  if (elemento && elemento !== SIN_ELEMENTO) {
    const stat = bonusStatDe(elemento);
    if (existe(stat)) terminos.push(`(${stat} + base_${stat})`);
  }

  const statHabilidad = `dmg_${habilidad}_`;
  if (conBono.includes(habilidad) && existe(statHabilidad)) terminos.push(statHabilidad);

  return terminos.length ? terminos.join(' + ') : '0';
}

/** Si el perfil puede tener golpes fisicos. Sirve para validar. */
export function tieneGolpesFisicos(
  base: Record<string, number> | undefined,
  siempreElemental?: readonly string[],
): boolean {
  return !pegaSiempreElemental(base, siempreElemental);
}

/** Infusión declarada por el autor: perfil -> clave de elemento, o ausente. */
export type InfusionConfig = Record<string, string>;

/**
 * Infusión de un perfil, si la plantilla la declara.
 *
 * POR QUE SE DECLARA Y NO SE DEDUCE
 * ---------------------------------
 * Si un personaje infunde esta en el texto de una pasiva, en prosa. Y aunque se pudiera
 * leer, la infusión es una DECISION del jugador: el personaje puede pegar fisico si no
 * usa su dash. Por eso es un dato declarado, no inferido.
 *
 * Devuelve `null` cuando el perfil no la declara, que es el caso normal.
 */
export function infusionDe(
  config: InfusionConfig | undefined,
  perfilId: string | undefined,
): string | null {
  if (!config || !perfilId) return null;
  return config[perfilId] ?? null;
}
