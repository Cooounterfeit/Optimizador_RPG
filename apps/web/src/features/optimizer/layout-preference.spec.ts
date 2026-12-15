import type { GameTemplate } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import {
  isLayoutId,
  readPreferredLayout,
  resolveLayout,
  writePreferredLayout,
} from './layout-preference';

const memoria = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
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

  it('guarda y lee por juego', () => {
    const storage = memoria();
    writePreferredLayout('genshin', 'grid', storage);
    expect(readPreferredLayout('genshin', storage)).toBe('grid');
    expect(readPreferredLayout('terraria', storage)).toBeUndefined();
  });

  it('ignora basura guardada y valores desconocidos', () => {
    const storage = memoria();
    storage.setItem('zo.layout.genshin', 'mosaico');
    expect(readPreferredLayout('genshin', storage)).toBeUndefined();
    expect(isLayoutId('cards')).toBe(true);
    expect(isLayoutId('mosaico')).toBe(false);
  });
});
