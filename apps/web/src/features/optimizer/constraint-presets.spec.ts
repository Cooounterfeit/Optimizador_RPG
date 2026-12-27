import type { SettingsRepository } from '@zenith/data-access';
import { describe, expect, it } from 'vitest';

import {
  makePreset,
  readPresets,
  writePresets,
  type ConstraintPreset,
} from './constraint-presets';

const repoSettings = () => {
  const map = new Map<string, unknown>();
  return {
    get: async <T = unknown>(key: string) => map.get(key) as T | undefined,
    set: async (key: string, value: unknown) => {
      map.set(key, value);
    },
    remove: async (key: string) => {
      map.delete(key);
    },
  } as unknown as Pick<SettingsRepository, 'get' | 'set'> & {
    get: <T = unknown>(key: string) => Promise<T | undefined>;
    set: (key: string, value: unknown) => Promise<void>;
  };
};

describe('constraint presets', () => {
  it('makePreset copia las condiciones y nombra el preset', () => {
    const original = [{ statId: 'critRate_', min: 100 }];
    const preset = makePreset('  Crit estable ', original);
    expect(preset.name).toBe('Crit estable');
    expect(preset.constraints).toEqual(original);
    expect(preset.constraints[0]).not.toBe(original[0]);
  });

  it('guarda y lee por juego sin pisar a otro', async () => {
    const repo = repoSettings();
    const a: ConstraintPreset[] = [makePreset('Crit estable', [{ statId: 'critRate_', min: 100 }])];
    const b: ConstraintPreset[] = [makePreset('ER segura', [{ statId: 'enerRech_', min: 120 }])];

    await writePresets('genshin', a, repo);
    await writePresets('terraria', b, repo);

    await expect(readPresets('genshin', repo)).resolves.toEqual(a);
    await expect(readPresets('terraria', repo)).resolves.toEqual(b);
    await expect(readPresets('otro', repo)).resolves.toEqual([]);
  });

  it('sin gameId devuelve vacio sin tocar el repositorio', async () => {
    const repo = {
      get: async () => {
        throw new Error('no deberia leerse');
      },
    } as unknown as Pick<SettingsRepository, 'get'>;
    await expect(readPresets(undefined, repo)).resolves.toEqual([]);
  });
});
