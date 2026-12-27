import type { Item } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { duplicateExtras, duplicateGroups } from './duplicates';

const pieza = (id: string, level: number, stats: Record<string, number>) =>
  ({
    id,
    slot: 'flower',
    setId: 'set1',
    name: 'Flower',
    level,
    stats,
  }) as unknown as Item;

describe('duplicados del inventario', () => {
  it('agrupa piezas con mismas stats y ranura/set, sin importar el orden de las stats', () => {
    const items = [
      pieza('a', 20, { hp: 100, critRate: 0.05 }),
      pieza('b', 12, { critRate: 0.25, hp: 100 }),
      pieza('c', 20, { hp: 100, critRate: 0.05 }),
    ];
    const grupos = duplicateGroups(items);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].map((i) => i.id).sort()).toEqual(['a', 'c']);
  });

  it('deja como sobrante la de menor nivel', () => {
    const items = [
      pieza('a', 12, { hp: 100 }),
      pieza('b', 20, { hp: 100 }),
      pieza('c', 16, { hp: 100 }),
    ];
    expect(duplicateExtras(items).sort()).toEqual(['a', 'c']);
  });

  it('sin duplicados no hay nada que borrar', () => {
    expect(duplicateExtras([pieza('a', 20, { hp: 100 }), pieza('b', 20, { hp: 120 })])).toEqual([]);
  });
});
