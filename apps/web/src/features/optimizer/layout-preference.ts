import { uiDefaults, LAYOUTS } from '@zenith/shared-types';
import type { GameTemplate, LayoutId, UiResolved } from '@zenith/shared-types';
import type { SettingsRepository } from '@zenith/data-access';

import { getSettingsRepository } from '../game/repositories';

/** Clave de `local_settings` que guarda { [gameId]: layout }. */
const KEY = 'layoutByGame';

export function isLayoutId(value: unknown): value is LayoutId {
  return typeof value === 'string' && (LAYOUTS as readonly string[]).includes(value);
}

type Lectura = Pick<SettingsRepository, 'get'>;
type Escritura = Pick<SettingsRepository, 'get' | 'set'>;

/**
 * Preferencia de layout del jugador para este juego.
 *
 * Vive en `local_settings` (Dexie), como el resto del estado del jugador: no
 * en `localStorage`. Un mapa por gameId en una sola fila, validado al leer y al
 * escribir; si la lectura falla o el valor es basura, se responde "sin
 * preferencia" y manda el default de la plantilla.
 */
export async function readPreferredLayout(
  gameId: string | undefined,
  repo: Lectura = getSettingsRepository(),
): Promise<LayoutId | undefined> {
  if (!gameId) return undefined;
  try {
    const map = (await repo.get<Record<string, string>>(KEY)) ?? {};
    const raw = map[gameId];
    return isLayoutId(raw) ? raw : undefined;
  } catch {
    return undefined;
  }
}

export async function writePreferredLayout(
  gameId: string | undefined,
  layout: LayoutId,
  repo: Escritura = getSettingsRepository(),
): Promise<void> {
  if (!gameId) return;
  try {
    const map = (await repo.get<Record<string, string>>(KEY)) ?? {};
    await repo.set(KEY, { ...map, [gameId]: layout });
  } catch {
    // Sin almacenamiento disponible: la eleccion dura lo que dure la sesion.
  }
}

/**
 * Layout efectivo: la preferencia del jugador si la plantilla la permite; si
 * no, lo que diga `uiDefaults` (plantilla o regla por numero de ranuras).
 */
export function resolveLayout(
  template: Pick<GameTemplate, 'slots' | 'ui'> | undefined,
  preferred?: LayoutId,
): UiResolved {
  const base = uiDefaults(template?.ui, template?.slots?.length ?? 0);
  if (preferred && base.allowed.includes(preferred)) {
    return { layout: preferred, allowed: base.allowed };
  }
  return base;
}
