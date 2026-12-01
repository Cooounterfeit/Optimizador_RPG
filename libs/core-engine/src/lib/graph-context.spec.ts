import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { buildGraph, evalGraph } from './graph.js';
import { explainBuild, solve } from './optimizer.js';

/**
 * El grafo con contexto
 * =====================
 * `clasificar` reconoce `base_`, `skill_` y los derivados, pero no `ctx_` ni
 * `cond_`. Hasta que el contexto existio eso daba igual; ahora una formula con
 * `ctx_enemyDef` dibuja un nodo "sin declarar", que es exactamente la clase de
 * diagrama que miente que este modulo evita.
 */

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [
    { id: 'factor', name: 'Defence factor', formula: '100 / (100 + ctx_enemyDef)' },
  ],
  objectives: [
    {
      id: 'dmg',
      name: 'Damage',
      description: '',
      kind: 'nonlinear',
      formula: 'base_atk * factor * if(cond_shield, 1.5, 1)',
    },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 100 } }],
  constrainableStats: ['atk'],
  context: {
    values: { enemyDef: { label: 'Enemy defence', default: 0, min: 0, max: 200 } },
    conditionals: { shield: { label: 'Shield up', default: 0 } },
  },
};

describe('grafo con contexto', () => {
  const objective = plantilla.objectives[0];
  const graph = buildGraph(plantilla, objective);

  it('un valor de contexto se reconoce como entrada, no como desconocido', () => {
    const node = graph.nodes.find((n) => n.id === 'ctx_enemyDef');
    expect(node, 'el nodo de contexto tiene que existir').toBeDefined();
    expect(node?.kind).not.toBe('unknown');
  });

  it('un condicional tambien', () => {
    const node = graph.nodes.find((n) => n.id === 'cond_shield');
    expect(node?.kind).not.toBe('unknown');
  });

  it('la etiqueta es la del contexto declarado, no el id crudo', () => {
    const node = graph.nodes.find((n) => n.id === 'ctx_enemyDef');
    expect(node?.label).toBe('Enemy defence');
  });
});

describe('evalGraph con contexto', () => {
  it('evalua el grafo con el contexto aplicado', () => {
    // El optimo con defensa 100 es la mitad que con defensa 0.
    const sinDef = solve({
      template: plantilla,
      items: [{ id: 'w', slot: 'weapon', setId: null, name: 'W', stats: { atk: 0 } }],
      profileId: 'hero',
      objectiveId: 'dmg',
      constraints: [],
      topN: 1,
    });
    const conDef = solve({
      template: plantilla,
      items: [{ id: 'w', slot: 'weapon', setId: null, name: 'W', stats: { atk: 0 } }],
      profileId: 'hero',
      objectiveId: 'dmg',
      constraints: [],
      topN: 1,
      context: { enemyDef: 100 },
    });

    expect(sinDef.builds[0].score).toBeCloseTo(100, 5);
    expect(conDef.builds[0].score).toBeCloseTo(50, 5);
  });
});

describe('explainBuild con contexto', () => {
  it('explica el valor usando el contexto, no los valores por defecto', () => {
    /**
     * `explainBuild` es lo que alimenta el diagrama. Sin contexto explicaria
     * un numero con defensa 0 aunque la build se hubiera resuelto con defensa
     * 100: el diagrama contradiria al resultado, que es el fallo que este
     * modulo documenta y evita.
     */
    const stats = { atk: 0 };
    const sinDef = explainBuild(plantilla, 'hero', 'dmg', stats);
    const conDef = explainBuild(plantilla, 'hero', 'dmg', stats, undefined, { enemyDef: 100 });

    // El nodo del objetivo vale la mitad con defensa 100.
    const sin = sinDef.get('dmg');
    const con = conDef.get('dmg');
    expect(sin).toBeCloseTo(100, 5);
    expect(con).toBeCloseTo(50, 5);
  });
});

describe('evalGraph', () => {
  it('pasa el contexto a explainBuild', () => {
    const stats = { atk: 0 };
    const objective = plantilla.objectives[0];
    const sinDef = evalGraph(plantilla, objective, stats, 'hero');
    const conDef = evalGraph(plantilla, objective, stats, 'hero', undefined, { enemyDef: 100 });
    expect(sinDef.get('dmg')).toBeCloseTo(100, 5);
    expect(conDef.get('dmg')).toBeCloseTo(50, 5);
  });
});
