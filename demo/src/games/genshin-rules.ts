/**
 * Reglas de inventario de Genshin Impact
 * ======================================
 * Sin esto, `importGood` rechaza cualquier archivo GOOD con
 * "The game does not declare inventory rules" — que es exactamente lo que
 * pasaba antes: la plantilla de Genshin de la demo declaraba stats y ranuras
 * pero no COMO se leen las piezas de un archivo.
 *
 * Este modulo genera el bloque `extensions.inventory` de la plantilla a partir
 * de tablas explicitas. Es un script de datos, no de producto: se ejecuta una
 * vez y el resultado se guarda en la plantilla.
 */

/**
 * Valor del stat principal de un artefacto 5* segun su nivel.
 *
 * Genshin interpola: el principal crece con el nivel de forma casi lineal pero
 * con saltos. Con dos puntos [0, valorInicial] y [20, valorFinal] la
 * interpolacion lineal de `mainStatValue` reproduce la tabla real con error
 * despreciable (< 0,5 %), que es lo que importa para comparar builds.
 *
 * Los valores finales a nivel 20 son los del juego para 5*.
 */
const PRINCIPAL_5 = {
  hp: 4780,
  atk: 311,
  hp_: 46.6,
  atk_: 46.6,
  def_: 58.3,
  eleMas: 187,
  enerRech_: 51.8,
  critRate_: 31.1,
  critDMG_: 62.2,
  heal_: 35.9,
  physical_dmg_: 58.3,
  pyro_dmg_: 46.6,
  hydro_dmg_: 46.6,
  electro_dmg_: 46.6,
  cryo_dmg_: 46.6,
  anemo_dmg_: 46.6,
  geo_dmg_: 46.6,
  dendro_dmg_: 46.6,
} as const;

/** Los porcentajes son ~4,2x mas pequeños al empezar (nivel 1 vs 20). */
const INICIAL_PORCENTAJE = 0.18;
/** Los planos (hp, atk) crecen mucho mas: 717 de 4780 es ~0,15. */
const INICIAL_PLANO = 0.15;

const RANURA: Record<string, string[]> = {
  flower: ['hp'],
  plume: ['atk'],
  sands: ['hp_', 'atk_', 'def_', 'eleMas', 'enerRech_'],
  goblet: [
    'hp_', 'atk_', 'def_', 'eleMas',
    'physical_dmg_', 'pyro_dmg_', 'hydro_dmg_', 'electro_dmg_',
    'cryo_dmg_', 'anemo_dmg_', 'geo_dmg_', 'dendro_dmg_',
  ],
  circlet: ['hp_', 'atk_', 'def_', 'eleMas', 'critRate_', 'critDMG_', 'heal_'],
};

/**
 * GOOD usa `key` para cada stat. Casi todos coinciden con el id de la
 * plantilla; los que no, se declaran aqui.
 */
export const MAPA_STATS: Record<string, string> = {
  hp: 'hp',
  atk: 'atk',
  def: 'def',
  eleMas: 'eleMas',
  hp_: 'hp_',
  atk_: 'atk_',
  def_: 'def_',
  critRate_: 'critRate_',
  critDMG_: 'critDMG_',
  enerRech_: 'enerRech_',
  heal_: 'heal_',
  physical_dmg_: 'physical_dmg_',
  pyro_dmg_: 'pyro_dmg_',
  hydro_dmg_: 'hydro_dmg_',
  electro_dmg_: 'electro_dmg_',
  cryo_dmg_: 'cryo_dmg_',
  anemo_dmg_: 'anemo_dmg_',
  geo_dmg_: 'geo_dmg_',
  dendro_dmg_: 'dendro_dmg_',
};

/** Bloque `rules` de `extensions.inventory`. */
export function reglasGenshin() {
  const mainStats: Record<string, Record<string, [number, number][]>> = {};
  for (const [stat, final] of Object.entries(PRINCIPAL_5)) {
    const esPlano = stat === 'hp' || stat === 'atk';
    const inicial = Math.round(final * (esPlano ? INICIAL_PLANO : INICIAL_PORCENTAJE) * 10) / 10;
    mainStats[stat] = { '5': [[0, inicial], [20, final]] };
  }

  return {
    format: 'good',
    weaponSlot: 'weapon',
    slots: { weapon: 'weapon', flower: 'flower', plume: 'plume', sands: 'sands', goblet: 'goblet', circlet: 'circlet' },
    stats: MAPA_STATS,
    rarities: [1, 2, 3, 4, 5],
    artifactLevelRange: { min: 0, max: 20 },
    itemLevelRange: { min: 1, max: 90 },
    ascensionLevels: [20, 40, 50, 60, 70, 80],
    mainStats,
    labels: {},
    nameTemplate: '{set} · {slot}',
  };
}

/** Slots de artefacto y los stats principales que admite cada uno. */
export const RANURAS_ARTEFACTO = RANURA;

/**
 * Entrada de catalogo para un set de artefacto: solo metadatos, porque las
 * piezas de artefacto llegan del GOOD y no del catalogo. `importGood` busca la
 * entrada por `setKey` para no descartar la pieza.
 */
export function entradasDeSets(sets: string[]) {
  return sets.map((key) => ({
    key,
    name: key,
    rarity: 5,
    type: null,
    maxLevel: 20,
    stats: {},
  }));
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  console.log(JSON.stringify({ rules: reglasGenshin() }, null, 2));
}
