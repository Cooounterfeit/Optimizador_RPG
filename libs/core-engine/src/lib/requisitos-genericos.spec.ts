import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * EL MOTOR NO SABE COMO SE LLAMA NADA: LO DECLARA LA PLANTILLA.
 *
 * QUE FIJAN ESTAS PRUEBAS
 * -----------------------
 * 1. `declaradas[].requires` es un MAPA LIBRE. `{ ascension: 2 }` sigue valiendo
 *    (la plantilla de referencia llama asi a su clave) y un juego de rangos escribe
 *    `{ rango: 3 }` sin tocar el esquema.
 * 2. `context.values[*].from.profileKey` saca un valor de contexto de la BASE
 *    del perfil. Antes el motor tenia dos literales (`char_level` y
 *    `char_res_shred`) y los resolvia por igualdad exacta de nombre.
 * 3. Las dos claves heredadas siguen funcionando SIN `from`: es la doble lectura
 *    de las plantillas ya publicadas, y es lo que mantiene los numeros de
 *    paridad donde estan.
 */

/** Plantilla minima: un stat que se acumula y un objetivo que lo expone. */
const plantilla = (base: Record<string, number>): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [{ id: 'atk_', name: 'ATK%', unit: 'percent', aggregate: 'sum', group: 'offense' }],
    slots: [],
    sets: [],
    derived: [],
    objectives: [
      { id: 'bonus', name: 'Bonus', kind: 'linear', monotonic: true, decimals: 2, formula: 'atk_' },
    ],
    baseProfiles: [{ id: 'p', name: 'P', base }],
    constrainableStats: [],
    context: { values: {}, conditionals: {} },
  }) as unknown as GameTemplate;

const con = (t: GameTemplate, extra: Record<string, unknown>): GameTemplate =>
  ({ ...t, ...extra }) as unknown as GameTemplate;

/** Una pasiva que suma 20 a `atk_`, con los requisitos que se quieran. */
const pasiva = (requires?: Record<string, number>) => ({
  p: [
    {
      id: 'x',
      name: 'X',
      ...(requires ? { requires } : {}),
      effects: [{ kind: 'stat', statId: 'atk_', value: 20 }],
    },
  ],
});

const valor = (
  t: GameTemplate,
  context?: Record<string, number>,
  talentValues?: Record<string, number[]>,
): number => {
  const r = solve({
    template: t,
    items: [],
    profileId: 'p',
    objectiveId: t.objectives[0].id,
    constraints: [],
    topN: 1,
    skills: {},
    ...(context ? { context } : {}),
    ...(talentValues ? { talentValues } : {}),
  });
  return r.builds?.[0]?.score ?? NaN;
};

describe('`requires` es un mapa libre: la clave la pone el juego', () => {
  it('una clave propia del juego filtra igual que `ascension`', () => {
    /** Perfil con `rango: 2` y la pasiva pidiendo 3: no cuenta. */
    const t = con(plantilla({ atk_: 0, rango: 2 }), { declaradas: pasiva({ rango: 3 }) });
    expect(valor(t)).toBe(0);

    const cumple = con(plantilla({ atk_: 0, rango: 3 }), { declaradas: pasiva({ rango: 3 }) });
    expect(valor(cumple)).toBeCloseTo(20, 6);
  });

  /**
   * El requisito puede depender de la BUSQUEDA (`ctx_<clave>`), no solo del
   * personaje: un efecto que solo existe en un modo concreto.
   */
  it('la clave que no esta en el perfil se busca en el contexto', () => {
    const t = con(plantilla({ atk_: 0 }), {
      declaradas: pasiva({ modo: 1 }),
      context: { values: { modo: { label: 'Modo', default: 0, min: 0, max: 1 } }, conditionals: {} },
    });
    expect(valor(t), 'modo 0').toBe(0);
    expect(valor(t, { modo: 1 }), 'modo 1').toBeCloseTo(20, 6);
  });

  it('`{ ascension: 2 }` sigue siendo valido sin migrar la plantilla', () => {
    const t = con(plantilla({ atk_: 0, ascension: 2 }), { declaradas: pasiva({ ascension: 2 }) });
    expect(valor(t)).toBeCloseTo(20, 6);
  });

  /** Y con la clave declarada por `phaseKey`, el nombre viejo tambien resuelve. */
  it('`requires.ascension` sigue leyendo la clave declarada con el nombre nuevo', () => {
    const t = con(plantilla({ atk_: 0, nivel: 90, etapa: 4 }), {
      leveling: { levelKey: 'nivel', phaseKey: 'etapa', min: 1, max: 90, growth: {} },
      declaradas: pasiva({ ascension: 4 }),
    });
    expect(valor(t)).toBeCloseTo(20, 6);
  });
});

describe('`from.profileKey`: un contexto que sale de la base del perfil', () => {
  const conContexto = (base: Record<string, number>, contexto: Record<string, unknown>): GameTemplate =>
    con(plantilla(base), {
      objectives: [
        { id: 'ctx', name: 'Ctx', kind: 'linear', monotonic: true, decimals: 2, formula: 'ctx_altura' },
      ],
      context: { values: contexto, conditionals: {} },
    });

  it('el valor se rellena con la clave declarada del perfil', () => {
    const t = conContexto({ atk_: 0, altura: 7 }, {
      altura: { label: 'Altura', default: 1, min: 0, max: 100, from: { profileKey: 'altura' } },
    });
    expect(valor(t), 'sale del perfil, no del default').toBeCloseTo(7, 6);
  });

  it('sin la clave en el perfil se usa el default', () => {
    const t = conContexto({ atk_: 0 }, {
      altura: { label: 'Altura', default: 3, min: 0, max: 100, from: { profileKey: 'altura' } },
    });
    expect(valor(t)).toBeCloseTo(3, 6);
  });

  /** La eleccion del usuario manda sobre el perfil, como con `from.dataset`. */
  it('lo que elige el usuario gana', () => {
    const t = conContexto({ atk_: 0, altura: 7 }, {
      altura: { label: 'Altura', default: 1, min: 0, max: 100, from: { profileKey: 'altura' } },
    });
    expect(valor(t, { altura: 2 })).toBeCloseTo(2, 6);
  });
});

/**
 * DOBLE LECTURA DE LAS DOS CLAVES QUE ERAN LITERALES EN EL MOTOR.
 *
 * `char_level` y `char_res_shred` estaban cableadas: el motor las resolvia por
 * igualdad exacta de nombre. Ahora son compatibilidad de `context.ts` y el motor
 * solo entiende `from.profileKey`. Si esto se rompe, la paridad de Eula y Zhongli
 * se cae: Eula a nivel 80 se calcularia con 90 y el escudo de Zhongli valdria 0.
 */
describe('las claves de contexto heredadas siguen resolviendose', () => {
  it('la clave del nivel del personaje sale del perfil', () => {
    const t = con(plantilla({ atk_: 0, level: 80 }), {
      objectives: [
        { id: 'nivel', name: 'Nivel', kind: 'linear', monotonic: true, decimals: 2, formula: 'ctx_char_level' },
      ],
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      context: {
        values: { char_level: { label: 'Nivel', default: 90, min: 1, max: 100 } },
        conditionals: {},
      },
    });
    expect(valor(t), 'el nivel del perfil, no el default').toBeCloseTo(80, 6);
  });

  it('el RES shred que declara el perfil llega a su contexto', () => {
    const t = con(plantilla({ atk_: 0 }), {
      objectives: [
        { id: 'shred', name: 'Shred', kind: 'linear', monotonic: true, decimals: 2, formula: 'ctx_char_res_shred' },
      ],
      declaradas: {
        p: [
          {
            id: 'a4',
            name: 'A4',
            effects: [{ kind: 'resShred', resShredPct: 20 }],
          },
        ],
      },
      context: {
        values: { char_res_shred: { label: 'RES', default: 0, min: 0, max: 100 } },
        conditionals: {},
      },
    });
    expect(valor(t)).toBeCloseTo(20, 6);
  });
});
