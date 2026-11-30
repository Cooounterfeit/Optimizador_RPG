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

const STATS = ['hp_', 'atk_', 'critRate_', 'critDMG_', 'eleMas'] as const;
const SLOTS = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const;

/** Los maximos de una pieza de 5 estrellas al nivel 20. */
const MAX_STAT = { hp_: 46.6, atk_: 46.6, critRate_: 31.1, critDMG_: 62.2, eleMas: 187 };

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
      { id: 'hp_', name: 'HP%', unit: 'percent' },
      { id: 'atk_', name: 'ATK%', unit: 'percent' },
      { id: 'critRate_', name: 'Crit Rate', unit: 'percent' },
      { id: 'critDMG_', name: 'Crit DMG', unit: 'percent' },
      { id: 'eleMas', name: 'EM', unit: 'flat' },
    ],
    slots: SLOTS.map((id) => ({ id, name: id })),
    sets: [],
    derived: [
      { id: 'totalAtk', name: 'Total ATK', formula: 'base_atk_ * (1 + atk_ / 100)' },
      { id: 'critEff', name: 'Effective crit', formula: 'min(base_critRate_ + critRate_, 100)' },
      { id: 'critMult', name: 'Crit multiplier', formula: '1 + critEff / 100 * critDMG_ / 100' },
      { id: 'reaction', name: 'Reaction bonus', formula: '1 + 2.78 * eleMas / (eleMas + 1400)' },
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
        name: 'DPS sin tope',
        description: 'Sin el min(): monotono, cota rapida. Sirve de control.',
        kind: 'nonlinear',
        formula:
          'totalAtk * (1 + critRate_ / 100 * critDMG_ / 100) * reaction * defFactor * resFactor',
      },
    ],
    baseProfiles: [
      {
        id: 'hero',
        name: 'Hero',
        base: { atk_: 900, critRate_: 5, critDMG_: 50, hp_: 12000, eleMas: 0 },
      },
    ],
    constrainableStats: ['critRate_', 'critDMG_', 'eleMas', 'atk_'],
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
