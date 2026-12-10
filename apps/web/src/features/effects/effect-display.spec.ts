import type { EffectDef, GameTemplate } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { effectRows } from './effect-display';

const template = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [
    { id: 'absorption', name: 'Absorption', unit: 'flat' },
    { id: 'weaknessLevel', name: 'Weakness level', unit: 'flat' },
  ],
  slots: [],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'absorption' }],
  baseProfiles: [{ id: 'p', name: 'P', base: {} }],
  constrainableStats: [],
  context: {
    values: {
      relativeSpeed: { label: 'Relative speed (blocks/s)', default: 5.612 },
    },
    conditionals: {},
  },
});

const effect = (overrides: Partial<EffectDef>): EffectDef => ({
  id: 'effect',
  name: 'Effect',
  kind: 'good',
  maxLevel: 1,
  perLevel: [],
  ...overrides,
});

describe('effectRows', () => {
  it('muestra una stat sumada con signo y su nombre', () => {
    const def = effect({
      id: 'absorption',
      name: 'Absorption',
      perLevel: [{ stat: 'absorption', base: 0, perLevel: 4 }],
    });

    expect(effectRows(template(), def, 1)).toEqual([
      {
        key: 'stat-absorption-0',
        label: 'Absorption',
        value: '+4',
        text: '+4 Absorption',
        tone: 'good',
      },
    ]);
  });

  it('marca un efecto malo aunque su stat sume', () => {
    const def = effect({
      id: 'weakness',
      name: 'Weakness',
      kind: 'bad',
      perLevel: [{ stat: 'weaknessLevel', base: 0, perLevel: 1 }],
    });

    expect(effectRows(template(), def, 1)[0]).toMatchObject({
      label: 'Weakness level',
      value: '+1',
      tone: 'bad',
    });
  });

  it('muestra un contextValue como valor absoluto, no como delta', () => {
    const def = effect({
      id: 'speed',
      name: 'Speed',
      perLevel: [{ contextValue: 'relativeSpeed', base: 5.612, perLevel: 1.1224 }],
    });

    expect(effectRows(template(), def, 1)[0]).toEqual({
      key: 'context-relativeSpeed-0',
      label: 'Relative speed (blocks/s)',
      value: '6.7',
      text: '6.7 Relative speed (blocks/s)',
      tone: 'good',
    });
  });

  it('cae al id si la stat no esta declarada', () => {
    const def = effect({ perLevel: [{ stat: 'mystery', base: 0, perLevel: 1 }] });

    expect(effectRows(template(), def, 1)[0]).toMatchObject({
      label: 'mystery',
      value: '+1',
    });
  });

  it('devuelve vacio para un efecto de catalogo', () => {
    expect(effectRows(template(), effect({}), 1)).toEqual([]);
  });
});
