import { describe, expect, it } from 'vitest';

import { validateTemplate } from './validate.js';

const baseTemplate = (extensions?: Record<string, unknown>) => ({
  schemaVersion: '0.1',
  gameId: 'mod-test',
  name: 'Mod test',
  description: '',
  stats: [
    { id: 'armor', name: 'Armor', unit: 'flat' },
    { id: 'protection', name: 'Protection', unit: 'flat' },
  ],
  slots: [{ id: 'helmet', name: 'Helmet' }],
  sets: [],
  derived: [],
  objectives: [
    { id: 'ehp', name: 'EHP', description: '', kind: 'nonlinear', formula: 'armor + protection' },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: { armor: 0 } }],
  constrainableStats: [],
  selfTests: [],
  ...(extensions ? { extensions } : {}),
});

interface TestModifiers {
  kind: 'modifiers';
  definitions: {
    id: string;
    name: string;
    maxRank: number;
    effectsPerRank: Record<string, number>;
    exclusiveGroup?: string;
  }[];
  pools: Record<string, string[]>;
  slots?: Record<string, { modifierSlots: number; pools: string[] }>;
}

const modifiers = (): TestModifiers => ({
  kind: 'modifiers',
  definitions: [
    { id: 'protection', name: 'Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
    { id: 'blast_protection', name: 'Blast Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
  ],
  pools: { armor: ['protection', 'blast_protection'] },
});

const catalog = () => ({
  kind: 'inventory',
  catalog: {
    kind: 'inventory',
    entries: [
      { key: 'iron-helmet', name: 'Iron Helmet', rarity: 1, maxLevel: 1, modifierSlots: 3, modifierPools: ['armor'] },
    ],
  },
  rules: {},
});

const item = (mods?: { id: string; rank: number }[]) => ({
  id: 'iron-helmet--x',
  slot: 'helmet',
  setId: null,
  name: 'Iron Helmet',
  key: 'iron-helmet',
  stats: { armor: 2 },
  ...(mods ? { modifiers: mods } : {}),
});

const codes = (r: ReturnType<typeof validateTemplate>) => r.issues.map((i) => i.code);
const errors = (r: ReturnType<typeof validateTemplate>) => r.issues.filter((i) => i.severity === 'error');

describe('validateTemplate · modificadores', () => {
  it('acepta una plantilla con modificadores validos', () => {
    const r = validateTemplate(
      baseTemplate({ modifiers: modifiers(), inventory: catalog() }),
      [item([{ id: 'protection', rank: 3 }])],
    );
    expect(errors(r), JSON.stringify(r.issues)).toHaveLength(0);
  });

  it('sin declaracion, una plantilla sin modificadores sigue valida', () => {
    const r = validateTemplate(baseTemplate(), [item()]);
    expect(errors(r), JSON.stringify(r.issues)).toHaveLength(0);
  });

  it('rechaza stats inexistentes en effectsPerRank', () => {
    const bad = modifiers();
    bad.definitions[0].effectsPerRank = { nope: 1 };
    const r = validateTemplate(baseTemplate({ modifiers: bad }), [item()]);
    expect(codes(r)).toContain('E_MODIFICADOR_STAT');
  });

  it('rechaza pools que apuntan a modificadores inexistentes', () => {
    const bad = modifiers();
    bad.pools.armor = ['protection', 'missing'];
    const r = validateTemplate(baseTemplate({ modifiers: bad }), [item()]);
    expect(codes(r)).toContain('E_MODIFICADOR_POOL');
  });

  it('rechaza modificadores desconocidos en una pieza', () => {
    const r = validateTemplate(
      baseTemplate({ modifiers: modifiers() }),
      [item([{ id: 'nope', rank: 1 }])],
    );
    expect(codes(r)).toContain('E_MODIFICADOR_DESCONOCIDO');
  });

  it('rechaza un rango fuera del maximo', () => {
    const r = validateTemplate(
      baseTemplate({ modifiers: modifiers() }),
      [item([{ id: 'protection', rank: 9 }])],
    );
    expect(codes(r)).toContain('E_MODIFICADOR_RANGO_ITEM');
  });

  it('rechaza dos modificadores del mismo grupo exclusivo', () => {
    const r = validateTemplate(
      baseTemplate({ modifiers: modifiers() }),
      [item([{ id: 'protection', rank: 1 }, { id: 'blast_protection', rank: 1 }])],
    );
    expect(codes(r)).toContain('E_MODIFICADOR_EXCLUSIVO');
  });

  it('rechaza mas modificadores de los que admite la entrada', () => {
    const cat = catalog();
    cat.catalog.entries[0].modifierSlots = 0;
    const r = validateTemplate(
      baseTemplate({ modifiers: modifiers(), inventory: cat }),
      [item([{ id: 'protection', rank: 1 }])],
    );
    expect(codes(r)).toContain('E_MODIFICADOR_SLOTS_ITEM');
  });

  it('rechaza entradas que usan un pool inexistente', () => {
    const cat = catalog();
    cat.catalog.entries[0].modifierPools = ['nope'];
    const r = validateTemplate(
      baseTemplate({ modifiers: modifiers(), inventory: cat }),
      [item()],
    );
    expect(codes(r)).toContain('E_MODIFICADOR_ENTRADA_POOL');
  });

  it('avisa si hay piezas con modificadores sin declaracion', () => {
    const r = validateTemplate(baseTemplate(), [item([{ id: 'protection', rank: 1 }])]);
    expect(codes(r)).toContain('W_MODIFICADOR_SIN_DECLARACION');
    expect(errors(r), JSON.stringify(r.issues)).toHaveLength(0);
  });

  it('rechaza una ranura con un pool inexistente', () => {
    const bad = modifiers();
    bad.slots = { helmet: { modifierSlots: 2, pools: ['nope'] } };
    const r = validateTemplate(baseTemplate({ modifiers: bad }), [item()]);
    expect(codes(r)).toContain('E_MODIFICADOR_ENTRADA_POOL');
  });

  it('rechaza una extension declarada pero fuera de contrato', () => {
    const bad = modifiers();
    bad.slots = { helmet: { modifierSlots: -1, pools: ['armor'] } };
    const r = validateTemplate(baseTemplate({ modifiers: bad }), [item()]);
    expect(codes(r)).toContain('E_MODIFICADOR_FORMA');
  });
});
