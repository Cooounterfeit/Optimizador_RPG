import type { GameTemplate, Item } from '@zenith/shared-types';

/**
 * Banco de prueba con la FORMA de un juego gacha real
 * ==================================================
 * No reproduce ningun juego concreto: reproduce su ESTRUCTURA, que es lo que
 * pone a prueba al motor.
 *
 *  - Cinco ranuras con N piezas cada una, del orden de magnitud de un inventario
 *    real de artefactos.
 *  - Derivados encadenados, como una formula de dano (total -> critico ->
 *    reaccion -> defensa -> resistencia).
 *  - Una curva con rendimientos decrecientes, `em / (em + 1400)`, que es donde
 *    la cota por intervalos tiene que trabajar.
 *  - Un TOPE con `min()`, que es lo que rompe la monotonia y cambia la cota de
 *    "esquina" a "intervalos".
 *  - Un segundo objetivo SIN ese tope, para poder comparar los dos caminos.
 *
 * Una sola funcion construye plantilla y piezas a la vez: dos generadores con la
 * misma logica copiada se desincronizan el dia que uno cambie, y entonces la
 * medicion compara cosas distintas sin avisar.
 */

export interface BenchOptions {
  /** Piezas por ranura. */
  perSlot?: number;
  /** Semilla pseudoaleatoria, para que dos ejecuciones den lo mismo. */
  seed?: number;
  /** Desviacion de los subtats, relativa al maximo de cada stat. */
  spread?: number;
}

export interface BenchFixture {
  template: GameTemplate;
  items: Item[];
}

/**
 * Nombres de ranura sinteticos: `slot_a`..`slot_e`.
 *
 * Antes eran los de un juego concreto. El motor no los
 * mira —trata una ranura como una clave opaca—, asi que nombrarlos con el juego
 * solo servia para que la libreria generica supiera que juego es. El numero de
 * ranuras (cinco) si es deliberado: es el orden de magnitud de un inventario
 * real, que es lo que pone a prueba al motor.
 */
const STATS = ['stat_a', 'stat_b', 'stat_c', 'stat_d', 'stat_e'] as const;
const SLOTS = ['slot_a', 'slot_b', 'slot_c', 'slot_d', 'slot_e'] as const;

/** Maximos sinteticos: el orden de magnitud de una pieza al nivel tope. */
const MAX_STAT = {
  'stat_a': 47,
  'stat_b': 47,
  'stat_c': 31,
  'stat_d': 62,
  'stat_e': 187,
} as Record<string, number>;

/** Generador congruencial lineal: barato, reproducible y suficiente aqui. */
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function benchmarkFixture(options: BenchOptions = {}): BenchFixture {
  const perSlot = options.perSlot ?? 200;
  const seed = options.seed ?? 42;
  const spread = options.spread ?? 0.55;
  const random = makeRandom(seed);

  const items: Item[] = [];
  for (const slot of SLOTS) {
    for (let i = 0; i < perSlot; i++) {
      const stats: Record<string, number> = {};
      // Principal alto y dos subtats menores: la forma de una pieza real.
      const mainStat = STATS[Math.floor(random() * STATS.length)];
      stats[mainStat] = MAX_STAT[mainStat] * (0.85 + 0.15 * random());
      for (const stat of STATS) {
        if (stat === mainStat) continue;
        if (random() < 0.5) continue;
        stats[stat] = MAX_STAT[stat] * spread * random();
      }
      items.push({
        id: `${slot}-${i}`,
        slot,
        setId: null,
        name: `${slot} ${i}`,
        rarity: 5,
        level: 20,
        stats,
      });
    }
  }

  const template: GameTemplate = {
    schemaVersion: '0.1',
    gameId: 'benchmark',
    name: 'Benchmark',
    description: 'Plantilla generada para medir el motor. No es un juego real.',
    stats: [
      { id: 'stat_a', name: 'A%', unit: 'percent' },
      { id: 'stat_b', name: 'B%', unit: 'percent' },
      { id: 'stat_c', name: 'C%', unit: 'percent' },
      { id: 'stat_d', name: 'D%', unit: 'percent' },
      { id: 'stat_e', name: 'E', unit: 'flat' },
    ],
    slots: SLOTS.map((id) => ({ id, name: id })),
    sets: [],
    derived: [
      { id: 'totalAtk', name: 'Total A', formula: 'base_stat_b * (1 + stat_b / 100)' },
      { id: 'critEff', name: 'Effective C', formula: 'min(base_stat_c + stat_c, 100)' },
      { id: 'critMult', name: 'C multiplier', formula: '1 + critEff / 100 * stat_d / 100' },
      { id: 'reaction', name: 'Reaction bonus', formula: '1 + 2.78 * stat_e / (stat_e + 1400)' },
      {
        id: 'defFactor',
        name: 'Defence factor',
        formula: '190 / (200 * (1 - ctx_enemyDefRed) + 190)',
      },
      { id: 'resFactor', name: 'Resistance factor', formula: '1 - ctx_enemyRes / 100' },
    ],
    objectives: [
      {
        id: 'dps',
        name: 'DPS',
        description: 'Dano por golpe con critico promedio. Tiene un TOPE, asi que no es monotono.',
        kind: 'nonlinear',
        formula: 'totalAtk * critMult * reaction * defFactor * resFactor',
      },
      {
        id: 'dpsCrit',
        name: 'Objective sin tope',
        description: 'Sin el min(): monotono, cota rapida. Sirve de control.',
        kind: 'nonlinear',
        formula:
          'totalAtk * (1 + stat_c / 100 * stat_d / 100) * reaction * defFactor * resFactor',
      },
    ],
    baseProfiles: [
      {
        id: 'hero',
        name: 'Hero',
        base: { stat_b: 900, stat_c: 5, stat_d: 50, stat_a: 12000, stat_e: 0 },
      },
    ],
    constrainableStats: ['stat_c', 'stat_d', 'stat_e', 'stat_b'],
    context: {
      values: {
        enemyDefRed: { label: 'Enemy defence reduction', default: 0, min: -1, max: 1 },
        enemyRes: { label: 'Enemy resistance', default: 10, min: -100, max: 100 },
      },
      conditionals: {},
    },
  };

  return { template, items };
}
