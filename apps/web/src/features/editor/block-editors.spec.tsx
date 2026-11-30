import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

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

/** El informe del motor no es lo que se prueba aqui: ya tiene sus propias pruebas. */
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

/** `editable` exige que el id de la URL coincida con el de la plantilla. */
const vacia = buildSkeleton({ name: 'Mi juego' }, 'x');

const conStats = (extra: Partial<GameTemplate> = {}): GameTemplate => ({
  ...vacia,
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'percent' },
  ],
  ...extra,
});

const mockGame = (template: GameTemplate) => {
  vi.mocked(useGame).mockReturnValue({
    state: { status: 'ready', template, sampleItems: [], published: false },
    retry: vi.fn(),
  });
};

let juegos = fakeGameRepository();

const fakeRepos = () => {
  juegos = fakeGameRepository();
  setGameRepository(juegos.repo);
  setInventoryRepository(fakeInventoryRepository());
};

const guardados = () => juegos.saved.map((entry) => entry.template);
const abrir = () => renderWorkspace('/optimizer/x/configuracion');
const escribir = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  fakeRepos();
  mockGame(conStats());
});

afterEach(() => {
  setGameRepository(real);
});

describe('SlotsEditor', () => {
  it('crea una ranura con un id derivado del nombre', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add slot' }));
    escribir('Name', 'Weapon Slot');
    fireEvent.click(screen.getByRole('button', { name: 'Create slot' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].slots.at(-1)).toMatchObject({ id: 'weaponSlot', name: 'Weapon Slot' });
  });

  it('guarda `optional` solo cuando se marca', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add slot' }));
    escribir('Name', 'Helmet');
    fireEvent.click(screen.getByLabelText(/Optional/));
    fireEvent.click(screen.getByRole('button', { name: 'Create slot' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].slots.at(-1)).toMatchObject({ optional: true });
  });

  it('exige el nombre', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add slot' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create slot' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Give it a name');
    expect(guardados()).toHaveLength(0);
  });
});

describe('ObjectivesEditor', () => {
  it('crea un objetivo y valida la formula contra las variables conocidas', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add objective' }));
    escribir('Name', 'Damage');
    escribir('Formula', 'atk * crit');
    fireEvent.click(screen.getByRole('button', { name: 'Create objective' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].objectives.at(-1)).toMatchObject({
      id: 'damage',
      formula: 'atk * crit',
    });
  });

  it('rechaza una formula con una variable que la plantilla no tiene', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add objective' }));
    escribir('Name', 'Damage');
    escribir('Formula', 'atk * magia');
    fireEvent.click(screen.getByRole('button', { name: 'Create objective' }));

    expect((await screen.findByRole('alert')).textContent).toContain('magia');
    expect(guardados()).toHaveLength(0);
  });

  it('rechaza una formula que el analizador no puede leer', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add objective' }));
    escribir('Name', 'Damage');
    escribir('Formula', 'atk *');
    fireEvent.click(screen.getByRole('button', { name: 'Create objective' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(guardados()).toHaveLength(0);
  });

  it('avisa de que borrar el ultimo objetivo deja el optimizador sin poder buscar', async () => {
    mockGame(
      conStats({
        objectives: [
          { id: 'dps', name: 'Dps', description: '', kind: 'linear', formula: 'atk' },
        ],
      }),
    );
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Dps' }));

    expect(await screen.findByText(/nothing to maximize/i)).toBeTruthy();
  });
});

describe('ProfilesEditor', () => {
  it('crea un personaje con todas las estadisticas en cero', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add character' }));
    escribir('Name', 'Hero');
    fireEvent.click(screen.getByRole('button', { name: 'Create character' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    const profile = guardados()[0].baseProfiles.at(-1);
    expect(profile).toMatchObject({ id: 'hero', name: 'Hero' });
    /**
     * Nace sin claves de atributo: el formulario deja los campos vacios y
     * `profileFrom` solo escribe los que tienen valor. El motor trata la
     * ausencia como 0, asi que el resultado es el mismo y el autor no ve
     * "0" escrito en campos que no toco.
     */
    expect(profile?.base).toEqual({});
  });

  it('avisa de que borrar el ultimo personaje deja el optimizador sin base', async () => {
    mockGame(
      conStats({
        baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 10 } }],
      }),
    );
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Hero' }));

    // Texto de `profiles.deleteBreaks`: el aviso de que quedaria sin personaje.
    expect(await screen.findByText(/the optimizer will not be able to run/i)).toBeTruthy();
  });
});

describe('SetsEditor', () => {
  it('crea un conjunto con su primer escalon y un efecto', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add set' }));
    escribir('Name', 'Crimson Witch');
    // El primer efecto ya apunta a la primera estadistica libre.
    fireEvent.click(screen.getByRole('button', { name: 'Add effect' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create set' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    const set = guardados()[0].sets.at(-1);
    expect(set?.id).toBe('crimsonWitch');
    expect(set?.tiers).toHaveLength(1);
    expect(set?.tiers[0].pieces).toBe(2);
    // Se añadieron dos efectos: el que crea el formulario es cero, este no.
    expect(Object.keys(set?.tiers[0].effects ?? {}).length).toBeGreaterThan(0);
  });

  it('descarta efectos con valor cero al guardar', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add set' }));
    escribir('Name', 'Set vacio');
    fireEvent.click(screen.getByRole('button', { name: 'Create set' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    // Un escalon sin efectos es valido, pero no debe guardar ni una clave con 0.
    expect(guardados()[0].sets.at(-1)?.tiers[0].effects).toEqual({});
  });
});

describe('DerivedEditor', () => {
  it('crea un valor intermedio', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add intermediate value' }));
    escribir('Name', 'Total attack');
    escribir('Formula', 'base_atk + atk');
    fireEvent.click(screen.getByRole('button', { name: 'Create intermediate value' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].derived.at(-1)).toMatchObject({
      id: 'totalAttack',
      formula: 'base_atk + atk',
    });
  });

  it('rechaza una formula que se usa a si misma', async () => {
    mockGame(
      conStats({
        derived: [{ id: 'total', name: 'Total', formula: 'atk' }],
      }),
    );
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Total' }));
    escribir('Formula', 'total + atk');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect((await screen.findByRole('alert')).textContent).toContain('depends on itself');
    expect(guardados()).toHaveLength(0);
  });

  it('detecta el ciclo a traves de otro valor, no solo el directo', async () => {
    mockGame(
      conStats({
        derived: [
          { id: 'a', name: 'A', formula: 'b + atk' },
          { id: 'b', name: 'B', formula: 'atk' },
        ],
      }),
    );
    abrir();
    // B pasa a depender de A, que ya depende de B: ciclo de dos.
    fireEvent.click(await screen.findByRole('button', { name: 'Edit B' }));
    escribir('Formula', 'a + atk');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect((await screen.findByRole('alert')).textContent).toContain('depends on itself');
    expect(guardados()).toHaveLength(0);
  });
});

describe('ConstrainableEditor', () => {
  it('ofrece solo las estadisticas que aun no estan en la lista', async () => {
    mockGame(conStats({ constrainableStats: ['atk'] }));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add constrainable stat' }));

    const select = screen.getByLabelText('Stat');
    const options = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(options).toContain('Crit');
    expect(options).not.toContain('Attack');
  });

  it('añade la estadistica elegida', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add constrainable stat' }));
    fireEvent.change(screen.getByLabelText('Stat'), { target: { value: 'atk' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].constrainableStats).toContain('atk');
  });

  it('sin estadisticas libres, el boton no se ofrece', async () => {
    mockGame(conStats({ constrainableStats: ['atk', 'crit'] }));
    abrir();
    const boton = await screen.findByRole('button', { name: 'Add constrainable stat' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/can already be constrained/i)).toBeTruthy();
  });
});
