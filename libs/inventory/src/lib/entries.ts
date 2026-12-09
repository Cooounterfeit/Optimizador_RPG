import type { Item } from '@zenith/shared-types';
import { z } from 'zod';

import type { InventoryCatalog } from './catalog.js';
import { ascensionStep, type InventoryRules } from './rules.js';

/** Un stat de una entrada puede ser fijo o crecer con el nivel. */
export const EntryStatSchema = z
  .object({
    value: z.number().optional(),
    base: z.number().optional(),
    curve: z.string().optional(),
    percent: z.boolean().optional(),
    ascension: z.array(z.number()).optional(),
  })
  .refine((stat) => stat.value !== undefined || stat.base !== undefined, {
    message: 'An entry stat needs value or base.',
  });

/**
 * Una pasiva del arma, con su valor por refinamiento.
 *
 * `values` va de R1 a R5 porque el refinamiento vive en la PIEZA, no en el
 * catalogo: la misma entrada sirve para las cinco variantes de la misma arma.
 */
export const EntryPassiveSchema = z.object({
  /** Condicional del contexto que la enciende. Sin el, siempre activa. */
  cond: z.string().optional(),
  /** El condicional vale por CARGAS (Kagura: +12 % por carga). */
  porCarga: z.boolean().optional(),
  statId: z.string(),
  /** R1..R5. Se elige con el `refinement` de la pieza. */
  values: z.array(z.number()),
  label: z.string().optional(),
});

export type EntryPassive = z.infer<typeof EntryPassiveSchema>;

export const InventoryEntrySchema = z.object({
  key: z.string(),
  name: z.string(),
  rarity: z.number(),
  type: z.string().nullable().optional(),
  slot: z.string().optional(),
  maxLevel: z.number(),
  stats: z.record(z.string(), EntryStatSchema).default({}),
  /** Pasivas del arma. Se resuelven a numero al crear la pieza. */
  passives: z.array(EntryPassiveSchema).optional(),
  /** Cuántos modificadores (encantamientos, prefijos...) admite esta pieza. */
  modifierSlots: z.number().int().min(0).optional(),
  /** Pools de modificadores que puede recibir esta pieza. */
  modifierPools: z.array(z.string()).optional(),
  requires: z.record(z.string(), z.number()).optional(),
  iconKey: z.string().optional(),
});

export type InventoryEntry = z.infer<typeof InventoryEntrySchema>;

export interface EntrySummary {
  key: string;
  name: string;
  rarity: number;
  type: string | null;
  slot: string | null;
  maxLevel: number;
  /** Capacidad de modificadores y pools legales, para el selector de la UI. */
  modifierSlots?: number;
  modifierPools?: string[];
}

/** Catalogo completo, ordenado por nombre, para la pantalla de catalogo. */
export function listEntries(catalog: InventoryCatalog): EntrySummary[] {
  return catalog.entries
    .map((entry) => ({
      key: entry.key,
      name: entry.name,
      rarity: entry.rarity,
      type: entry.type ?? null,
      slot: entry.slot ?? null,
      maxLevel: entry.maxLevel,
      ...(entry.modifierSlots === undefined ? {} : { modifierSlots: entry.modifierSlots }),
      ...(entry.modifierPools === undefined ? {} : { modifierPools: entry.modifierPools }),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Stats de una entrada a su nivel y ascension.
 *
 * Cada stat declara si es fijo (`value`) o si crece (`base` * curva). El bono
 * de ascension se toma del descriptor, no de un corte hardcodeado.
 */
export function entryStats(
  entry: InventoryEntry,
  curves: InventoryCatalog['curves'],
  level: number,
  ascension: number | undefined,
  rules: InventoryRules,
): Record<string, number> {
  const out: Record<string, number> = {};
  const lvl = Math.max(1, Math.min(level || 1, entry.maxLevel));
  const step = ascension ?? ascensionStep(lvl, rules.ascensionLevels);

  for (const [stat, definition] of Object.entries(entry.stats)) {
    if (definition.value !== undefined) {
      out[stat] = definition.value;
      continue;
    }

    const multiplier = definition.curve ? (curves[String(lvl)]?.[definition.curve] ?? 1) : 1;
    const ascensionValue = definition.ascension
      ? (definition.ascension[Math.max(0, Math.min(step, definition.ascension.length - 1))] ?? 0)
      : 0;
    const value =
      (definition.base ?? 0) * multiplier * (definition.percent ? 100 : 1) + ascensionValue;

    out[stat] = Math.round(value * 10) / 10;
  }

  return out;
}

export function entryStatsByKey(
  catalog: InventoryCatalog,
  rules: InventoryRules,
  key: string,
  level: number,
  ascension?: number,
): Record<string, number> {
  const entry = catalog.entries.find((candidate) => candidate.key === key);
  return entry ? entryStats(entry, catalog.curves, level, ascension, rules) : {};
}

/**
 * Resuelve las pasivas de una entrada al refinamiento de la pieza.
 *
 * El refinamiento se recorta a 1..5 y al rango de `values`: una pieza con
 * `refinement: 0` (o sin el) usa R1, que es el valor mas bajo y el que no
 * inventa nada.
 */
export function entryPassives(
  entry: InventoryEntry,
  refinement: number | undefined,
): Item['passives'] {
  if (!entry.passives?.length) return undefined;
  const r = Math.max(1, Math.min(Math.floor(refinement ?? 1), 5));

  return entry.passives.map((pasiva) => {
    const value = pasiva.values[Math.min(r - 1, pasiva.values.length - 1)] ?? 0;
    return {
      ...(pasiva.cond ? { cond: pasiva.cond } : {}),
      ...(pasiva.porCarga ? { porCarga: true } : {}),
      statId: pasiva.statId,
      value,
      ...(pasiva.label ? { label: pasiva.label } : {}),
    };
  });
}

/** Convierte una entrada del catalogo en una pieza del inventario. */
export function entryItem(
  catalog: InventoryCatalog,
  rules: InventoryRules,
  key: string,
  level: number,
  slot?: string,
  ascension?: number,
  refinement?: number,
  modifiers?: Item['modifiers'],
): Item | null {
  const entry = catalog.entries.find((candidate) => candidate.key === key);
  if (!entry) return null;

  const lvl = Math.max(1, Math.min(level || 1, entry.maxLevel));
  const stats = entryStats(entry, catalog.curves, lvl, ascension, rules);
  const passives = entryPassives(entry, refinement);

  return {
    id: `entry-${key}-${lvl}`,
    slot: slot ?? entry.slot ?? rules.weaponSlot ?? 'item',
    setId: null,
    name: `${entry.name} · Lv. ${lvl}`,
    key: entry.key,
    rarity: entry.rarity,
    level: lvl,
    stats,
    ...(passives ? { passives } : {}),
    ...(refinement === undefined ? {} : { refinement }),
    ...(modifiers && modifiers.length > 0 ? { modifiers } : {}),
    requires: entry.requires,
  };
}
