import type { SettingsRepository } from '@zenith/data-access';
import type { GameTemplate } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import {
  isLayoutId,
  readPreferredLayout,
  resolveLayout,
  writePreferredLayout,
} from './layout-preference';

const repoSettings = () => {
  const map = new Map<string, unknown>();
  const repo = {
    get: async <T = unknown>(key: string) => map.get(key) as T | undefined,
    set: async (key: string, value: unknown) => {
      map.set(key, value);
    },
    remove: async (key: string) => {
      map.delete(key);
    },
  };
  return repo as unknown as Pick<SettingsRepository, 'get' | 'set'> & {
    get: <T = unknown>(key: string) => Promise<T | undefined>;
    set: (key: string, value: unknown) => Promise<void>;
  };
};

const plantilla = (ranuras: number, ui?: GameTemplate['ui']) =>
  ({
    slots: Array.from({ length: ranuras }, (_, i) => ({ id: `s${i}`, name: `S${i}` })),
    ui,
  }) as unknown as Pick<GameTemplate, 'slots' | 'ui'>;

describe('layout-preference', () => {
  it('sin preferencia ni ui aplica la regla por numero de ranuras', () => {
    expect(resolveLayout(plantilla(6)).layout).toBe('cards');
    expect(resolveLayout(plantilla(10)).layout).toBe('compact');
    expect(resolveLayout(plantilla(20)).layout).toBe('grid');
  });

  it('respeta la preferencia del jugador si la plantilla la permite', () => {
    const t = plantilla(6, { layout: { allowed: ['cards', 'compact'] } });
    expect(resolveLayout(t, 'compact').layout).toBe('compact');
  });

  it('ignora una preferencia que la plantilla prohibe', () => {
    const t = plantilla(6, { layout: { default: 'compact', allowed: ['compact'] } });
    expect(resolveLayout(t, 'cards').layout).toBe('compact');
  });

  it('guarda y lee por juego sin pisar a los demas', async () => {
    const repo = repoSettings();
    await writePreferredLayout('genshin', 'grid', repo);
    await writePreferredLayout('terraria', 'compact', repo);
    await expect(readPreferredLayout('genshin', repo)).resolves.toBe('grid');
    await expect(readPreferredLayout('terraria', repo)).resolves.toBe('compact');
    await expect(readPreferredLayout('otro', repo)).resolves.toBeUndefined();
  });

  it('ignora valores invalidos guardados', async () => {
    const repo = repoSettings();
    await repo.set('layoutByGame', { genshin: 'mosaico' });
    await expect(readPreferredLayout('genshin', repo)).resolves.toBeUndefined();
    expect(isLayoutId('cards')).toBe(true);
    expect(isLayoutId('mosaico')).toBe(false);
  });
});
