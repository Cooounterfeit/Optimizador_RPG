import { describe, expect, it } from 'vitest';

import { particionesDe, type GameTemplate } from '@zenith/shared-types';

import { solve } from './optimizer.js';
import { validateTemplate } from './validate.js';

/**
 * El conjunto que enciende un condicional inexistente
 * ===================================================
 * Es el fallo mas silencioso de la funcion nueva: un conjunto declara que a las
 * 4 piezas enciende `critHeals`, pero el contexto no tiene ese condicional. La
 * formula lo lee como 0, el conjunto no hace nada, y el Maestro cree que lo
 * publico funcionando.
 *
 * El validador lo convierte en error con el id exacto.
 */

const plantilla = (context: GameTemplate['context'], sets: GameTemplate['sets']): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
    slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'd', name: 'D' }],
    sets,
    derived: [],
    objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'atk' }],
    baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 1 } }],
    constrainableStats: [],
    context,
  }) as GameTemplate;

const errores = (t: GameTemplate) =>
  validateTemplate(t).issues.filter((i) => i.severity === 'error');

describe('validacion de conjuntos que encienden contexto', () => {
  it('un condicional declarado pasa', () => {
    const t = plantilla(
      { values: {}, conditionals: { critHeals: { label: 'Crit heals', default: 0 } } },
      [
        {
          id: 's',
          name: 'S',
          tiers: [{ pieces: 4, label: '4', effects: {}, context: { critHeals: 1 } }],
        },
      ],
    );
    expect(errores(t)).toHaveLength(0);
  });

  it('un condicional que el contexto no declara es ERROR', () => {
    const t = plantilla({ values: {}, conditionals: {} }, [
      {
        id: 's',
        name: 'Shifter',
        tiers: [{ pieces: 4, label: '4', effects: {}, context: { critHeals: 1 } }],
      },
    ]);
    const found = errores(t);
    expect(found).toHaveLength(1);
    expect(found[0].code).toBe('E_SET_CONTEXTO');
    // El mensaje dice el conjunto, la clave y el umbral: lo que hace falta para
    // arreglarlo sin leer el JSON.
    expect(found[0].message).toContain('Shifter');
    expect(found[0].message).toContain('critHeals');
    expect(found[0].message).toContain('4');
  });

  it('un conjunto que solo suma stats no necesita contexto', () => {
    // El caso de siempre no se ve afectado por la funcion nueva.
    const t = plantilla({ values: {}, conditionals: {} }, [
      { id: 's', name: 'S', tiers: [{ pieces: 2, label: '2', effects: { atk: 10 } }] },
    ]);
    expect(errores(t)).toHaveLength(0);
  });
});

describe('coste de la particion', () => {
  /**
   * El numero que avisa el validador tiene que ser el que paga el motor. Si se
   * calculan por caminos distintos, el Maestro ve "4 busquedas" y sufre 8.
   */
  const conEscalones = (escalones: number): GameTemplate => {
    const conds: Record<string, { label: string; default: number }> = {};
    const tiers = Array.from({ length: escalones }, (_, i) => {
      conds[`c${i}`] = { label: `c${i}`, default: 0 };
      return { pieces: i + 2, label: `${i + 2}`, effects: {}, context: { [`c${i}`]: 1 } };
    });
    return {
      ...plantilla({ values: {}, conditionals: conds }, [
        { id: 's', name: 'S', tiers },
        { id: 'plain', name: 'Plain', tiers: [] },
      ]),
      slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
    } as GameTemplate;
  };

  it('la cuenta del validador coincide con las busquedas reales', () => {
    const t = conEscalones(2); // 2 escalones -> 3 estados -> 3 busquedas
    expect(particionesDe(t)).toBe(3);
    const r = solve({
      template: t,
      items: [
        { id: 'i0', slot: 'a', setId: 's', name: 'I0', level: 1, stats: { atk: 1 } },
        { id: 'i1', slot: 'b', setId: 's', name: 'I1', level: 1, stats: { atk: 1 } },
        { id: 'i2', slot: 'c', setId: 's', name: 'I2', level: 1, stats: { atk: 1 } },
      ],
      profileId: 'hero',
      objectiveId: 'o',
      constraints: [],
      topN: 1,
    });
    expect(r.stats.partition).toBe(3);
  });

  it('sin conjuntos condicionantes es una sola busqueda', () => {
    const t = plantilla({ values: {}, conditionals: {} }, [
      { id: 's', name: 'S', tiers: [{ pieces: 2, label: '2', effects: { atk: 10 } }] },
    ]);
    expect(particionesDe(t)).toBe(1);
  });

  it('el conteo descarta las configuraciones que no caben en las ranuras', () => {
    /**
     * Dos conjuntos de 2 piezas en 3 ranuras. Estados de cada uno: apagado o
     * encendido. Cuatro combinaciones, pero "los dos encendidos" pide 4 piezas
     * y solo hay 3: ninguna build la cumple, asi que el motor no la busca y el
     * validador no debe contarla. Quedan 3.
     *
     * Contarla avisaria de un coste que nunca se paga, y podria hacer que una
     * plantilla perfectamente usable pareciera cara.
     */
    const t = {
      ...plantilla(
        {
          values: {},
          conditionals: { c1: { label: 'c1', default: 0 }, c2: { label: 'c2', default: 0 } },
        },
        [
          { id: 'p1', name: 'P1', tiers: [{ pieces: 2, label: '2', effects: {}, context: { c1: 1 } }] },
          { id: 'p2', name: 'P2', tiers: [{ pieces: 2, label: '2', effects: {}, context: { c2: 1 } }] },
        ],
      ),
      slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
    } as GameTemplate;

    expect(particionesDe(t)).toBe(3);
  });

  it('la cuenta del validador coincide con las busquedas reales', () => {
    /**
     * La garantia de la que dependen los dos avisos: si divergen, el Maestro ve
     * un numero que el motor no paga. Se prueba el caso incomodo —ranuras
     * justas, configuraciones imposibles— que es donde divergian: antes el
     * validador decia 4 y el motor hacia 1.
     */
    const t = {
      ...plantilla(
        {
          values: {},
          conditionals: { c1: { label: 'c1', default: 0 }, c2: { label: 'c2', default: 0 } },
        },
        [
          { id: 'p1', name: 'P1', tiers: [{ pieces: 2, label: '2', effects: {}, context: { c1: 1 } }] },
          { id: 'p2', name: 'P2', tiers: [{ pieces: 2, label: '2', effects: {}, context: { c2: 1 } }] },
        ],
      ),
      slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
    } as GameTemplate;

    const r = solve({
      template: t,
      items: [
        { id: 'i0', slot: 'a', setId: null, name: 'I0', level: 1, stats: { atk: 1 } },
        { id: 'i1', slot: 'b', setId: 'p1', name: 'I1', level: 1, stats: { atk: 1 } },
        { id: 'i2', slot: 'c', setId: 'p1', name: 'I2', level: 1, stats: { atk: 1 } },
        { id: 'i3', slot: 'a', setId: 'p2', name: 'I3', level: 1, stats: { atk: 1 } },
        { id: 'i4', slot: 'b', setId: 'p2', name: 'I4', level: 1, stats: { atk: 1 } },
      ],
      profileId: 'hero',
      objectiveId: 'o',
      constraints: [],
      topN: 1,
    });
    expect(r.stats.partition).toBe(particionesDe(t));
  });

  it('pasarse del tope es AVISO, no error: la plantilla sigue siendo valida', () => {
    /**
     * Un conjunto de UN escalon con contexto por ranura, en muchas ranuras: 2^n
     * configuraciones, todas alcanzables. Con 10 ranuras y 10 conjuntos son
     * 1024 busquedas. Se avisa para que el Maestro lo sepa al guardar, pero no
     * se le impide publicar.
     */
    const n = 10
    const sets = Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      name: `S${i}`,
      tiers: [{ pieces: 1, label: '1', effects: {}, context: { [`c${i}`]: 1 } }],
    }))
    const conds = Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`c${i}`, { label: `c${i}`, default: 0 }]),
    )
    const t = {
      ...plantilla({ values: {}, conditionals: conds }, sets),
      slots: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}` })),
    } as GameTemplate

    expect(particionesDe(t)).toBe(1024)
    const issues = validateTemplate(t).issues
    expect(issues.some((i) => i.code === 'W_PARTICIONES' && i.severity === 'warning')).toBe(true)
    // Y sigue siendo valida: solo avisa.
    expect(issues.filter((i) => i.severity === 'error')).toHaveLength(0)
  });

  it('pasarse del tope NO impide optimizar: el motor no lanza', () => {
    /**
     * El contrato con el Maestro. Si el validador acepta la plantilla y el motor
     * lanzara, quedaria guardada y publicada para reventar al optimizar: el
     * usuario descubre el problema DESPUES, y sin arreglo posible desde fuera.
     *
     * Las dos cosas tienen que contar la misma historia: "es valida, sera
     * lenta". Se comprueba con un plazo corto para que la prueba no tarde.
     */
    const n = 10
    const sets = Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      name: `S${i}`,
      tiers: [{ pieces: 1, label: '1', effects: {}, context: { [`c${i}`]: 1 } }],
    }))
    const conds = Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`c${i}`, { label: `c${i}`, default: 0 }]),
    )
    const t = {
      ...plantilla({ values: {}, conditionals: conds }, sets),
      slots: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}` })),
    } as GameTemplate

    expect(validateTemplate(t).ok).toBe(true)

    const items = Array.from({ length: n }, (_, i) => ({
      id: `i${i}`,
      slot: `s${i}`,
      setId: `s${i}`,
      name: `I${i}`,
      level: 1,
      stats: { atk: i },
    }))
    // Con plazo: lo que se prueba es que ARRANCA y no lanza. `topN` bajo y
    // piezas pocas para que al menos una particion termine.
    const r = solve({
      template: t,
      items,
      profileId: 'hero',
      objectiveId: 'o',
      constraints: [],
      topN: 1,
    }, { deadlineMs: 1500 })

    expect(r.stats.partition).toBe(1024)
  });
});
