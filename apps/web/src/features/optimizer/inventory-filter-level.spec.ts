import type { Item } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_INVENTORY_FILTER,
  exclusionSummary,
  hasInventoryFilter,
  itemsForSearch,
} from './inventory-filter';

const pieza = (id: string, level?: number) =>
  ({ id, slot: 'flower', name: id, level }) as unknown as Item;

describe('filtro de nivel minimo del pool', () => {
  const inventario = [pieza('a', 20), pieza('b', 12), pieza('c'), pieza('d', 0)];

  it('sin minimo entran todas', () => {
    expect(itemsForSearch(inventario, DEFAULT_INVENTORY_FILTER, new Map()).map((i) => i.id)).toEqual(
      ['a', 'b', 'c', 'd'],
    );
  });

  it('con minimo +20 solo entran las piezas +20; sin nivel no pasa', () => {
    const filtro = { ...DEFAULT_INVENTORY_FILTER, minLevel: 20 };
    expect(itemsForSearch(inventario, filtro, new Map()).map((i) => i.id)).toEqual(['a']);
  });

  it('el resumen cuenta las que se quedan fuera por nivel', () => {
    const resumen = exclusionSummary(inventario, { ...DEFAULT_INVENTORY_FILTER, minLevel: 12 }, new Map());
    expect(resumen.usable).toBe(2);
    expect(resumen.excluded).toBe(2);
  });

  it('cuenta como filtro activo', () => {
    expect(hasInventoryFilter(DEFAULT_INVENTORY_FILTER)).toBe(false);
    expect(hasInventoryFilter({ ...DEFAULT_INVENTORY_FILTER, minLevel: 20 })).toBe(true);
  });
});
