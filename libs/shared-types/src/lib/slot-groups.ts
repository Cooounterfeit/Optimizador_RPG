import type { GameTemplate, SlotDef, SlotGroupDef } from './game-template.js';

type ConContexto = Pick<GameTemplate, 'slots' | 'slotGroups' | 'context'>;

/** Cuantas ranuras tiene un grupo con el contexto dado (0..max, entero). */
export function countOfGroup(
  group: SlotGroupDef,
  template: ConContexto,
  context: Record<string, number> | undefined,
): number {
  const raw =
    context?.[group.countFrom] ?? template.context?.values?.[group.countFrom]?.default ?? 0;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(group.max, Math.round(raw)));
}

/**
 * Las ranuras efectivas de la plantilla: las fijas mas las de cada grupo, tantas
 * como diga el contexto.
 *
 * Los ids generados son `<grupo>_1`, `<grupo>_2`...; son estables mientras lo
 * sea el conteo, para que las piezas guardadas sigan apuntando a su ranura.
 * Una plantilla sin `slotGroups` devuelve sus ranuras tal cual.
 */
export function slotsWithGroups(
  template: ConContexto,
  context: Record<string, number> | undefined,
): SlotDef[] {
  const groups = template.slotGroups ?? [];
  if (groups.length === 0) return template.slots;

  const extra: SlotDef[] = [];
  for (const group of groups) {
    const count = countOfGroup(group, template, context);
    for (let i = 1; i <= count; i++) {
      extra.push({
        id: `${group.id}_${i}`,
        name: `${group.label} ${i}`,
        accepts: group.slot,
        ...(group.optional === undefined ? {} : { optional: group.optional }),
      });
    }
  }
  return [...template.slots, ...extra];
}
