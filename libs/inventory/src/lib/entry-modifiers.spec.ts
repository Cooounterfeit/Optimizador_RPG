import { describe, expect, it } from 'vitest';

import { InventoryEntrySchema } from './entries.js';

const entry = {
  key: 'iron-helmet',
  name: 'Iron Helmet',
  rarity: 1,
  maxLevel: 1,
  modifierSlots: 3,
  modifierPools: ['armor'],
};

describe('InventoryEntrySchema · modificadores', () => {
  it('acepta slots y pools opcionales', () => {
    const parsed = InventoryEntrySchema.parse(entry);
    expect(parsed.modifierSlots).toBe(3);
    expect(parsed.modifierPools).toEqual(['armor']);
  });

  it('rechaza slots negativos', () => {
    expect(InventoryEntrySchema.safeParse({ ...entry, modifierSlots: -1 }).success).toBe(false);
  });

  it('una entrada sin modificadores sigue validando', () => {
    const parsed = InventoryEntrySchema.parse({ key: 'x', name: 'X', rarity: 1, maxLevel: 1 });
    expect(parsed.modifierSlots).toBeUndefined();
    expect(parsed.modifierPools).toBeUndefined();
  });
});
