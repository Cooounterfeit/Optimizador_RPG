import { describe, expect, it } from 'vitest';

import { solve } from './optimizer.js';
import type { GameTemplate, Item, SolveRequest } from '@zenith/shared-types';

/**
 * Un contexto puede tomar su valor del dataset del personaje.
 *
 * POR QUE ESTE TEST EXISTE
 * ------------------------
 * Antes, un multiplicador de talento se cableaba en la plantilla con
 * `if(nivel == 0, 230.4, ...)`: los numeros de UN personaje aplicados a todos los
 * demas. El test fija tres cosas:
 *
 *   - con `from` + `talentValues`, el valor sale del dataset
 *   - el NIVEL se mapea al indice correcto (nivel 1 = indice 0)
 *   - sin `from`, todo se comporta como antes (nada se rompe)
 *
 * La puntuacion del motor es el valor del objetivo con el perfil base y las
 * piezas; para leerlo limpio, el perfil base tiene `atk: 0` y solo la pieza
 * aporta, asi el score es directamente `atk * mult`.
 */

const plantilla = (conFrom: boolean, nivelDefecto = 10): GameTemplate =>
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
        id: 'dano',
        name: 'Dano',
        description: '',
        kind: 'linear',
        monotonic: true,
        formula: 'atk * ctx_mult',
      },
    ],
    baseProfiles: [{ id: 'p', name: 'P', base: { atk: 0 } }],
    constrainableStats: [],
    /**
     * El nivel de talento lo declara la plantilla: es lo que le dice al motor con
     * que escalon indexar la serie del dataset. Ya no hay defecto cableado, asi
     * que una plantilla con `from` y sin `talentVars` no resuelve nada.
     */
    ...(conFrom
      ? { talentVars: { dataset: 'talents', levelContext: 'talent_level', abilities: ['normal'], prefix: 't' } }
      : {}),
    context: {
      values: {
        talent_level: { label: 'Nivel de talento', default: nivelDefecto, min: 1, max: 15 },
        mult: {
          label: 'Multiplicador',
          default: conFrom ? 0 : 2,
          min: 0,
          max: 5000,
          ...(conFrom ? { from: { dataset: 'talents', path: 'normal.charged.dmg' } } : {}),
        },
      },
      conditionals: {},
    },
  }) as unknown as GameTemplate;

const pedir = (t: GameTemplate, extra: Partial<SolveRequest> = {}): SolveRequest =>
  ({
    template: t,
    items: [{ id: 'a', slot: 'arma', name: 'a', stats: { atk: 1 } }] as unknown as Item[],
    profileId: 'p',
    objectiveId: 'dano',
    constraints: [],
    topN: 1,
    ...extra,
  }) as SolveRequest;

/** Indice i = valor i, para que el nivel se lea a simple vista. */
const SERIE = Array.from({ length: 15 }, (_, i) => i);

describe('contexto resuelto desde el dataset', () => {
  /**
   * EL TEST QUE FIJA EL DESFASE.
   *
   * El juego numera los talentos 1..15 y los arrays 0..14. Si se usa el nivel
   * como indice, el 10 devuelve el valor del 11 y el 15 se sale del array. Este
   * caso es el que detecto ese error: nivel 10 -> indice 9 -> valor 9.
   */
  it('el nivel 10 usa el indice 9, no el 10', () => {
    const r = solve(pedir(plantilla(true), { talentValues: { 'normal.charged.dmg': SERIE } }));
    expect(r.stats.context!.mult).toBe(9);
  });

  it('el nivel 1 usa el indice 0', () => {
    const r = solve(
      pedir(plantilla(true), { talentValues: { 'normal.charged.dmg': SERIE }, context: { talent_level: 1 } }),
    );
    expect(r.stats.context!.mult).toBe(0);
  });

  it('el nivel 15 usa el indice 14, sin salirse del array', () => {
    const r = solve(
      pedir(plantilla(true), { talentValues: { 'normal.charged.dmg': SERIE }, context: { talent_level: 15 } }),
    );
    expect(r.stats.context!.mult).toBe(14);
  });

  it('cambia el resultado al cambiar de nivel', () => {
    const a = solve(
      pedir(plantilla(true), { talentValues: { 'normal.charged.dmg': SERIE }, context: { talent_level: 2 } }),
    );
    const b = solve(
      pedir(plantilla(true), { talentValues: { 'normal.charged.dmg': SERIE }, context: { talent_level: 12 } }),
    );
    expect(b.builds[0].score).toBeGreaterThan(a.builds[0].score);
  });

  /** Si falta el dataset, cae al `default` en vez de dar 0. */
  it('sin talentValues cae al default, no a cero', () => {
    const r = solve(pedir(plantilla(true)));
    expect(r.stats.context!.mult).toBe(0);
    const t = plantilla(true);
    t.context!.values.mult.default = 3;
    const r2 = solve(pedir(t));
    expect(r2.stats.context!.mult).toBe(3);
  });

  it('si el dataset no trae esa ruta, usa el default', () => {
    const t = plantilla(true);
    t.context!.values.mult.default = 3;
    const r = solve(pedir(t, { talentValues: { 'otra.ruta': SERIE } }));
    expect(r.stats.context!.mult).toBe(3);
  });

  /** Lo que eligio el usuario manda sobre el dataset. */
  it('el valor pedido por el usuario gana al dataset', () => {
    const r = solve(
      pedir(plantilla(true), { talentValues: { 'normal.charged.dmg': SERIE }, context: { mult: 42 } }),
    );
    expect(r.stats.context!.mult).toBe(42);
  });
});

describe('una plantilla sin `from` no cambia', () => {
  it('usa su default aunque le pasen talentValues', () => {
    const r = solve(pedir(plantilla(false), { talentValues: { 'normal.charged.dmg': SERIE } }));
    expect(r.stats.context!.mult).toBe(2);
    expect(r.builds[0].score).toBeCloseTo(2, 5);
  });
});
