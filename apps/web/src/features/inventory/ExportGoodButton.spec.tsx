import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { render } from '@testing-library/react';

import { ExportGoodButton } from './ExportGoodButton';

/**
 * El boton se prueba por su contrato: deshabilitado sin piezas, y que exportar
 * produzca un archivo con la forma que otro lector espera. La descarga en si es
 * del navegador y no se comprueba aqui.
 *
 * Los PERSONAJES importan: importar GOOD trae talentos y constelacion, y un
 * export que los omitiera devolveria un archivo mas pobre que el que entro.
 */
const descargas = vi.hoisted(() => ({ calls: [] as { name: string; data: unknown }[] }));
const perfiles = vi.hoisted(() => ({ data: {} as Record<string, Record<string, number>> }));

vi.mock('@zenith/data-access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@zenith/data-access')>()),
  downloadJson: (name: string, data: unknown) => {
    descargas.calls.push({ name, data });
  },
}));

vi.mock('../game/repositories', () => ({
  getProfileBaseRepository: () => ({
    get: async (_gameId: string, profileId: string) => perfiles.data[profileId],
  }),
}));

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'mi-juego',
  name: 'Mi juego',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
  constrainableStats: [],
  extensions: {
    inventory: {
      kind: 'inventory',
      catalogUrl: 'https://x.test/c.json',
      rules: {
        format: 'good',
        weaponSlot: 'weapon',
        slots: { weapon: 'weapon' },
        stats: { atk: 'atk' },
        rarities: [5],
        artifactLevelRange: { min: 0, max: 20 },
        itemLevelRange: { min: 1, max: 90 },
        ascensionLevels: [],
        mainStats: {},
        labels: {},
      },
    },
  },
};

const pieza: Item = {
  id: 'a1',
  slot: 'weapon',
  setId: null,
  name: 'Sword · Lv. 20',
  level: 20,
  stats: { atk: 100 },
};

describe('ExportGoodButton', () => {
  afterEach(() => {
    descargas.calls = [];
    perfiles.data = {};
  });

  it('sin piezas esta deshabilitado', () => {
    render(<ExportGoodButton template={plantilla} items={[]} />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('exporta un GOOD con el nombre del juego', async () => {
    render(<ExportGoodButton template={plantilla} items={[pieza]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export as GOOD' }));

    await waitFor(() => expect(descargas.calls).toHaveLength(1));
    expect(descargas.calls[0].name).toBe('mi-juego-good.json');
    const file = descargas.calls[0].data as { format: string; weapons: unknown[] };
    expect(file.format).toBe('GOOD');
    expect(file.weapons).toHaveLength(1);
  });

  it('incluye los talentos y la constelacion guardados', async () => {
    perfiles.data = { hero: { talent_auto: 9, talent_skill: 10, talent_burst: 8, constellation: 2 } };
    render(<ExportGoodButton template={plantilla} items={[pieza]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export as GOOD' }));

    await waitFor(() => expect(descargas.calls).toHaveLength(1));
    const file = descargas.calls[0].data as {
      characters: { key: string; constellation?: number; talent?: Record<string, number> }[];
    };
    expect(file.characters).toHaveLength(1);
    expect(file.characters[0]).toMatchObject({
      key: 'hero',
      constellation: 2,
      talent: { auto: 9, skill: 10, burst: 8 },
    });
  });

  it('un perfil sin talentos ni constelacion no sale como personaje vacio', async () => {
    // Sin nada que contar, meterlo seria ruido: GOOD admite `characters` con
    // solo `key`, pero un archivo lleno de entradas vacias no le sirve a nadie.
    perfiles.data = { hero: {} };
    render(<ExportGoodButton template={plantilla} items={[pieza]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export as GOOD' }));

    await waitFor(() => expect(descargas.calls).toHaveLength(1));
    const file = descargas.calls[0].data as { characters: unknown[] };
    expect(file.characters).toHaveLength(0);
  });

  it('dice cuantas piezas salieron', async () => {
    render(<ExportGoodButton template={plantilla} items={[pieza]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export as GOOD' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('1 weapons'));
  });
});
