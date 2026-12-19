import type { SettingsRepository } from '@zenith/data-access';

import { getSettingsRepository } from '../game/repositories';

/** Clave de `local_settings` que guarda { [gameId]: vista }. */
const KEY = 'inventoryViewByGame';

export const INVENTORY_VIEWS = ['cards', 'compact', 'list'] as const;
export type InventoryView = (typeof INVENTORY_VIEWS)[number];

export function isInventoryView(value: unknown): value is InventoryView {
  return typeof value === 'string' && (INVENTORY_VIEWS as readonly string[]).includes(value);
}

type Lectura = Pick<SettingsRepository, 'get'>;
type Escritura = Pick<SettingsRepository, 'get' | 'set'>;

/** Vista preferida del inventario para este juego (Dexie, local_settings). */
export async function readInventoryView(
  gameId: string | undefined,
  repo: Lectura = getSettingsRepository(),
): Promise<InventoryView | undefined> {
  if (!gameId) return undefined;
  try {
    const map = (await repo.get<Record<string, string>>(KEY)) ?? {};
    const raw = map[gameId];
    return isInventoryView(raw) ? raw : undefined;
  } catch {
    return undefined;
  }
}

export async function writeInventoryView(
  gameId: string | undefined,
  view: InventoryView,
  repo: Escritura = getSettingsRepository(),
): Promise<void> {
  if (!gameId) return;
  try {
    const map = (await repo.get<Record<string, string>>(KEY)) ?? {};
    await repo.set(KEY, { ...map, [gameId]: view });
  } catch {
    // Sin almacenamiento: la eleccion dura la sesion.
  }
}
