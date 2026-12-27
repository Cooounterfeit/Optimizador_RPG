import type { GameTemplate, Item } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { EMPTY_QUERY, matchesQuery } from './inventory-query';

const template = { sets: [] } as unknown as GameTemplate;
const pieza = (id: string, sourceSubstats: unknown[]) =>
  ({
    id,
    slot: 'flower',
    name: id,
    setId: null,
    stats: {},
    sourceSubstats,
    totalRolls: 9,
  }) as unknown as Item;

describe('filtro de roll value minimo', () => {
  const baja = pieza('baja', [{ key: 'critRate_', value: 3.9, initialValue: 3.9 }]); // 11%
  const alta = pieza('alta', [
    { key: 'critRate_', value: 3.9, initialValue: 3.9 },
    { key: 'critDMG_', value: 7.8, initialValue: 7.8 },
  ]); // 22%
  const sinDatos = pieza('sin', [{ key: 'critRate_', value: 3.9 }]);

  it('sin minimo pasan todas', () => {
    for (const p of [baja, alta, sinDatos]) {
      expect(matchesQuery(template, p, EMPTY_QUERY)).toBe(true);
    }
  });

  it('oculta las que no llegan y las que no se pueden puntuar', () => {
    const query = { ...EMPTY_QUERY, minRollValue: 20 };
    expect(matchesQuery(template, baja, query)).toBe(false);
    expect(matchesQuery(template, alta, query)).toBe(true);
    expect(matchesQuery(template, sinDatos, query)).toBe(false);
  });
});
