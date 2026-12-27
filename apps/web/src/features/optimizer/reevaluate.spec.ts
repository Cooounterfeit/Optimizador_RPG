import type { BuildResult, GameTemplate, Item, SolveRequest } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { reevaluateBuilds, sameContext } from './reevaluate';

const template = {
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [{ id: 'power', name: 'Power', formula: 'atk * ctx_mult' }],
  objectives: [
    {
      id: 'maxPower',
      name: 'Max power',
      kind: 'linear',
      monotonic: true,
      formula: 'power',
      decimals: 1,
      unit: '',
    },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: {} }],
  constrainableStats: [],
  context: {
    values: { mult: { label: 'Mult', default: 1, min: 0, max: 10 } },
    conditionals: {},
  },
} as unknown as GameTemplate;

const item = { id: 'w1', slot: 'weapon', name: 'W', stats: { atk: 10 } } as unknown as Item;

const request = {
  template,
  items: [item],
  profileId: 'p',
  objectiveId: 'maxPower',
  constraints: [],
  topN: 1,
  context: { mult: 1 },
} as unknown as SolveRequest;

const build = {
  score: 10,
  itemIds: ['w1'],
  finalStats: { atk: 10 },
  activeSets: [],
} as unknown as BuildResult;

describe('reevaluateBuilds', () => {
  it('recalcula el puntaje con el contexto nuevo sin cambiar las piezas', () => {
    const [next] = reevaluateBuilds(request, { mult: 3 }, [build]);
    expect(next.score).toBeCloseTo(30, 6);
    expect(next.itemIds).toEqual(['w1']);
  });

  it('sameContext compara por claves de los dos lados', () => {
    expect(sameContext({ a: 1 }, { a: 1 })).toBe(true);
    expect(sameContext({ a: 1 }, { a: 0.5 })).toBe(false);
    expect(sameContext(undefined, { a: 0 })).toBe(true);
    expect(sameContext({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });
});
