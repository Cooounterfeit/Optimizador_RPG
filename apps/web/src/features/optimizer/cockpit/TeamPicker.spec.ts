import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { clampTeam, declaredAllies, optionLabel, piecesFor, uniqueLabels } from './TeamPicker';

/**
 * Elegir y vestir aliados
 * =======================
 * Lo que se fija aqui: la eleccion se recorta al tamaño del equipo AL MARCAR, y
 * las piezas que se ofrecen respetan el tipo de arma del personaje. Ofrecer un
 * arco a una espadachina deja guardar una build imposible, y el motor la
 * rechazaria despues sin decir por que.
 */

const tpl = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 't',
    name: 'T',
    description: '',
    stats: [],
    slots: [
      { id: 'weapon', name: 'Weapon' },
      { id: 'flower', name: 'Flower' },
    ],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [
      { id: 'main', name: 'Main', base: {} },
      { id: 'bow', name: 'Bow', base: { wt_bow: 1, wt_sword: 0 } },
      { id: 'sword', name: 'Sword', base: { wt_bow: 0, wt_sword: 1 } },
    ],
    constrainableStats: [],
    team: { maxSize: 2, stacking: 'max' },
    allies: [
      { profileId: 'bow', buffs: [{ id: 'a', label: 'A', target: 'team' }] },
      { profileId: 'sword', buffs: [{ id: 'b', label: 'B', target: 'others' }] },
    ],
  }) as unknown as GameTemplate;

const pieza = (id: string, slot: string, requires?: Record<string, number>): Item =>
  ({ id, name: id, slot, stats: {}, ...(requires ? { requires } : {}) }) as unknown as Item;

const inventario = (): Item[] => [
  pieza('arco', 'weapon', { wt_bow: 1 }),
  pieza('espada', 'weapon', { wt_sword: 1 }),
  pieza('flor', 'flower'),
];

describe('clampTeam', () => {
  it('recorta al tamaño del equipo', () => {
    expect(clampTeam(['bow', 'sword', 'main'], 2)).toEqual(['bow', 'sword']);
  });

  it('quita repetidos', () => {
    expect(clampTeam(['bow', 'bow', 'sword'], 3)).toEqual(['bow', 'sword']);
  });

  it('tamaño cero no admite a nadie', () => {
    expect(clampTeam(['bow'], 0)).toEqual([]);
  });
});

describe('declaredAllies', () => {
  it('devuelve el nombre visible de cada aliado', () => {
    expect(declaredAllies(tpl()).map((a) => a.name)).toEqual(['Bow', 'Sword']);
  });

  it('usa el id como respaldo si el perfil no existe', () => {
    const t = { ...tpl(), allies: [{ profileId: 'fantasma', buffs: [] }] } as never;
    expect(declaredAllies(t)[0].name).toBe('fantasma');
  });

  it('sin aliados devuelve lista vacia', () => {
    const t = { ...tpl(), allies: undefined } as never;
    expect(declaredAllies(t)).toEqual([]);
  });
});

describe('piecesFor', () => {
  it('solo ofrece el arma del tipo que el personaje empuña', () => {
    // El arquero no puede llevar la espada.
    expect(piecesFor(tpl(), 'bow', 'weapon', inventario()).map((i) => i.id)).toEqual(['arco']);
    expect(piecesFor(tpl(), 'sword', 'weapon', inventario()).map((i) => i.id)).toEqual(['espada']);
  });

  it('una pieza sin requisitos la puede llevar cualquiera', () => {
    expect(piecesFor(tpl(), 'bow', 'flower', inventario()).map((i) => i.id)).toEqual(['flor']);
    expect(piecesFor(tpl(), 'sword', 'flower', inventario()).map((i) => i.id)).toEqual(['flor']);
  });

  it('un perfil desconocido no puede llevar nada', () => {
    expect(piecesFor(tpl(), 'fantasma', 'weapon', inventario())).toEqual([]);
  });

  it('respeta `slots` ademas de `slot`', () => {
    const flexible = { ...pieza('flex', 'weapon'), slots: ['weapon', 'flower'] } as Item;
    expect(piecesFor(tpl(), 'bow', 'flower', [flexible]).map((i) => i.id)).toEqual(['flex']);
  });

  it('un personaje sin el flag del arma no ve ese tipo', () => {
    const sinTipo = { ...tpl() } as GameTemplate;
    const p = sinTipo.baseProfiles.find((x) => x.id === 'main');
    if (p) p.base = {};
    expect(piecesFor(sinTipo, 'main', 'weapon', inventario())).toEqual([]);
  });
});

describe('optionLabel', () => {
  const conStats = (): GameTemplate =>
    ({
      ...tpl(),
      stats: [
        { id: 'hp_', name: 'HP', unit: 'percent' },
        { id: 'critRate_', name: 'Crit Rate', unit: 'percent' },
        { id: 'flatHp', name: 'HP', unit: 'flat' },
      ],
    }) as unknown as GameTemplate;

  it('el nombre solo no basta: anade nivel, principal y subs', () => {
    /**
     * Ochenta flores del mismo conjunto se llaman igual; sin esto el
     * desplegable no deja elegir cual es cual.
     */
    const flor = {
      id: 'f1',
      name: 'Ember Waltz · Flower',
      slot: 'flower',
      level: 20,
      mainStatKey: 'hp_',
      stats: { hp_: 46.6, critRate_: 7.8, flatHp: 300 },
      sourceSubstats: [
        { key: 'hp_', value: 46.6 },
        { key: 'critRate_', value: 7.8 },
      ],
    } as unknown as Item;

    const etiqueta = optionLabel(conStats(), flor);
    expect(etiqueta).toContain('Ember Waltz · Flower');
    expect(etiqueta).toContain('+20');
    // El principal con su unidad.
    expect(etiqueta).toContain('46.6% HP');
    // Y la subestadistica, sin repetir el principal.
    expect(etiqueta).toContain('7.8% Crit Rate');
    expect(etiqueta.split('46.6% HP').length - 1).toBe(1);
  });

  it('dos piezas iguales de nombre se distinguen por sus numeros', () => {
    const base = {
      name: 'Ember Waltz · Flower',
      slot: 'flower',
      level: 20,
      mainStatKey: 'hp_',
      stats: { hp_: 46.6 },
      sourceSubstats: [{ key: 'critRate_', value: 3.1 }],
    };
    const a = { ...base, id: 'a' } as unknown as Item;
    const b = {
      ...base,
      id: 'b',
      sourceSubstats: [{ key: 'critRate_', value: 11.7 }],
    } as unknown as Item;
    expect(optionLabel(conStats(), a)).not.toBe(optionLabel(conStats(), b));
  });

  it('sin nivel ni stats devuelve solo el nombre', () => {
    const simple = { id: 'x', name: 'Plain', slot: 'flower', stats: {} } as unknown as Item;
    expect(optionLabel(conStats(), simple)).toBe('Plain');
  });

  it('un arma sin stats muestra su ATK aunque tenga nivel', () => {
    /**
     * Un arma siempre lleva el nivel, asi que comprobar "no hay nada mas que el
     * nombre" nunca se cumplia y el ATK no salia nunca. Es lo unico que separa
     * dos copias del mismo filo al mismo nivel.
     */
    const arma = {
      id: 'w',
      name: 'Dull Blade',
      slot: 'weapon',
      level: 1,
      stats: { weaponAtk: 39 },
    } as unknown as Item;
    expect(optionLabel(conStats(), arma)).toContain('39 ATK');
  });
});

describe('uniqueLabels', () => {
  const simple = (id: string, atk?: number) =>
    ({ id, name: 'Dull Blade', slot: 'weapon', level: 1, stats: atk ? { weaponAtk: atk } : {} }) as unknown as Item;

  it('dos copias identicas reciben sufijo distinto', () => {
    /**
     * El caso real: un jugador tiene cinco copias del mismo filo al mismo
     * nivel. Sin esto el desplegable muestra cinco opciones iguales y elegir
     * "la tercera" no significa nada.
     */
    const r = uniqueLabels(tpl(), [simple('a'), simple('b'), simple('c')]);
    const etiquetas = r.map((x) => x.label);
    expect(new Set(etiquetas).size).toBe(3);
    expect(etiquetas[1]).toContain('(2)');
  });

  it('no toca las etiquetas que ya son unicas', () => {
    const r = uniqueLabels(tpl(), [simple('a', 40), simple('b', 60)]);
    expect(r.map((x) => x.label).every((l) => !l.includes('('))).toBe(true);
  });

  it('conserva el id como valor, no como texto', () => {
    const r = uniqueLabels(tpl(), [simple('a'), simple('b')]);
    expect(r.map((x) => x.item.id)).toEqual(['a', 'b']);
  });
});
