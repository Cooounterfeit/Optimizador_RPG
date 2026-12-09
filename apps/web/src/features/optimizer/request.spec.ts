import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item, SkillSelection } from '@zenith/shared-types';

import { buildSolveRequest } from './request';

const tree = {
  id: 'tree',
  name: 'Tree',
  budgetAtStart: 0,
  budgetPerLevel: 1,
  nodes: [
    { id: 'focus', name: 'Focus', maxRank: 10, effects: { power: 5 } },
  ],
};

const template = {
  schemaVersion: '0.1',
  gameId: 'g',
  name: 'G',
  description: '',
  stats: [{ id: 'power', name: 'Power', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [
    { id: 'damage', name: 'Damage', description: '', kind: 'linear', formula: 'power' },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: { level: 20, power: 100 } }],
  constrainableStats: [],
  leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
  skillTrees: [tree],
} as unknown as GameTemplate;

const items: Item[] = [];

const request = (
  skills: SkillSelection = {},
  base: Record<string, number> = { level: 20, power: 100 },
  source: GameTemplate = template,
) =>
  buildSolveRequest({
    template: source,
    profileId: 'p',
    profileBase: base,
    items,
    objectiveId: 'damage',
    constraints: [],
    skills,
  });

describe('buildSolveRequest y las armas elegidas', () => {
  /**
   * La restriccion viaja como `slotRestriction`. Lo que importa fijar es que
   * una eleccion VACIA no produce una restriccion vacia: `{ ids: [] }` hace que
   * el motor no acepte ninguna pieza en esa ranura y la busqueda devuelve cero
   * builds sin explicar por que.
   */
  const conArmas = (slotRestriction?: { slotId: string; ids: string[] }) =>
    buildSolveRequest({
      template,
      profileId: 'p',
      profileBase: { level: 20, power: 100 },
      items,
      objectiveId: 'damage',
      constraints: [],
      skills: {},
      ...(slotRestriction ? { slotRestriction } : {}),
    });

  it('sin eleccion no hay restriccion', () => {
    expect(conArmas()?.slotRestriction).toBeUndefined();
  });

  it('con una arma fijada, la restriccion llega al motor', () => {
    expect(conArmas({ slotId: 'weapon', ids: ['w9'] })?.slotRestriction).toEqual({
      slotId: 'weapon',
      ids: ['w9'],
    });
  });

  it('con varias, llegan las varias', () => {
    expect(conArmas({ slotId: 'weapon', ids: ['w1', 'w2'] })?.slotRestriction).toEqual({
      slotId: 'weapon',
      ids: ['w1', 'w2'],
    });
  });

  it('una lista vacia se descarta en vez de bloquear la busqueda', () => {
    // `weaponRestriction` ya devuelve `undefined` en ese caso; esto fija que
    // aunque alguien pase la lista vacia a mano, no se propaga.
    expect(conArmas({ slotId: 'weapon', ids: [] })?.slotRestriction).toBeUndefined();
  });
});

describe('buildSolveRequest y presupuesto por nivel', () => {
  it('deriva el presupuesto del nivel de la base efectiva', () => {
    expect(request()!.template.skillTrees?.[0].budget).toBe(19);
    expect(request({}, { level: 4, power: 100 })!.template.skillTrees?.[0].budget).toBe(3);
  });

  it('sanea la seleccion contra el presupuesto derivado', () => {
    expect(request({ focus: 5 }, { level: 3, power: 100 })!.skills).toEqual({ focus: 2 });
  });

  it('una plantilla con presupuesto fijo no cambia', () => {
    const fixed = {
      ...template,
      skillTrees: [{ ...tree, budget: 7, budgetAtStart: undefined, budgetPerLevel: undefined }],
    } as unknown as GameTemplate;

    const result = request({ focus: 3 }, { level: 20, power: 100 }, fixed);
    expect(result!.template.skillTrees?.[0].budget).toBe(7);
    expect(result!.skills).toEqual({ focus: 3 });
  });
});

describe('buildSolveRequest y el contexto', () => {
  const conContexto = {
    ...template,
    context: {
      values: { enemyDef: { label: 'Def', default: 0, min: 0, max: 200 } },
      conditionals: {},
    },
  } as unknown as GameTemplate;

  const withContext = (context?: Record<string, number>) =>
    buildSolveRequest({
      template: conContexto,
      profileId: 'p',
      profileBase: { level: 20, power: 100 },
      items,
      objectiveId: 'damage',
      constraints: [],
      skills: {},
      ...(context ? { context } : {}),
    });

  it('pasa el contexto al motor', () => {
    expect(withContext({ enemyDef: 100 })!.context).toEqual({ enemyDef: 100 });
  });

  it('sin contexto no inventa el campo, para no pisar los defectos del motor', () => {
    // El motor aplica los valores por defecto de la plantilla. Rellenarlos
    // aqui daria dos opiniones sobre cual es el defecto.
    expect(withContext()!.context).toBeUndefined();
  });

  it('un mapa vacio tampoco agrega el campo', () => {
    expect(withContext({})!.context).toBeUndefined();
  });
});

describe('buildSolveRequest y los efectos', () => {
  const conEfectos = {
    ...template,
    extensions: {
      effects: {
        kind: 'effects',
        definitions: [{ id: 'strength', name: 'Strength', maxLevel: 2, perLevel: [] }],
      },
    },
  } as unknown as GameTemplate;

  const withEffects = (effects?: { id: string; level: number }[]) =>
    buildSolveRequest({
      template: conEfectos,
      profileId: 'p',
      profileBase: { level: 20, power: 100 },
      items,
      objectiveId: 'damage',
      constraints: [],
      skills: {},
      ...(effects ? { effects } : {}),
    });

  it('pasa la seleccion al motor', () => {
    expect(withEffects([{ id: 'strength', level: 2 }])!.effects).toEqual([
      { id: 'strength', level: 2 },
    ]);
  });

  it('sin efectos no inventa el campo', () => {
    expect(withEffects()!.effects).toBeUndefined();
    expect(withEffects([])!.effects).toBeUndefined();
  });
});
