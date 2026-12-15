import type { EfficiencyDef } from './game-template.js';
import type { Item } from './item.js';
import { rollValueOf } from './efficiency.js';
import { describe, expect, it } from 'vitest';

const eff: EfficiencyDef = {
  maxRolls: 9,
  rolls: { critRate_: 3.9, critDMG_: 7.8, atk_: 5.8, enerRech_: 6.5, atk: 19, hp: 299 },
};

const pieza = (stats: Record<string, number>, mainStatKey?: string) =>
  ({ id: 'p', slot: 'flower', name: 'P', stats, ...(mainStatKey ? { mainStatKey } : {}) }) as unknown as Item;

describe('rollValueOf', () => {
  it('suma las tiradas y las divide entre las 9 posibles', () => {
    const rv = rollValueOf(
      pieza({ critRate_: 7.8, critDMG_: 14, atk: 19, enerRech_: 5 }, 'hp'),
      eff,
    );
    // 2 + 1.795 + 1 + 0.769 = 5.564 / 9 = 61.8%
    expect(rv).toBeCloseTo((2 + 14 / 7.8 + 1 + 5 / 6.5) / 9 * 100, 4);
  });

  it('no cuenta la stat principal aunque tenga un valor enorme', () => {
    const sinMain = rollValueOf(pieza({ critRate_: 3.9 }, 'hp'), eff);
    const conHp = rollValueOf(pieza({ hp: 4780, critRate_: 3.9 }, 'hp'), eff);
    expect(sinMain).toBeDefined();
    expect(conHp).toBeCloseTo(sinMain ?? -1, 6);
  });

  it('ignora stats que la plantilla no valora', () => {
    const rv = rollValueOf(pieza({ def_: 40, critRate_: 3.9 }, 'hp'), eff);
    expect(rv).toBeCloseTo((1 / 9) * 100, 6);
  });

  it('sin efficiency o sin stats valoradas devuelve undefined', () => {
    expect(rollValueOf(pieza({ critRate_: 3.9 }), undefined)).toBeUndefined();
    expect(rollValueOf(pieza({ def_: 40 }, 'hp'), eff)).toBeUndefined();
  });

  it('no pasa de 100 aunque los datos vengan raros', () => {
    const rv = rollValueOf(pieza({ critRate_: 300 }, 'hp'), eff);
    expect(rv).toBe(100);
  });
});
