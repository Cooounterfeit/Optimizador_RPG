import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import {
  groupByRarity,
  weaponRestriction,
  weaponSlotOf,
  weaponsIn,
} from './weapon-choice';

/**
 * Elegir el arma con la que se busca.
 *
 * Lo que se fija aqui: la lista VACIA significa "todas" y NO debe convertirse en
 * una restriccion vacia. Una restriccion con `ids: []` hace que el motor no
 * acepte ninguna pieza en la ranura, y la busqueda devuelve cero builds sin
 * decir por que. Es el error facil de cometer en este sitio.
 */

const pieza = (id: string, slot: string, rarity: number, name = id): Item =>
  ({ id, slot, setId: null, name, rarity, level: 1, stats: {} }) as Item;

const plantilla = (weaponSlot?: string): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [],
    slots: [{ id: 'arma', name: 'Arma' }, { id: 'flor', name: 'Flor' }],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [{ id: 'p', name: 'P', base: {} }],
    constrainableStats: [],
    ...(weaponSlot
      ? { extensions: { inventory: { kind: 'inventory', catalogUrl: '/c', rules: { weaponSlot } } } }
      : {}),
  }) as unknown as GameTemplate;

const inventario = [
  pieza('w1', 'arma', 5, 'Espada A'),
  pieza('w2', 'arma', 4, 'Espada B'),
  pieza('w3', 'arma', 4, 'Espada C'),
  pieza('f1', 'flor', 5, 'Flor'),
];

describe('weaponSlotOf', () => {
  it('lee la ranura de entrada de las reglas de inventario', () => {
    expect(weaponSlotOf(plantilla('arma'))).toBe('arma');
  });

  it('no inventa una ranura cuando el juego no la declara', () => {
    expect(weaponSlotOf(plantilla())).toBeUndefined();
  });
});

describe('weaponsIn', () => {
  it('solo devuelve las piezas que caben en la ranura', () => {
    expect(weaponsIn(inventario, 'arma').map((w) => w.id)).toEqual(['w1', 'w2', 'w3']);
  });

  it('cuenta una pieza que cabe en varias ranuras', () => {
    const multi = { ...pieza('m', 'flor', 5), slots: ['arma', 'flor'] } as Item;
    expect(weaponsIn([...inventario, multi], 'arma').map((w) => w.id)).toContain('m');
  });
});

describe('weaponRestriction', () => {
  it('sin eleccion no restringe', () => {
    // Lo importante: `undefined`, no `{ ids: [] }`. Lo segundo dejaria la
    // busqueda sin ninguna pieza valida.
    expect(weaponRestriction('arma', [])).toBeUndefined();
  });

  it('sin ranura declarada no restringe', () => {
    expect(weaponRestriction(undefined, ['w1'])).toBeUndefined();
  });

  it('con una elegida la fija', () => {
    expect(weaponRestriction('arma', ['w2'])).toEqual({ slotId: 'arma', ids: ['w2'] });
  });

  it('con varias busca entre ellas', () => {
    expect(weaponRestriction('arma', ['w1', 'w3'])).toEqual({
      slotId: 'arma',
      ids: ['w1', 'w3'],
    });
  });

  it('quita repetidos sin cambiar el orden', () => {
    expect(weaponRestriction('arma', ['w1', 'w1', 'w2'])).toEqual({
      slotId: 'arma',
      ids: ['w1', 'w2'],
    });
  });
});

describe('groupByRarity', () => {
  it('agrupa de mayor a menor rareza, con los nombres ordenados', () => {
    const grupos = groupByRarity(weaponsIn(inventario, 'arma'));

    expect(grupos.map((g) => g.rarity)).toEqual([5, 4]);
    expect(grupos[0].items.map((w) => w.name)).toEqual(['Espada A']);
    expect(grupos[1].items.map((w) => w.name)).toEqual(['Espada B', 'Espada C']);
  });
});
