import { describe, expect, it } from 'vitest';

import { rollValuePct } from './roll-value.js';

describe('rollValuePct con piezas del importador', () => {
  it('lee sourceSubstats, que es donde el GOOD importado guarda las lineas', () => {
    const item = {
      rarity: 5,
      totalRolls: 9,
      sourceSubstats: [
        { key: 'critRate_', value: 3.9, initialValue: 3.9 },
        { key: 'critDMG_', value: 15.6, initialValue: 7.8 },
        { key: 'atk_', value: 5.8, initialValue: 5.8 },
      ],
    };
    // 1 + 2 + 1 = 4 tiradas de 9 posibles -> 44%
    expect(rollValuePct(item)).toBe(44);
  });

  it('sin lineas con initialValue y sin totalRolls devuelve null (no un 0 falso)', () => {
    expect(
      rollValuePct({ rarity: 5, sourceSubstats: [{ key: 'critRate_', value: 3.9 }] }),
    ).toBeNull();
  });
});
