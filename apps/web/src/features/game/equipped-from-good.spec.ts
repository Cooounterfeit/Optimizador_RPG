import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import {
  allyBuildsFrom,
  buildFor,
  equipPlan,
  equipmentByWearer,
  itemFitsProfile,
  wearerOf,
} from './equipped-from-good';

/**
 * Equipar desde el GOOD
 * =====================
 * Lo que se fija: `location` decide quien lleva cada pieza, una pieza no se
 * equipa dos veces, y un personaje que la plantilla no tiene se REPORTА en vez
 * de perderse.
 */

const tpl = (): GameTemplate =>
  ({
    gameId: 't',
    name: 'T',
    stats: [],
    slots: [
      { id: 'weapon', name: 'Weapon' },
      { id: 'flower', name: 'Flower' },
      { id: 'plume', name: 'Plume' },
    ],
    sets: [],
    derived: [],
    objectives: [],
    constrainableStats: [],
    baseProfiles: [
      { id: 'ganyu', name: 'Ganyu · Bow', assetKey: 'Ganyu', base: {} },
      { id: 'hutao', name: 'Hu Tao · Polearm', assetKey: 'HuTao', base: {} },
    ],
    team: { maxSize: 3, stacking: 'max' },
    allies: [{ profileId: 'hutao', buffs: [] }],
  }) as unknown as GameTemplate;

const pieza = (id: string, slot: string, location?: string): Item =>
  ({ id, name: id, slot, stats: {}, ...(location === undefined ? {} : { location }) }) as Item;

describe('wearerOf', () => {
  it('lee el personaje que la lleva', () => {
    expect(wearerOf(pieza('a', 'flower', 'Ganyu'))).toBe('Ganyu');
  });

  it('un `location` vacio no es un personaje', () => {
    expect(wearerOf(pieza('a', 'flower', ''))).toBeUndefined();
    expect(wearerOf(pieza('a', 'flower', '   '))).toBeUndefined();
  });

  it('sin location no lo lleva nadie', () => {
    expect(wearerOf(pieza('a', 'flower'))).toBeUndefined();
  });
});

describe('equipmentByWearer', () => {
  it('agrupa por personaje y descarta las sueltas', () => {
    const m = equipmentByWearer([
      pieza('a', 'flower', 'Ganyu'),
      pieza('b', 'plume', 'Ganyu'),
      pieza('c', 'flower', 'Hu Tao'),
      pieza('d', 'plume'),
    ]);
    expect(m.get('Ganyu')?.map((i) => i.id)).toEqual(['a', 'b']);
    expect(m.get('Hu Tao')?.map((i) => i.id)).toEqual(['c']);
    expect(m.has('')).toBe(false);
  });
});

describe('buildFor', () => {
  it('pone cada pieza en su ranura', () => {
    const b = buildFor(tpl(), [pieza('w', 'weapon'), pieza('f', 'flower')]);
    expect(b).toEqual({ weapon: 'w', flower: 'f' });
  });

  it('no equipa dos piezas en la misma ranura', () => {
    // La segunda flor no tiene sitio y se queda fuera.
    const b = buildFor(tpl(), [pieza('f1', 'flower'), pieza('f2', 'flower')]);
    expect(Object.keys(b)).toEqual(['flower']);
    expect(b.flower).toBe('f1');
  });

  it('una pieza que vale para dos ranuras ocupa la libre', () => {
    const multi = { ...pieza('m', 'flower'), slots: ['flower', 'plume'] } as Item;
    const b = buildFor(tpl(), [pieza('f', 'flower'), multi]);
    // flower ya esta ocupada, asi que va a plume.
    expect(b).toEqual({ flower: 'f', plume: 'm' });
  });

  it('una pieza de una ranura que el juego no tiene se descarta', () => {
    const b = buildFor(tpl(), [pieza('x', 'ring')]);
    expect(b).toEqual({});
  });
});

describe('equipPlan', () => {
  it('casa por nombre visible, no por id', () => {
    const plan = equipPlan(tpl(), [
      pieza('a', 'flower', 'Ganyu'),
      pieza('b', 'weapon', 'Hu Tao'),
    ]);
    expect(Object.keys(plan.builds).sort()).toEqual(['ganyu', 'hutao']);
  });

  it('casa tambien por id y por assetKey', () => {
    const plan = equipPlan(tpl(), [
      pieza('a', 'flower', 'ganyu'),
      pieza('b', 'flower', 'HuTao'),
    ]);
    expect(plan.builds.ganyu).toEqual({ flower: 'a' });
    expect(plan.builds.hutao).toEqual({ flower: 'b' });
  });

  it('un personaje que la plantilla no tiene se reporta', () => {
    const plan = equipPlan(tpl(), [pieza('a', 'flower', 'Neuvillette')]);
    expect(plan.desconocidos).toEqual(['Neuvillette']);
    expect(plan.builds).toEqual({});
  });

  it('cuenta las piezas que no cupieron', () => {
    // Dos flores para el mismo personaje: una no tiene ranura.
    const plan = equipPlan(tpl(), [
      pieza('f1', 'flower', 'Ganyu'),
      pieza('f2', 'flower', 'Ganyu'),
    ]);
    expect(plan.sinRanura).toBe(1);
  });

  it('las piezas sin duenio no generan build', () => {
    const plan = equipPlan(tpl(), [pieza('a', 'flower')]);
    expect(plan.builds).toEqual({});
    expect(plan.sinRanura).toBe(0);
  });
});

describe('allyBuildsFrom', () => {
  it('solo devuelve los aliados declarados', () => {
    const b = allyBuildsFrom(tpl(), [
      pieza('a', 'flower', 'Ganyu'),
      pieza('b', 'flower', 'Hu Tao'),
    ]);
    expect(Object.keys(b)).toEqual(['hutao']);
  });
});

describe('itemFitsProfile', () => {
  const espada = { requires: { wt_sword: 1 } };
  const catalizador = { requires: { wt_catalyst: 1 } };
  const perfilCatalizador = { wt_catalyst: 1, wt_sword: 0 };

  /** El fallo que lo destapo: a un catalizador le ofrecia espadas, lanzas y arcos. */
  it('un catalizador no puede llevar una espada', () => {
    expect(itemFitsProfile(espada, perfilCatalizador)).toBe(false);
    expect(itemFitsProfile(catalizador, perfilCatalizador)).toBe(true);
  });

  it('una pieza sin requisitos vale para cualquiera', () => {
    expect(itemFitsProfile({}, perfilCatalizador)).toBe(true);
  });

  /** Un flag ausente es "no se sabe", no un cero: no se filtra. */
  it('si el perfil no declara el flag, no se descarta', () => {
    expect(itemFitsProfile(espada, {})).toBe(true);
  });
});
