import { describe, expect, it } from 'vitest';

import type { Equipment, Item } from '@zenith/shared-types';

import {
  DEFAULT_INVENTORY_FILTER,
  exclusionSummary,
  hasInventoryFilter,
  itemsForSearch,
  ownersOf,
} from './inventory-filter';

/**
 * Que entra en la busqueda
 * ========================
 * El fallo que se esta arreglando: ZO mandaba el inventario entero, incluidas
 * las piezas puestas en otros personajes, y proponia builds que no se pueden
 * montar sin desnudar a alguien.
 */

const pieza = (id: string): Item => ({ id, name: id, slot: 'flower', stats: {} }) as Item;

const builds = (): Record<string, Equipment> => ({
  ganyu: { flower: 'a', plume: 'b' },
  bennett: { flower: 'c' },
});

describe('ownersOf', () => {
  it('indexa quien lleva cada pieza', () => {
    const m = ownersOf(builds(), 'ganyu');
    // Las de Ganyu no cuentan: es el personaje que se optimiza.
    expect(m.get('a')).toBeUndefined();
    expect(m.get('c')).toBe('bennett');
  });

  it('sin perfil propio, todos cuentan como ajenos', () => {
    const m = ownersOf(builds(), undefined);
    expect(m.get('a')).toBe('ganyu');
    expect(m.get('c')).toBe('bennett');
  });

  it('ignora las ranuras vacias', () => {
    const m = ownersOf({ x: { flower: '', plume: 'p' } }, 'otro');
    expect(m.get('')).toBeUndefined();
    expect(m.get('p')).toBe('x');
  });
});

describe('itemsForSearch', () => {
  const items = ['a', 'b', 'c', 'd'].map(pieza);

  it('por defecto excluye lo que lleva otro personaje', () => {
    const r = itemsForSearch(items, DEFAULT_INVENTORY_FILTER, ownersOf(builds(), 'ganyu'));
    /**
     * 'a' y 'b' son de Ganyu, que es el personaje que se optimiza: NO se
     * excluyen. 'c' es de Bennett. 'd' esta libre.
     */
    expect(r.map((i) => i.id)).toEqual(['a', 'b', 'd']);
  });

  it('con useOtherCharacters entra todo', () => {
    const r = itemsForSearch(
      items,
      { useOtherCharacters: true, excludedIds: [] },
      ownersOf(builds(), 'ganyu'),
    );
    expect(r).toHaveLength(4);
  });

  it('los ids vetados no entran aunque no los lleve nadie', () => {
    const r = itemsForSearch(
      items,
      { useOtherCharacters: true, excludedIds: ['d'] },
      new Map(),
    );
    expect(r.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('veta aunque el jugador permita lo de otros', () => {
    const r = itemsForSearch(
      items,
      { useOtherCharacters: true, excludedIds: ['c'] },
      ownersOf(builds(), 'ganyu'),
    );
    expect(r.some((i) => i.id === 'c')).toBe(false);
  });

  it('devuelve una lista nueva', () => {
    const original = items.slice();
    const r = itemsForSearch(items, DEFAULT_INVENTORY_FILTER, new Map());
    r.pop();
    expect(items).toEqual(original);
  });
});

describe('exclusionSummary', () => {
  it('separa los tres motivos', () => {
    const items = ['a', 'b', 'c', 'd'].map(pieza);
    const s = exclusionSummary(
      items,
      { useOtherCharacters: false, excludedIds: ['d'] },
      ownersOf(builds(), 'ganyu'),
    );
    // c es de Bennett (equipada fuera), d vetada a mano, a y b usables.
    expect(s).toEqual({ equippedElsewhere: 1, excluded: 1, usable: 2 });
  });

  it('sin exclusiones, todo es usable', () => {
    const s = exclusionSummary(
      ['a', 'b'].map(pieza),
      { useOtherCharacters: true, excludedIds: [] },
      ownersOf(builds(), 'ganyu'),
    );
    expect(s.usable).toBe(2);
    expect(s.equippedElsewhere).toBe(0);
  });
});

describe('hasInventoryFilter', () => {
  it('por defecto no hay filtro', () => {
    expect(hasInventoryFilter(DEFAULT_INVENTORY_FILTER)).toBe(false);
  });

  it('marcar cualquiera de los dos lo activa', () => {
    expect(hasInventoryFilter({ useOtherCharacters: true, excludedIds: [] })).toBe(true);
    expect(hasInventoryFilter({ useOtherCharacters: false, excludedIds: ['x'] })).toBe(true);
  });
});
