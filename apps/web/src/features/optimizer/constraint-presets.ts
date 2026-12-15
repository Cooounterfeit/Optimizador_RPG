import type { SettingsRepository } from '@zenith/data-access';
import type { Constraint } from '@zenith/shared-types';

import { getSettingsRepository } from '../game/repositories';

const KEY = 'constraintPresets';

export interface ConstraintPreset {
  id: string;
  name: string;
  constraints: Constraint[];
}

type Lectura = Pick<SettingsRepository, 'get'>;
type Escritura = Pick<SettingsRepository, 'get' | 'set'>;

export function makePreset(name: string, constraints: readonly Constraint[]): ConstraintPreset {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || 'Preset',
    constraints: constraints.map((c) => ({ ...c })),
  };
}

/** Presets guardados para este juego (en `local_settings`, como el resto). */
export async function readPresets(
  gameId: string | undefined,
  repo: Lectura = getSettingsRepository(),
): Promise<ConstraintPreset[]> {
  if (!gameId) return [];
  try {
    const map = (await repo.get<Record<string, ConstraintPreset[]>>(KEY)) ?? {};
    const lista = map[gameId];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

export async function writePresets(
  gameId: string | undefined,
  presets: readonly ConstraintPreset[],
  repo: Escritura = getSettingsRepository(),
): Promise<void> {
  if (!gameId) return;
  try {
    const map = (await repo.get<Record<string, ConstraintPreset[]>>(KEY)) ?? {};
    await repo.set(KEY, { ...map, [gameId]: [...presets] });
  } catch {
    // Sin almacenamiento: el preset dura la sesion.
  }
}
