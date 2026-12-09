import { describe, expect, it } from 'vitest';

import { ItemSchema } from './item.js';
import {
  ModifierPointerSchema,
  formatModifier,
  legalModifierDefs,
  modifierCapacityFor,
  modifierName,
  modifierPointer,
} from './modifiers.js';

const pointer = () => ({
  kind: 'modifiers' as const,
  definitions: [
    { id: 'protection', name: 'Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
    { id: 'blast_protection', name: 'Blast Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
    { id: 'unbreaking', name: 'Unbreaking', maxRank: 3, effectsPerRank: { durability: 1 } },
  ],
  pools: { armor: ['protection', 'blast_protection'], utility: ['unbreaking'] },
  slots: { helmet: { modifierSlots: 2, pools: ['armor', 'utility'] } },
});

describe('ModifierPointerSchema', () => {
  it('valida un puntero con definiciones y pools', () => {
    const parsed = ModifierPointerSchema.parse(pointer());
    expect(parsed.pools.armor).toEqual(['protection', 'blast_protection']);
  });

  it('deja pools y slots como objetos vacios si no se declaran', () => {
    const parsed = ModifierPointerSchema.parse({ kind: 'modifiers', definitions: [] });
    expect(parsed.pools).toEqual({});
    expect(parsed.slots).toEqual({});
  });
});

describe('modifierPointer', () => {
  it('lee extensions.modifiers', () => {
    expect(modifierPointer({ extensions: { modifiers: pointer() } })?.definitions).toHaveLength(3);
  });

  it('devuelve null si no hay extension', () => {
    expect(modifierPointer({})).toBeNull();
    expect(modifierPointer({ extensions: { inventory: {} } })).toBeNull();
  });

  it('devuelve null si la extension es invalida', () => {
    expect(modifierPointer({ extensions: { modifiers: { kind: 'nope', definitions: [] } } })).toBeNull();
  });
});

describe('modifierCapacityFor', () => {
  const parsed = ModifierPointerSchema.parse(pointer());

  it('la entrada del catalogo manda sobre la ranura', () => {
    expect(
      modifierCapacityFor(parsed, 'helmet', { modifierSlots: 1, modifierPools: ['utility'] }),
    ).toEqual({ slots: 1, pools: ['utility'] });
  });

  it('sin entrada usa los defaults de la ranura', () => {
    expect(modifierCapacityFor(parsed, 'helmet')).toEqual({
      slots: 2,
      pools: ['armor', 'utility'],
    });
  });

  it('sin declaracion no acepta modificadores', () => {
    expect(modifierCapacityFor(parsed, 'boots')).toEqual({ slots: 0, pools: [] });
  });
});

describe('legalModifierDefs', () => {
  it('devuelve solo los definidos en los pools pedidos', () => {
    const parsed = ModifierPointerSchema.parse(pointer());
    expect(legalModifierDefs(parsed, ['utility']).map((def) => def.id)).toEqual(['unbreaking']);
    expect(legalModifierDefs(parsed, ['armor']).map((def) => def.id)).toEqual([
      'protection',
      'blast_protection',
    ]);
    expect(legalModifierDefs(parsed, ['nope'])).toEqual([]);
  });
});

describe('modifierName / formatModifier', () => {
  const parsed = ModifierPointerSchema.parse(pointer());

  it('resuelve el nombre y cae al id', () => {
    expect(modifierName(parsed, 'protection')).toBe('Protection');
    expect(modifierName(parsed, 'missing')).toBe('missing');
  });

  it('formatea nombre y rango', () => {
    expect(formatModifier(parsed, { id: 'protection', rank: 3 })).toBe('Protection 3');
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
