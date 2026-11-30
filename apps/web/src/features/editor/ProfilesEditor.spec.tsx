import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate, SelfTest } from '@zenith/shared-types';

import {
  getGameRepository,
  setGameRepository,
  setInventoryRepository,
} from '../game/repositories';
import { fakeGameRepository, fakeInventoryRepository } from '../game/testing';
import { useGame } from '../game/useGame';
import { renderWorkspace } from '../optimizer/workspace/testing';

import { buildSkeleton } from './skeleton';

vi.mock('../game/useGame', () => ({ useGame: vi.fn() }));

/** Igual que en `StatsEditor.spec`: el informe del motor no es lo que se prueba. */
vi.mock('@zenith/core-engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@zenith/core-engine')>()),
  validateTemplate: vi.fn(() => ({
    ok: true,
    issues: [],
    selfTests: [],
    summary: { stats: 0, slots: 0, sets: 0, objectives: 0, monotonicOk: 0, profiles: 0 },
  })),
}));

const real = getGameRepository();

const base: GameTemplate = {
  ...buildSkeleton({ name: 'Mi juego' }, 'x'),
  stats: [
    { id: 'atk', name: 'Ataque', unit: 'flat' },
    { id: 'crit_', name: 'Critico', unit: 'percent' },
  ],
};

const mockGame = (template: GameTemplate) => {
  vi.mocked(useGame).mockReturnValue({
    state: { status: 'ready', template, sampleItems: [], published: false },
    retry: vi.fn(),
  });
};

let juegos = fakeGameRepository();
const guardados = () => juegos.saved.map((entry) => entry.template);
const ultimo = () => guardados()[guardados().length - 1];

const abrir = () => renderWorkspace('/optimizer/x/configuracion');
const region = () => screen.getByRole('region', { name: 'Characters' });
const escribir = (etiqueta: string, valor: string) =>
  fireEvent.change(within(region()).getByLabelText(etiqueta), { target: { value: valor } });

const nuevo = async (nombre: string) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Add character' }));
  escribir('Name', nombre);
};
const crear = () => fireEvent.click(screen.getByRole('button', { name: 'Create character' }));

const test = (name: string, profileId: string): SelfTest => ({
  name,
  profileId,
  objectiveId: 'o1',
  items: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  juegos = fakeGameRepository();
  setGameRepository(juegos.repo);
  setInventoryRepository(fakeInventoryRepository());
  mockGame(base);
});

afterEach(() => {
  setGameRepository(real);
});

describe('ProfilesEditor', () => {
  it('crea el personaje con un valor base por atributo', async () => {
    abrir();
    await nuevo('Guerrero');
    escribir('Ataque', '12.5');
    escribir('Critico (%)', '-3');
    crear();

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(ultimo().baseProfiles).toEqual([
      { id: 'guerrero', name: 'Guerrero', base: { atk: 12.5, crit_: -3 } },
    ]);
    expect(await screen.findByText('Character created.')).toBeTruthy();
  });

  it('un campo vacio no se guarda: el motor lo cuenta como 0', async () => {
    abrir();
    await nuevo('Mago');
    escribir('Ataque', '');
    crear();

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(ultimo().baseProfiles[0].base).toEqual({});
  });

  it('rechaza un valor que no es un numero', async () => {
    abrir();
    await nuevo('Mago');
    escribir('Ataque', '12a');
    crear();

    expect((await screen.findByRole('alert')).textContent).toContain('Ataque is not a number');
    expect(guardados()).toHaveLength(0);
  });

  it('exige el nombre y no repite uno existente', async () => {
    mockGame({ ...base, baseProfiles: [{ id: 'guerrero', name: 'Guerrero', base: {} }] });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add character' }));
    crear();
    expect((await screen.findByRole('alert')).textContent).toContain('Give the character a name');

    escribir('Name', ' guerrero ');
    crear();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('already a character'),
    );
    expect(guardados()).toHaveLength(0);
  });

  it('editar conserva lo que el formulario no muestra', async () => {
    mockGame({
      ...base,
      baseProfiles: [
        { id: 'p1', name: 'Base', base: { atk: 10, lvl: 90 }, levelable: ['atk'], assetKey: 'k' },
      ],
    });
    abrir();
    await screen.findByRole('region', { name: 'Characters' });
    fireEvent.click(within(region()).getByRole('button', { name: 'Edit Base' }));
    escribir('Name', 'Heroe');
    escribir('Ataque', '15');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(ultimo().baseProfiles[0]).toEqual({
      id: 'p1',
      name: 'Heroe',
      base: { lvl: 90, atk: 15 },
      levelable: ['atk'],
      assetKey: 'k',
    });
  });

  it('borra directo si no arrastra nada', async () => {
    mockGame({
      ...base,
      baseProfiles: [
        { id: 'a', name: 'Uno', base: {} },
        { id: 'b', name: 'Dos', base: {} },
      ],
    });
    abrir();
    await screen.findByRole('region', { name: 'Characters' });
    fireEvent.click(within(region()).getByRole('button', { name: 'Delete Uno' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(ultimo().baseProfiles.map((p) => p.id)).toEqual(['b']);
  });

  it('pide confirmar y se lleva sus pruebas', async () => {
    mockGame({
      ...base,
      baseProfiles: [
        { id: 'a', name: 'Uno', base: {} },
        { id: 'b', name: 'Dos', base: {} },
      ],
      selfTests: [test('Prueba A', 'a'), test('Prueba B', 'b')],
    });
    abrir();
    await screen.findByRole('region', { name: 'Characters' });
    fireEvent.click(within(region()).getByRole('button', { name: 'Delete Uno' }));

    expect(await screen.findByText('Prueba A')).toBeTruthy();
    expect(guardados()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Delete it' }));
    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(ultimo().baseProfiles.map((p) => p.id)).toEqual(['b']);
    expect(ultimo().selfTests?.map((t) => t.name)).toEqual(['Prueba B']);
  });

  it('muestra un solo aviso: el de crear no se queda junto al de borrar', async () => {
    mockGame({
      ...base,
      baseProfiles: [
        { id: 'a', name: 'Uno', base: {} },
        { id: 'b', name: 'Dos', base: {} },
      ],
    });
    abrir();
    await nuevo('Tres');
    crear();
    expect(await screen.findByText('Character created.')).toBeTruthy();

    fireEvent.click(within(region()).getByRole('button', { name: 'Delete Uno' }));
    expect(await screen.findByText('Character deleted.')).toBeTruthy();
    expect(screen.queryByText('Character created.')).toBeNull();
    expect(within(region()).getAllByRole('status')).toHaveLength(1);

    // Y empezar otra accion limpia el aviso anterior.
    fireEvent.click(within(region()).getByRole('button', { name: 'Edit Dos' }));
    expect(screen.queryByText('Character deleted.')).toBeNull();
  });

  it('no ofrece editar un optimizador del catalogo', async () => {
    mockGame({ ...base, gameId: 'otro' });
    abrir();
    await screen.findByRole('region', { name: 'Characters' });
    expect(within(region()).getByText(/cannot be edited here yet/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add character' })).toBeNull();
  });

  it('avisa antes de borrar el ultimo personaje', async () => {
    mockGame({ ...base, baseProfiles: [{ id: 'a', name: 'Uno', base: {} }] });
    abrir();
    await screen.findByRole('region', { name: 'Characters' });
    fireEvent.click(within(region()).getByRole('button', { name: 'Delete Uno' }));

    expect((await screen.findByRole('alert')).textContent).toContain('only character');
    expect(guardados()).toHaveLength(0);
  });
});
