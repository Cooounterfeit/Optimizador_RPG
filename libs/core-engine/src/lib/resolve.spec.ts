import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item, ModifierPointer, SolveRequest } from '@zenith/shared-types';
import { ModifierPointerSchema } from '@zenith/shared-types';

import { solve, solveBruteForceTop } from './optimizer.js';
import { prepareRequest, resolveModifiers } from './resolve.js';

const pointer: ModifierPointer = ModifierPointerSchema.parse({
  kind: 'modifiers',
  definitions: [
    { id: 'sharpness', name: 'Sharpness', maxRank: 5, effectsPerRank: { atk: 1 } },
    { id: 'protection', name: 'Protection', maxRank: 4, effectsPerRank: { armor: 2 } },
  ],
  pools: { weapon: ['sharpness'], armor: ['protection'] },
});

const tpl = (over: Partial<GameTemplate> = {}): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'mod',
  name: 'Mod',
  description: '',
  stats: [
    { id: 'atk', name: 'Atk', unit: 'flat' },
    { id: 'armor', name: 'Armor', unit: 'flat' },
  ],
  slots: [{ id: 'weapon', name: 'Weapon' }, { id: 'chest', name: 'Chest' }],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'o', description: '', kind: 'linear', formula: 'atk + armor' }],
  baseProfiles: [{ id: 'p', name: 'p', base: { atk: 0, armor: 0 } }],
  constrainableStats: [],
  ...over,
});

const sword = (modifiers?: Item['modifiers']): Item => ({
  id: 'sword',
  slot: 'weapon',
  setId: null,
  name: 'Sword',
  stats: { atk: 5 },
  ...(modifiers ? { modifiers } : {}),
});

const chest = (modifiers?: Item['modifiers']): Item => ({
  id: 'chest',
  slot: 'chest',
  setId: null,
  name: 'Chest',
  stats: { armor: 1 },
  ...(modifiers ? { modifiers } : {}),
});

const request = (items: Item[], template = tpl({ extensions: { modifiers: pointer } })): SolveRequest => ({
  template,
  items,
  profileId: 'p',
  objectiveId: 'o',
  constraints: [],
  topN: 1,
});

describe('resolveModifiers', () => {
  it('suma effectsPerRank por rango', () => {
    const [out] = resolveModifiers([sword([{ id: 'sharpness', rank: 3 }])], pointer);
    expect(out.stats).toEqual({ atk: 8 });
  });

  it('no muta la pieza original', () => {
    const original = sword([{ id: 'sharpness', rank: 3 }]);
    resolveModifiers([original], pointer);
    expect(original.stats).toEqual({ atk: 5 });
  });

  it('conserva los modificadores como procedencia', () => {
    const [out] = resolveModifiers([sword([{ id: 'sharpness', rank: 3 }])], pointer);
    expect(out.modifiers).toEqual([{ id: 'sharpness', rank: 3 }]);
  });

  it('recorta el rango al maxRank declarado', () => {
    const [out] = resolveModifiers([sword([{ id: 'sharpness', rank: 99 }])], pointer);
    expect(out.stats).toEqual({ atk: 10 });
  });

  it('ignora modificadores que la plantilla no define', () => {
    const [out] = resolveModifiers([sword([{ id: 'nope', rank: 3 }])], pointer);
    expect(out.stats).toEqual({ atk: 5 });
  });

  it('es idempotente al aplicarse sobre su propia salida', () => {
    const once = resolveModifiers([sword([{ id: 'sharpness', rank: 2 }])], pointer);
    const twice = resolveModifiers(once, pointer);
    expect(twice[0].stats).toEqual({ atk: 7 });
  });

  it('devuelve la misma lista cuando no hay nada que resolver', () => {
    const items = [sword(), chest()];
    expect(resolveModifiers(items, pointer)).toBe(items);
  });
});

describe('prepareRequest', () => {
  it('sin extensions.modifiers devuelve la MISMA peticion', () => {
    const req = request([sword([{ id: 'sharpness', rank: 5 }])], tpl());
    expect(prepareRequest(req)).toBe(req);
  });

  it('sin modificadores en las piezas devuelve la MISMA peticion', () => {
    const req = request([sword(), chest()]);
    expect(prepareRequest(req)).toBe(req);
  });

  it('con modificadores devuelve una peticion con stats resueltos', () => {
    const req = request([sword([{ id: 'sharpness', rank: 2 }]), chest([{ id: 'protection', rank: 2 }])]);
    const prepared = prepareRequest(req);
    expect(prepared).not.toBe(req);
    expect(prepared.items[0].stats).toEqual({ atk: 7 });
    expect(prepared.items[1].stats).toEqual({ armor: 5 });
    expect(req.items[0].stats).toEqual({ atk: 5 });
  });
});

describe('solve con modificadores', () => {
  it('el puntaje incluye el bono del modificador', () => {
    const sin = solve(request([sword(), chest()]));
    const con = solve(request([sword([{ id: 'sharpness', rank: 5 }]), chest([{ id: 'protection', rank: 4 }])]));
    expect(sin.builds[0].score).toBe(6);
    expect(con.builds[0].score).toBe(5 + 5 + 1 + 8);
  });

  it('finalStats incluye lo aportado por el modificador', () => {
    const r = solve(request([sword([{ id: 'sharpness', rank: 4 }]), chest()]));
    expect(r.builds[0].finalStats).toMatchObject({ atk: 9, armor: 1 });
  });

  it('no cambia los itemIds ni la ranura de la pieza', () => {
    const r = solve(request([sword([{ id: 'sharpness', rank: 4 }]), chest()]));
    expect(r.builds[0].itemIds).toEqual(['sword', 'chest']);
  });

  it('resolver dos veces no duplica el bono', () => {
    const req = request([sword([{ id: 'sharpness', rank: 3 }]), chest()]);
    const a = solve(req);
    const b = solve(req);
    expect(b.builds[0].score).toBe(a.builds[0].score);
    expect(b.builds[0].finalStats).toEqual(a.builds[0].finalStats);
  });

  it('una plantilla sin declaracion calcula igual que antes', () => {
    const items = [sword(), chest()];
    const sin = solve(request(items, tpl()));
    const base = solve({ ...request(items, tpl()), items: [...items] });
    expect(sin.builds[0]).toEqual(base.builds[0]);
  });

  it('las cotas siguen exactas: B&B coincide con fuerza bruta', () => {
    const items = [
      sword([{ id: 'sharpness', rank: 5 }]),
      { ...sword(), id: 'sword-plain', stats: { atk: 9 } },
      chest([{ id: 'protection', rank: 4 }]),
      { ...chest(), id: 'chest-plain', stats: { armor: 5 } },
    ];
    const req = { ...request(items), topN: 3 };
    const bb = solve(req);
    const bf = solveBruteForceTop(req);
    expect(bb.stats.provenOptimal).toBe(true);
    expect(bb.builds.map((b) => b.score)).toEqual(bf.map((b) => b.score));
    expect(bb.builds.map((b) => b.itemIds)).toEqual(bf.map((b) => b.itemIds));
  });

  it('un modificador no declarado no rompe la busqueda', () => {
    const r = solve(request([sword([{ id: 'desconocido', rank: 2 }]), chest()]));
    expect(r.builds[0].score).toBe(6);
  });
});
