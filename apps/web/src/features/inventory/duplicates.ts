import type { Item } from '@zenith/shared-types';

/**
 * Piezas indistinguibles: mismo nombre, ranura, set, principal y stats finales.
 * Son las que el jugador puede borrar sin perder nada que el optimizador use.
 */
function signature(item: Item): string {
  const stats = Object.entries(item.stats)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}:${Math.round(value * 1000) / 1000}`)
    .join(',');
  return [item.slot, item.setId ?? '', item.name, item.mainStatKey ?? '', stats].join('|');
}

export function duplicateGroups(items: readonly Item[]): Item[][] {
  const byKey = new Map<string, Item[]>();
  for (const item of items) {
    const key = signature(item);
    const list = byKey.get(key);
    if (list) list.push(item);
    else byKey.set(key, [item]);
  }
  return [...byKey.values()].filter((group) => group.length > 1);
}

/** Ids sobrantes de cada grupo: se queda la de mayor nivel y el resto se puede borrar. */
export function duplicateExtras(items: readonly Item[]): string[] {
  return duplicateGroups(items).flatMap((group) => {
    const sorted = [...group].sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
    return sorted.slice(1).map((item) => item.id);
  });
}
