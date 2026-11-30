import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import {
  EMPTY_QUERY,
  availableFacets,
  matchesQuery,
  queryInventory,
  type InventoryQuery,
} from './inventory-query';

/**
 * Filtrar y ordenar el inventario
 * ===============================
 * Lo que se fija: los filtros se combinan con Y, un nivel `null` significa "no
 * me importa" (no "nivel 0"), y el orden nunca deja empates sin resolver.
 */

const tpl = (): GameTemplate =>
  ({
    gameId: 't',
    name: 'T',
    stats: [
      { id: 'hp_', name: 'HP%', unit: 'percent' },
      { id: 'atk_', name: 'ATK%', unit: 'percent' },
    ],
    slots: [],
    sets: [
      { id: 'ember', name: 'Ember Waltz', tiers: [] },
      { id: 'frost', name: 'Frost Bite', tiers: [] },
    ],
    derived: [],
    objectives: [],
    constrainableStats: [],
    baseProfiles: [],
  }) as unknown as GameTemplate;

const pieza = (patch: Partial<Item> & { id: string; name: string }): Item =>
  ({ slot: 'flower', stats: {}, setId: null, ...patch }) as Item;

const inventario = (): Item[] => [
  pieza({ id: '1', name: 'Petal', setId: 'ember', rarity: 5, level: 20, mainStatKey: 'hp_' }),
  pieza({ id: '2', name: 'Plume', setId: 'frost', rarity: 4, level: 0, mainStatKey: 'atk_' }),
  pieza({ id: '3', name: 'Bloom', setId: 'ember', rarity: 5, level: 12, mainStatKey: 'atk_' }),
  pieza({ id: '4', name: 'Shard', set: undefined, setId: null, rarity: 3, level: 20 } as never),
];

const q = (patch: Partial<InventoryQuery> = {}): InventoryQuery => ({ ...EMPTY_QUERY, ...patch });

describe('matchesQuery', () => {
  it('sin filtros deja pasar todo', () => {
    for (const item of inventario()) {
      expect(matchesQuery(tpl(), item, q())).toBe(true);
    }
  });

  it('busca por nombre del conjunto', () => {
    const r = inventario().filter((i) => matchesQuery(tpl(), i, q({ text: 'ember' })));
    expect(r.map((i) => i.id)).toEqual(['1', '3']);
  });

  it('busca por nombre de la pieza, sin mayusculas', () => {
    const r = inventario().filter((i) => matchesQuery(tpl(), i, q({ text: 'PETAL' })));
    expect(r.map((i) => i.id)).toEqual(['1']);
  });

  it('filtra por rareza', () => {
    const r = inventario().filter((i) => matchesQuery(tpl(), i, q({ rarities: [5] })));
    expect(r.map((i) => i.id)).toEqual(['1', '3']);
  });

  it('un nivel nulo no filtra nada', () => {
    // Si `null` se tratara como 0, la pieza de nivel 0 desapareceria.
    const r = inventario().filter((i) => matchesQuery(tpl(), i, q({ minLevel: null })));
    expect(r).toHaveLength(4);
  });

  it('filtra por rango de nivel', () => {
    const r = inventario().filter((i) => matchesQuery(tpl(), i, q({ minLevel: 12 })));
    expect(r.map((i) => i.id)).toEqual(['1', '3', '4']);
  });

  it('filtra por stat principal', () => {
    const r = inventario().filter((i) => matchesQuery(tpl(), i, q({ mainStats: ['atk_'] })));
    expect(r.map((i) => i.id)).toEqual(['2', '3']);
  });

  it('una pieza sin stat principal no pasa ese filtro', () => {
    const sinPrincipal = pieza({ id: 'x', name: 'X', rarity: 5 });
    expect(matchesQuery(tpl(), sinPrincipal, q({ mainStats: ['atk_'] }))).toBe(false);
  });

  it('combina filtros con Y', () => {
    const r = inventario().filter((i) =>
      matchesQuery(tpl(), i, q({ rarities: [5], mainStats: ['atk_'] })),
    );
    expect(r.map((i) => i.id)).toEqual(['3']);
  });
});

describe('queryInventory', () => {
  it('ordena por nombre ascendente por defecto', () => {
    expect(queryInventory(tpl(), inventario(), q()).map((i) => i.name)).toEqual([
      'Bloom',
      'Petal',
      'Plume',
      'Shard',
    ]);
  });

  it('ordena por nivel', () => {
    const r = queryInventory(tpl(), inventario(), q({ sort: 'level', ascending: false }));
    expect(r[0].level).toBe(20);
    expect(r[r.length - 1].level).toBe(0);
  });

  it('ordena por rareza', () => {
    const r = queryInventory(tpl(), inventario(), q({ sort: 'rarity', ascending: true }));
    expect(r[0].rarity).toBe(3);
  });

  it('ordena por set, y las sin set van primero por nombre vacio', () => {
    const r = queryInventory(tpl(), inventario(), q({ sort: 'set' }));
    // '' < 'Ember Waltz' < 'Frost Bite'
    expect(r[0].id).toBe('4');
  });

  it('el desempate es siempre el nombre, para que no baile', () => {
    const iguales = [
      pieza({ id: 'b', name: 'Zeta', rarity: 5, level: 20 }),
      pieza({ id: 'a', name: 'Alfa', rarity: 5, level: 20 }),
    ];
    const r = queryInventory(tpl(), iguales, q({ sort: 'rarity' }));
    // Misma rareza: decide el nombre, no el orden de llegada.
    expect(r.map((i) => i.name)).toEqual(['Alfa', 'Zeta']);
  });

  it('no muta la lista original', () => {
    const original = inventario();
    const copia = original.slice();
    queryInventory(tpl(), original, q({ sort: 'level' }));
    expect(original).toEqual(copia);
  });
});

describe('availableFacets', () => {
  it('solo ofrece las rarezas que existen', () => {
    expect(availableFacets(tpl(), inventario()).rarities).toEqual([5, 4, 3]);
  });

  it('solo ofrece los stats principales que existen', () => {
    expect(availableFacets(tpl(), inventario()).mainStats).toEqual(['atk_', 'hp_']);
  });

  it('un inventario vacio no ofrece nada', () => {
    expect(availableFacets(tpl(), [])).toEqual({ rarities: [], mainStats: [] });
  });
});
