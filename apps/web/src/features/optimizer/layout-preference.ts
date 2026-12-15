import { uiDefaults, LAYOUTS } from '@zenith/shared-types';
import type { GameTemplate, LayoutId, UiResolved } from '@zenith/shared-types';

const key = (gameId: string) => `zo.layout.${gameId}`;

export interface LayoutStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): LayoutStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function isLayoutId(value: unknown): value is LayoutId {
  return typeof value === 'string' && (LAYOUTS as readonly string[]).includes(value);
}

/** Preferencia guardada por el jugador para este juego, si la hay. */
export function readPreferredLayout(
  gameId: string | undefined,
  storage: LayoutStorage | undefined = defaultStorage(),
): LayoutId | undefined {
  if (!gameId || !storage) return undefined;
  try {
    const raw = storage.getItem(key(gameId));
    return isLayoutId(raw) ? raw : undefined;
  } catch {
    return undefined;
  }
}

export function writePreferredLayout(
  gameId: string | undefined,
  layout: LayoutId,
  storage: LayoutStorage | undefined = defaultStorage(),
): void {
  if (!gameId || !storage) return;
  try {
    storage.setItem(key(gameId), layout);
  } catch {
    // Sin almacenamiento (modo privado, cuota llena): la preferencia dura la sesion.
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
