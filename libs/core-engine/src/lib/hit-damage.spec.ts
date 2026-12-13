import { describe, expect, it } from 'vitest';

import { solve } from './optimizer.js';
import type { GameTemplate, SolveRequest, Item } from '@zenith/shared-types';

/**
 * Un golpe de habilidad se calcula con el multiplicador REAL del dataset.
 *
 * POR QUE ESTE TEST ES EL IMPORTANTE
 * ----------------------------------
 * Los demas tests comprueban piezas: que se genera la variable, que se declara el
 * contexto, que el objetivo apunta a ella. Ninguno comprueba lo que de verdad
 * importa: que al final el motor multiplique por el numero del juego.
 *
 * Aqui se recorre el camino entero con un dataset que imita al real:
 *
 *   talents.json -> talentVarsOf -> talentContextValues -> plantilla
 *   -> talentValues -> contextValuesOf -> formula -> score
 *
 * Si cualquier eslabon cambia de nombre (la ruta, el prefijo, el indice del
 * nivel), el numero deja de cuadrar y esto se pone en rojo. Sin este test, un
 * desfase daria un dano plausible y equivocado.
 */

/** Dataset minimo con la forma real: `abilities[habilidad].params[]`. */
const dataset = {
  entries: [
    {
      name: 'Kamisato Ayaka',
      abilities: {
        normal: {
          name: 'Kamisato Art: Kabuki',
          params: [
            /** Nivel 10 = indice 9. Se rellenan 15 para respetar el contrato. */
            { id: '1-Hit DMG', param: 'param1', values: Array.from({ length: 15 }, (_, i) => 0.1 * (i + 1)) },
          ],
        },
        burst: {
          name: 'Kamisato Art: Soumetsu',
          params: [
            { id: 'Burst DMG', param: 'param1', values: Array.from({ length: 15 }, (_, i) => 1 + i) },
          ],
        },
      },
    },
  ],
};

/**
 * Plantilla con UN objetivo que multiplica el stat por el multiplicador.
 *
 * Ojo con `base_atk`: en el motor, la variable `atk` es la suma de las PIEZAS,
 * no el total del personaje. El stat del perfil se lee como `base_atk`. Aqui la
 * pieza no aporta nada, asi que el score es exactamente `100 * multiplicador`.
 */
const plantilla = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'prueba',
    name: 'Prueba',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'arma', name: 'Arma' }],
    sets: [],
    derived: [],
    objectives: [
      {
        id: 'hit_t_burst_param1',
        name: 'Burst DMG',
        description: '',
        kind: 'linear',
        formula: 'base_atk * ctx_t_burst_param1',
      },
    ],
    baseProfiles: [{ id: 'Ayaka', name: 'Kamisato Ayaka', base: { atk: 100 } }],
    constrainableStats: [],
    /**
     * El nivel de talento lo declara la plantilla (`levelContext`). Sin esta regla
     * el motor no tiene con que escalon indexar la serie y el `from` cae a su
     * `default`, que es la verdad: no se adivina un nombre.
     */
    talentVars: { dataset: 'talents', levelContext: 'talent_level', abilities: ['burst'], prefix: 't' },
    context: {
      values: {
        talent_level: { label: 'Talento', default: 10, min: 1, max: 15 },
        t_burst_param1: {
          label: 'Burst DMG',
          default: 0,
          min: 0,
          max: 1000,
          from: { dataset: 'talents', path: 'burst.Burst DMG' },
        },
      },
      conditionals: {},
    },
  }) as unknown as GameTemplate;

const pedir = (extra: Partial<SolveRequest> = {}): SolveRequest =>
  ({
    template: plantilla(),
    items: [{ id: 'a', slot: 'arma', name: 'a', stats: {} }] as unknown as Item[],
    profileId: 'Ayaka',
    objectiveId: 'hit_t_burst_param1',
    constraints: [],
    topN: 1,
    ...extra,
  }) as SolveRequest;

describe('el golpe se calcula con el multiplicador del dataset', () => {
  /**
   * El numero del juego: Ayaka nivel 15 de burst da `1 + 14 = 15` en la serie de
   * prueba. Con ATK 100, el golpe son 1500.
   */
  it('nivel 15 usa el indice 14 de la serie', () => {
    const r = solve(
      pedir({
        talentValues: { 'burst.Burst DMG': dataset.entries[0].abilities.burst.params[0].values },
        context: { talent_level: 15 },
      }),
    );
    expect(r.builds[0].score).toBeCloseTo(1500, 6);
  });

  /** Nivel 10 = indice 9 = 10. Con ATK 100, 1000. */
  it('nivel 10 usa el indice 9, no el 10', () => {
    const r = solve(
      pedir({
        talentValues: { 'burst.Burst DMG': dataset.entries[0].abilities.burst.params[0].values },
        context: { talent_level: 10 },
      }),
    );
    expect(r.builds[0].score).toBeCloseTo(1000, 6);
  });

  /**
   * El fallo silencioso que hay que evitar: sin `talentValues` el contexto cae a
   * su `default` (0) y el golpe da 0. Si esto pasara en produccion, el jugador
   * veria "0 de dano" y no sabria que falta un dataset.
   */
  it('sin dataset el golpe da 0, no un numero inventado', () => {
    const r = solve(pedir({ context: { talent_level: 10 } }));
    expect(r.builds[0].score).toBe(0);
  });

  /** La regla de nivel 1..15 mapea a 0..14; el 1 no puede leer el indice 1. */
  it('nivel 1 usa el indice 0', () => {
    const r = solve(
      pedir({
        talentValues: { 'burst.Burst DMG': dataset.entries[0].abilities.burst.params[0].values },
        context: { talent_level: 1 },
      }),
    );
    expect(r.builds[0].score).toBeCloseTo(100, 6);
  });
});

/**
 * Un golpe que escala con HP y no con ATK.
 *
 * POR QUE ESTE TEST
 * -----------------
 * Hu Tao, Yelan y Neuvillette pegan con HP. Si su golpe se calcula con ATK, el
 * numero sale, es plausible y esta mal. Aqui se fija que la formula del stat es
 * la que manda: con HP 200 y ATK 0, el golpe tiene que dar 200 x multiplicador.
 */
describe('un golpe que escala con HP', () => {
  /**
   * Plantilla con DOS stats y un objetivo que escala con HP.
   *
   * `base_hp` es el HP del perfil; `hp` seria la suma de piezas y aqui es 0, para
   * que el score sea exactamente el HP base por el multiplicador.
   */
  const plantillaHp = (): GameTemplate =>
    ({
      schemaVersion: '0.1',
      gameId: 'prueba',
      name: 'Prueba',
      description: '',
      stats: [
        { id: 'hp', name: 'HP', unit: 'flat' },
        { id: 'atk', name: 'ATK', unit: 'flat' },
      ],
      slots: [{ id: 'arma', name: 'Arma' }],
      sets: [],
      derived: [],
      objectives: [
        {
          id: 'hit_hp',
          name: 'Charged Attack DMG',
          description: '',
          kind: 'linear',
          formula: 'base_hp * ctx_t_normal_param1',
        },
      ],
      baseProfiles: [{ id: 'HuTao', name: 'Hu Tao', base: { hp: 200, atk: 0 } }],
      constrainableStats: [],
      /** El escalon de talento lo declara la plantilla, no el motor. */
      talentVars: { dataset: 'talents', levelContext: 'talent_level', abilities: ['normal'], prefix: 't' },
      context: {
        values: {
          talent_level: { label: 'Talento', default: 10, min: 1, max: 15 },
          t_normal_param1: {
            label: 'Charged Attack DMG',
            default: 0,
            min: 0,
            max: 1000,
            from: { dataset: 'talents', path: 'normal.Charged Attack DMG' },
          },
        },
        conditionals: {},
      },
    }) as unknown as GameTemplate;

  const pedirHp = (): SolveRequest =>
    ({
      template: plantillaHp(),
      items: [{ id: 'a', slot: 'arma', name: 'a', stats: {} }] as unknown as Item[],
      profileId: 'HuTao',
      objectiveId: 'hit_hp',
      constraints: [],
      topN: 1,
      talentValues: { 'normal.Charged Attack DMG': Array.from({ length: 15 }, (_, i) => 0.1 * (i + 1)) },
      context: { talent_level: 10 },
    }) as SolveRequest;

  it('da HP x multiplicador, no ATK', () => {
    const r = solve(pedirHp());
    /** Nivel 10 = indice 9 = 1.0. HP 200 x 1.0 = 200. */
    expect(r.builds[0].score).toBeCloseTo(200, 6);
  });

  /** Si el ATK del perfil fuera el que manda, seria 0 y el fallo seria silencioso. */
  it('no usa el ATK, que aqui es cero', () => {
    const r = solve(pedirHp());
    expect(r.builds[0].score).toBeGreaterThan(0);
  });
});
