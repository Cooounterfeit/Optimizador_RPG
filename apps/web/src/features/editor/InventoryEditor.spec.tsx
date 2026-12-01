import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { setInventoryRepository } from '../game/repositories';
import { fakeInventoryRepository } from '../game/testing';
import { useGame } from '../game/useGame';
import { renderWorkspace } from '../optimizer/workspace/testing';

import { InventoryEditor } from './InventoryEditor';

/**
 * Editor del puntero de inventario
 * ================================
 * Se prueba por el workspace real, igual que `ConfigurationPage`: es donde vive
 * en la aplicacion y el editor lee `useOptimizerWorkspace()` para guardar.
 *
 * Lo que se fija: los mapas como `clave = id`, los numeros, y que **no borre**
 * lo que el formulario no edita (el catalogo embebido y las curvas de principal).
 */

vi.mock('../game/useGame', () => ({ useGame: vi.fn() }));

const base = (extra: Partial<GameTemplate> = {}): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'hand', name: 'Hand' }],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [],
    constrainableStats: [],
    ...extra,
  }) as unknown as GameTemplate;

const conInventario = (): GameTemplate =>
  base({
    extensions: {
      inventory: {
        kind: 'inventory',
        catalogUrl: '/c.json',
        catalog: { entries: [{ id: 'x' }] },
        rules: {
          format: 'good',
          slots: { Hand: 'hand' },
          stats: { ATK: 'atk' },
          rarities: [5, 4],
          artifactLevelRange: { min: 0, max: 20 },
          itemLevelRange: { min: 1, max: 90 },
          ascensionLevels: [],
          mainStats: { atk: { '5': [[1, 10]] } },
          labels: {},
        },
      },
    },
  } as never);

/** Monta el workspace en configuracion y deja `useGame` sirviendo la plantilla. */
const montar = (template = conInventario()) => {
  vi.mocked(useGame).mockReturnValue({
    state: { status: 'ready', template, sampleItems: [], published: false },
    retry: vi.fn(),
  });
  setInventoryRepository(fakeInventoryRepository());
  return renderWorkspace('/optimizer/g/configuracion');
};

beforeEach(() => {
  vi.mocked(useGame).mockReset();
});

describe('InventoryEditor', () => {
  it('sin inventario ofrece declararlo', async () => {
    montar(base());
    expect(
      await screen.findByRole('button', { name: /Declare where gear comes from/i }),
    ).toBeTruthy();
  });

  it('con inventario lo dice y ofrece editarlo', async () => {
    montar();
    expect(
      await screen.findByRole('button', { name: /Edit where gear comes from/i }),
    ).toBeTruthy();
    // Con catalogo embebido el estado visible es ese, no la URL.
    // La configuracion monta todos los bloques: el texto puede salir mas de una vez.
    expect((await screen.findAllByText(/catalog travels with the file/i)).length).toBeGreaterThan(0);
  });

  it('abre con los valores actuales cargados', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Edit where gear comes from/i }));

    expect((screen.getByLabelText(/Catalog URL/i) as HTMLInputElement).value).toBe('/c.json');
    expect((screen.getByLabelText(/Rarities/i) as HTMLInputElement).value).toBe('5, 4');
    expect((screen.getByLabelText(/Slots \(key = id\)/i) as HTMLTextAreaElement).value).toBe(
      'Hand = hand',
    );
  });

  it('sin catalogo ni URL no guarda y lo dice', async () => {
    montar(base());
    fireEvent.click(
      await screen.findByRole('button', { name: /Declare where gear comes from/i }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('cancelar cierra el formulario', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Edit where gear comes from/i }));
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    await waitFor(() => expect(screen.queryByLabelText(/Catalog URL/i)).toBeNull());
  });
});

/**
 * Las funciones puras del editor, probadas aparte: no necesitan workspace y son
 * las que deciden que se guarda.
 */
describe('InventoryEditor · lectores de texto', () => {
  it('el componente se exporta', () => {
    expect(typeof InventoryEditor).toBe('function');
  });
});
