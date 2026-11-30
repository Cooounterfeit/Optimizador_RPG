import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { EMPTY_FILTER, facetsOf, flagsOf, matchesFilter } from './character-filter';

/**
 * Filtros del selector
 * ====================
 * Lo que se fija: dentro de un grupo se suma (Pyro O Cryo) y entre grupos se
 * exige (Pyro Y Arco). Si se combinaran distinto, marcar dos elementos dejaria
 * la lista vacia y el jugador creeria que el filtro esta roto.
 */

const tpl = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 't',
    name: 'T',
    description: '',
    stats: [],
    slots: [],
    sets: [],
    derived: [],
    objectives: [],
    constrainableStats: [],
    baseProfiles: [
      { id: 'ganyu', name: 'Ganyu', base: { sel_cryo: 1, wt_bow: 1 } },
      { id: 'hutao', name: 'Hu Tao', base: { sel_pyro: 1, wt_polearm: 1 } },
      { id: 'bennett', name: 'Bennett', base: { sel_pyro: 1, wt_sword: 1 } },
      { id: 'ayaka', name: 'Kamisato Ayaka', base: { sel_cryo: 1, wt_sword: 1 } },
    ],
    assets: {
      rarity: { characters: { ganyu: 5, hutao: 5, bennett: 4, ayaka: 5 } },
    },
  }) as unknown as GameTemplate;

/**
 * Perfil del fixture de prueba. Si falta, la prueba deja de probar lo que
 * dice; por eso lanza en vez de devolver `undefined`.
 */
const perfil = (id: string) => {
  const p = tpl().baseProfiles.find((entry) => entry.id === id);
  if (!p) throw new Error(`el fixture no tiene el perfil ${id}`);
  return p;
};

describe('flagsOf', () => {
  it('lee los flags a 1', () => {
    expect(flagsOf(perfil('ganyu'), 'sel_')).toEqual(['sel_cryo']);
    expect(flagsOf(perfil('ganyu'), 'wt_')).toEqual(['wt_bow']);
  });

  it('ignora los flags a 0', () => {
    const p = { ...perfil('ganyu'), base: { sel_cryo: 0, wt_bow: 1 } };
    expect(flagsOf(p, 'sel_')).toEqual([]);
  });
});

describe('facetsOf', () => {
  it('solo ofrece las facetas que algun personaje tiene', () => {
    const f = facetsOf(tpl());
    /**
     * Se compara el CONJUNTO y TAMBIEN el orden.
     *
     * El orden es el de declaracion en los `baseProfiles` (ver
     * `declaredFacets`), y para la interfaz es lo que hace que el filtro no
     * cambie de orden entre dos cargas. Comparar solo el conjunto dejaba ese
     * comportamiento sin cubrir: un cambio de orden en la derivacion pasaba
     * desapercibido en los tests y se veia como "el filtro se reordena solo".
     */
    expect(f.elements.map((e) => e.id)).toEqual(['sel_cryo', 'sel_pyro']);
    expect(f.weapons.map((w) => w.id)).toEqual(['wt_bow', 'wt_polearm', 'wt_sword']);
  });

  it('la etiqueta de cada faceta sale del propio flag', () => {
    // `sel_cryo` -> `Cryo`: el codigo no necesita una tabla de nombres.
    const f = facetsOf(tpl());
    expect(f.elements.find((e) => e.id === 'sel_cryo')?.label).toBe('Cryo');
    expect(f.weapons.find((w) => w.id === 'wt_sword')?.label).toBe('Sword');
  });

  it('las estrellas salen de assets, de mayor a menor', () => {
    expect(facetsOf(tpl()).rarities.map((r) => r.label)).toEqual(['5★', '4★']);
  });

  it('sin rareza declarada no hay faceta de estrellas', () => {
    const sin = { ...tpl(), assets: undefined } as GameTemplate;
    expect(facetsOf(sin).rarities).toEqual([]);
  });

  it('un juego sin flags no ofrece elemento ni arma', () => {
    const plano = {
      ...tpl(),
      baseProfiles: [{ id: 'x', name: 'X', base: { hp: 100 } }],
    } as unknown as GameTemplate;
    const f = facetsOf(plano);
    expect(f.elements).toEqual([]);
    expect(f.weapons).toEqual([]);
  });
});

describe('matchesFilter', () => {
  it('sin filtros deja pasar a todos', () => {
    for (const p of tpl().baseProfiles) {
      expect(matchesFilter(tpl(), p, EMPTY_FILTER)).toBe(true);
    }
  });

  it('busca por nombre, sin distinguir mayusculas', () => {
    const f = { ...EMPTY_FILTER, query: 'hu tao' };
    expect(matchesFilter(tpl(), perfil('hutao'), f)).toBe(true);
    expect(matchesFilter(tpl(), perfil('ganyu'), f)).toBe(false);
  });

  it('dentro de un grupo basta con uno (O)', () => {
    const f = { ...EMPTY_FILTER, elements: ['sel_pyro', 'sel_cryo'] };
    expect(matchesFilter(tpl(), perfil('ganyu'), f)).toBe(true);
    expect(matchesFilter(tpl(), perfil('hutao'), f)).toBe(true);
  });

  it('entre grupos exige todos (Y)', () => {
    const f = { ...EMPTY_FILTER, elements: ['sel_cryo'], weapons: ['wt_sword'] };
    // Ayaka es Cryo Y Espada.
    expect(matchesFilter(tpl(), perfil('ayaka'), f)).toBe(true);
    // Ganyu es Cryo pero Arco.
    expect(matchesFilter(tpl(), perfil('ganyu'), f)).toBe(false);
  });

  it('filtra por estrellas', () => {
    const f = { ...EMPTY_FILTER, rarities: ['4'] };
    expect(matchesFilter(tpl(), perfil('bennett'), f)).toBe(true);
    expect(matchesFilter(tpl(), perfil('ganyu'), f)).toBe(false);
  });

  it('un perfil sin estrellas no pasa un filtro de estrellas', () => {
    // Si no se sabe la rareza, pesa mas no mentir que el mostrarlo.
    const sin = { ...tpl(), assets: undefined } as GameTemplate;
    const f = { ...EMPTY_FILTER, rarities: ['5'] };
    expect(matchesFilter(sin, sin.baseProfiles[0], f)).toBe(false);
  });

  it('combina nombre y facetas', () => {
    const f = { ...EMPTY_FILTER, query: 'ka', elements: ['sel_cryo'] };
    expect(matchesFilter(tpl(), perfil('ayaka'), f)).toBe(true);
    expect(matchesFilter(tpl(), perfil('hutao'), f)).toBe(false);
  });
});
