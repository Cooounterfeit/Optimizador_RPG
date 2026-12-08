import { describe, expect, it } from 'vitest';

import { ItemSchema } from './item.js';
import {
  MODIFIER_VARIANT_LIMIT,
  ModifierPointerSchema,
  modifierPointer,
  modifierVariantBound,
} from './modifiers.js';

const pointer = () => ({
  kind: 'modifiers' as const,
  definitions: [
    { id: 'protection', name: 'Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
    { id: 'blast_protection', name: 'Blast Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
  ],
  pools: { armor: ['protection', 'blast_protection'] },
});

describe('ModifierPointerSchema', () => {
  it('valida un puntero con definiciones y pools', () => {
    const parsed = ModifierPointerSchema.parse(pointer());
    expect(parsed.pools.armor).toEqual(['protection', 'blast_protection']);
  });

  it('deja pools como objeto vacio si no se declara', () => {
    const parsed = ModifierPointerSchema.parse({ kind: 'modifiers', definitions: [] });
    expect(parsed.pools).toEqual({});
  });
});

describe('modifierPointer', () => {
  it('lee extensions.modifiers', () => {
    expect(modifierPointer({ extensions: { modifiers: pointer() } })?.definitions).toHaveLength(2);
  });

  it('devuelve null si no hay extension', () => {
    expect(modifierPointer({})).toBeNull();
    expect(modifierPointer({ extensions: { inventory: {} } })).toBeNull();
  });

  it('devuelve null si la extension es invalida', () => {
    expect(modifierPointer({ extensions: { modifiers: { kind: 'nope', definitions: [] } } })).toBeNull();
  });
});

describe('modifierVariantBound', () => {
  const parsed = ModifierPointerSchema.parse(pointer());

  it('sin slots devuelve 1', () => {
    expect(modifierVariantBound({}, parsed)).toBe(1);
  });

  it('cuenta el slot vacio mas los rangos del pool', () => {
    // 1 + maxRank(protection=4) + maxRank(blast=4) = 9
    expect(modifierVariantBound({ modifierSlots: 1, modifierPools: ['armor'] }, parsed)).toBe(9);
    expect(modifierVariantBound({ modifierSlots: 2, modifierPools: ['armor'] }, parsed)).toBe(81);
    expect(MODIFIER_VARIANT_LIMIT).toBeGreaterThan(81);
  });
});

describe('ItemSchema.modifiers', () => {
  const baseItem = { id: 'i', slot: 'helmet', setId: null, name: 'Iron Helmet', stats: { armor: 2 } };

  it('acepta modificadores con rango positivo', () => {
    expect(ItemSchema.safeParse({ ...baseItem, modifiers: [{ id: 'protection', rank: 3 }] }).success).toBe(true);
  });

  it('rechaza rango menor que 1', () => {
    expect(ItemSchema.safeParse({ ...baseItem, modifiers: [{ id: 'protection', rank: 0 }] }).success).toBe(false);
  });
});
