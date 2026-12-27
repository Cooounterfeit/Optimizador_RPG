import { describe, expect, it } from 'vitest';

import type { GameTemplate, SlotGroupDef } from './game-template.js';
import { countOfGroup, slotsWithGroups } from './slot-groups.js';

const grupo: SlotGroupDef = {
  id: 'accessory',
  label: 'Accessories',
  slot: 'accessory',
  countFrom: 'accessorySlots',
  max: 7,
  optional: true,
};

const plantilla = {
  slots: [{ id: 'helmet', name: 'Helmet' }],
  slotGroups: [grupo],
  context: { values: { accessorySlots: { label: 'Slots', default: 5, min: 0, max: 7 } } },
} as unknown as Pick<GameTemplate, 'slots' | 'slotGroups' | 'context'>;

describe('slotGroups', () => {
  it('expande el grupo segun el contexto', () => {
    const slots = slotsWithGroups(plantilla, { accessorySlots: 6 });
    expect(slots.map((s) => s.id)).toEqual([
      'helmet',
      'accessory_1',
      'accessory_2',
      'accessory_3',
      'accessory_4',
      'accessory_5',
      'accessory_6',
    ]);
    expect(slots[1]).toMatchObject({
      name: 'Accessories 1',
      optional: true,
      accepts: 'accessory',
    });
  });

  it('sin contexto usa el default de la plantilla', () => {
    expect(countOfGroup(grupo, plantilla, undefined)).toBe(5);
    expect(slotsWithGroups(plantilla, undefined)).toHaveLength(6);
  });

  it('acota al rango 0..max y redondea', () => {
    expect(countOfGroup(grupo, plantilla, { accessorySlots: -3 })).toBe(0);
    expect(countOfGroup(grupo, plantilla, { accessorySlots: 99 })).toBe(7);
    expect(countOfGroup(grupo, plantilla, { accessorySlots: 5.6 })).toBe(6);
  });

  it('sin slotGroups devuelve las ranuras tal cual', () => {
    const sinGrupos = { slots: plantilla.slots } as unknown as Pick<
      GameTemplate,
      'slots' | 'slotGroups' | 'context'
    >;
    expect(slotsWithGroups(sinGrupos, {})).toEqual(plantilla.slots);
  });
});
