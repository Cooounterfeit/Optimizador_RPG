import { describe, expect, it } from 'vitest';

import type { InventoryCatalog } from './catalog.js';
import { entryItem, listEntries } from './entries.js';
import { InventoryEntrySchema } from './entries.js';
import { InventoryRulesSchema } from './rules.js';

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

const rules = InventoryRulesSchema.parse({
  rarities: [1],
  artifactLevelRange: { min: 0, max: 1 },
  itemLevelRange: { min: 0, max: 1 },
});

const catalog: InventoryCatalog = {
  kind: 'inventory',
  entries: [
    {
      key: 'iron-helmet',
      name: 'Iron Helmet',
      rarity: 1,
      slot: 'helmet',
      maxLevel: 1,
      stats: {},
      modifierSlots: 2,
      modifierPools: ['armor'],
    },
  ],
  curves: {},
};

describe('listEntries · modificadores', () => {
  it('expone la capacidad y los pools de la entrada', () => {
    const [summary] = listEntries(catalog);
    expect(summary.modifierSlots).toBe(2);
    expect(summary.modifierPools).toEqual(['armor']);
  });
});

describe('entryItem · modificadores', () => {
  it('adjunta los modificadores elegidos como procedencia', () => {
    const item = entryItem(
      catalog,
      rules,
      'iron-helmet',
      1,
      'helmet',
      undefined,
      undefined,
      undefined,
      undefined,
      [{ id: 'protection', rank: 3 }],
    );
    expect(item?.modifiers).toEqual([{ id: 'protection', rank: 3 }]);
  });

  it('sin modificadores no agrega el campo', () => {
    const item = entryItem(catalog, rules, 'iron-helmet', 1, 'helmet');
    expect(item?.modifiers).toBeUndefined();
  });
});
