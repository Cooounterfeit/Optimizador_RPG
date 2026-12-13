import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { statFromTable } from './leveling.js';
import { solve } from './optimizer.js';

/**
 * LAS CLAVES DEL PERFIL QUE EL MOTOR LEE LAS DECLARA LA PLANTILLA.
 *
 * EL PROBLEMA QUE FIJAN ESTAS PRUEBAS
 * ----------------------------------
 * El motor decide si un efecto de `declaradas` se aplica mirando el perfil, pero
 * lo hacia con nombres cableados:
 *
 *   `base['ascension']`      -> si la plantilla llama a esa clave `fase`, vale 0
 *                               y `requires.ascension >= 1` descarta el efecto
 *                               EN SILENCIO. El numero sale, y sale mal.
 *   `base['constellation']`  -> igual con las constelaciones.
 *   `base['ascension']` en la fase de la curva (`leveling.ts`) -> la ascension se
 *                               deriva del nivel y el stat base sale un 5 % bajo.
 *   `'talent_level'`         -> si la plantilla declara su nivel de talento con
 *                               otro nombre (`talentVars.levelContext`), se lee
 *                               como 0 y el multiplicador es el del nivel 1.
 *
 * EL MECANISMO
 * ------------
 * La plantilla lo declara (`leveling.ascensionKey`, `leveling.constellationKey`,
 * `talentVars.levelContext`) y el motor usa esos nombres; si no los declara, se
 * queda con `ascension`, `constellation` y `talent_level`, que es lo que hacian
 * todas las plantillas publicadas hasta hoy. Nada de adivinar por parecido.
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

describe('requires.ascension y requires.constellation con la clave declarada', () => {
  it('la ascension sale de `leveling.ascensionKey`', () => {
    /**
     * El perfil llama `fase` a su ascension. Cableado a `ascension` valdria 0,
     * `requires.ascension: 1` no se cumpliria y el +20 % desapareceria sin aviso.
     */
    const t = con(plantilla({ atk_: 0, nivel: 90, fase: 6, c: 0 }), {
      leveling: {
        levelKey: 'nivel',
        ascensionKey: 'fase',
        constellationKey: 'c',
        min: 1,
        max: 90,
        growth: {},
      },
      declaradas: pasiva({ ascension: 1 }),
    });
    expect(valor(t)).toBeCloseTo(20, 6);
  });

  it('y no se cumple cuando la clave declarada esta por debajo', () => {
    /** Misma plantilla con `fase: 0`: el requisito no llega y no hay bono. */
    const t = con(plantilla({ atk_: 0, nivel: 90, fase: 0, c: 0 }), {
      leveling: {
        levelKey: 'nivel',
        ascensionKey: 'fase',
        constellationKey: 'c',
        min: 1,
        max: 90,
        growth: {},
      },
      declaradas: pasiva({ ascension: 1 }),
    });
    expect(valor(t)).toBe(0);
  });

  it('la constelacion sale de `leveling.constellationKey`', () => {
    const t = con(plantilla({ atk_: 0, nivel: 90, fase: 6, rango: 2 }), {
      leveling: {
        levelKey: 'nivel',
        ascensionKey: 'fase',
        constellationKey: 'rango',
        min: 1,
        max: 90,
        growth: {},
      },
      declaradas: pasiva({ constellation: 2 }),
    });
    expect(valor(t)).toBeCloseTo(20, 6);

    /** Y por debajo del rango pedido, no cuenta. */
    const bajo = con(plantilla({ atk_: 0, nivel: 90, fase: 6, rango: 1 }), {
      leveling: {
        levelKey: 'nivel',
        ascensionKey: 'fase',
        constellationKey: 'rango',
        min: 1,
        max: 90,
        growth: {},
      },
      declaradas: pasiva({ constellation: 2 }),
    });
    expect(valor(bajo)).toBe(0);
  });

  it('sin declarar las claves, se comporta como siempre', () => {
    /**
     * Compatibilidad: las plantillas publicadas no declaran `ascensionKey` ni
     * `constellationKey` y usan `ascension` / `constellation`. Este bloque es el
     * que impide que el arreglo cambie sus numeros.
     */
    const t = con(plantilla({ atk_: 0, level: 90, ascension: 6, constellation: 0 }), {
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      declaradas: pasiva({ ascension: 6, constellation: 1 }),
    });
    /** Ascension 6 llega al 6; constelacion 0 no llega al 1. Los dos requisitos. */
    expect(valor(t)).toBe(0);

    const soloAscension = con(plantilla({ atk_: 0, level: 90, ascension: 6, constellation: 0 }), {
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      declaradas: pasiva({ ascension: 6 }),
    });
    expect(valor(soloAscension)).toBeCloseTo(20, 6);
  });

  it('un perfil sin la clave sigue valiendo 0, no rompe', () => {
    const t = con(plantilla({ atk_: 0, level: 90 }), {
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      declaradas: pasiva({ ascension: 1 }),
    });
    expect(valor(t)).toBe(0);
  });
});

describe('la fase de la curva usa `leveling.ascensionKey`', () => {
  /**
   * Tabla con las dos fases separadas para que el error se vea: la fase 5 vale
   * 3.497329 y la 6 vale 4.106541.
   */
  const tabla = (extra: Record<string, unknown>) => ({
    levelKey: 'nivel',
    min: 1,
    max: 90,
    growth: {},
    ascensionLevels: [20, 40, 50, 60, 70, 80, 90],
    ascension: { CURVA_A: [0, 0.747, 1.278, 1.986, 2.516, 3.497, 4.107] },
    curves: {
      CURVA_A: { minLevel: 1, values: [1, 1.083, 1.166, 1.25, 1.333, 1.417, 1.5, 1.584, 1.668, 1.751, 1.835, 1.919] },
    },
    ...extra,
  });

  it('la ascension declarada con otro nombre manda sobre el nivel', () => {
    /**
     * Perfil a nivel 80 y ya ascendido (fase 6). Si el motor no encuentra la
     * clave, deriva la fase del nivel (5) y el stat sale un 16 % bajo.
     */
    const lv = tabla({ ascensionKey: 'fase' });
    const perfil = {
      id: 'p',
      name: 'P',
      base: { hp: 100, curve_hp: 11.845476107, curveType_hp: 'CURVA_A', nivel: 80, fase: 6 },
    } as unknown as Parameters<typeof statFromTable>[2];
    expect(statFromTable(lv as never, 'hp', perfil, 12)).toBeCloseTo(100 * (1.919 + 4.107), 6);
  });

  it('sin declarar la clave sigue leyendo `ascension`', () => {
    const lv = tabla({});
    const perfil = {
      id: 'p',
      name: 'P',
      base: { hp: 100, curve_hp: 11.845476107, curveType_hp: 'CURVA_A', nivel: 80, ascension: 6 },
    } as unknown as Parameters<typeof statFromTable>[2];
    expect(statFromTable(lv as never, 'hp', perfil, 12)).toBeCloseTo(100 * (1.919 + 4.107), 6);
  });
});

describe('el nivel de talento sale de `talentVars.levelContext`', () => {
  /** Contexto con la clave de nivel declarada por la plantilla y un `from`. */
  const conTalento = (claveNivel: string | null): GameTemplate =>
    con(plantilla({ atk_: 0 }), {
      objectives: [
        { id: 'mult', name: 'Mult', kind: 'linear', monotonic: true, decimals: 2, formula: 'ctx_mult' },
      ],
      ...(claveNivel
        ? {
            talentVars: {
              dataset: 'talents',
              levelContext: claveNivel,
              abilities: ['a'],
              prefix: 't_',
            },
          }
        : {}),
      context: {
        values: {
          [claveNivel ?? 'talent_level']: { label: 'Nivel', default: 1, min: 1, max: 15 },
          mult: { label: 'Mult', default: 0, from: { dataset: 'talents', path: 'a.x' } },
        },
        conditionals: {},
      },
    });

  const serie = { 'a.x': [10, 20, 30, 40] };

  it('elige el escalon con la clave que declara la plantilla', () => {
    /**
     * Nivel 3 => indice 2 => 30. Si el motor sigue leyendo `talent_level`, el
     * nivel queda en 0, el escalon es el 1 y devuelve 10: un 66 % bajo, sin error.
     */
    const t = conTalento('nivel_de_habilidad');
    expect(valor(t, { nivel_de_habilidad: 3 }, serie)).toBeCloseTo(30, 6);
  });

  /**
   * SIN `talentVars` NO HAY NIVEL DE TALENTO, Y NO SE ADIVINA UNO.
   *
   * Antes habia un defecto cableado (`talent_level`). Tenia dos problemas: solo
   * funcionaba si el juego llamaba asi a su clave, y si la llamaba de otra forma el
   * nivel se leia como 0 y el multiplicador salia el del primer escalon, sin ningun
   * error. Ahora el escalon lo declara la plantilla y, si no lo declara, un `from`
   * se queda en su `default`: no hay serie que indexar.
   */
  it('sin `talentVars` no se resuelve `from`: se queda en el default', () => {
    const t = conTalento(null);
    expect(valor(t, { talent_level: 3 }, serie)).toBe(0);
  });

  it('una plantilla que declara `talent_level` como nivel se comporta igual', () => {
    const t = conTalento('talent_level');
    expect(valor(t, { talent_level: 3 }, serie)).toBeCloseTo(30, 6);
  });
});
