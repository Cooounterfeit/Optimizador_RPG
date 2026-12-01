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
const vacia = buildSkeleton({ name: 'Mi juego' }, 'x');

const conContexto = (extra: Partial<GameTemplate> = {}): GameTemplate => ({
  ...vacia,
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  objectives: [
    { id: 'dmg', name: 'Damage', description: '', kind: 'linear', formula: 'atk' },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 10 } }],
  context: {
    values: { enemyDef: { label: 'Enemy defence', default: 0, min: 0, max: 200 } },
    conditionals: {},
  },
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
  mockGame(conContexto());
});

afterEach(() => {
  setGameRepository(real);
});

describe('ContextEditor', () => {
  it('crea un valor de contexto con su id derivado del nombre', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add context value' }));
    escribir('Name', 'Crit mode');
    escribir('Default', '2');
    escribir('Maximum', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].context?.values?.critMode).toMatchObject({
      label: 'Crit mode',
      default: 2,
      max: 2,
    });
    // El valor anterior sigue ahi: crear no reemplaza.
    expect(guardados()[0].context?.values?.enemyDef).toBeTruthy();
  });

  it('crea un interruptor como condicional, no como valor', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add context value' }));
    fireEvent.click(screen.getByLabelText('A switch'));
    escribir('Name', 'Shield up');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].context?.conditionals?.shieldUp).toEqual({
      label: 'Shield up',
      default: 0,
    });
    expect(guardados()[0].context?.values?.shieldUp).toBeUndefined();
  });

  it('rechaza un id que no sirve como variable', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add context value' }));
    escribir('Name', 'Algo');
    escribir('Technical id', '2 malo');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/start with a letter/i);
    expect(guardados()).toHaveLength(0);
  });

  it('no deja repetir un id', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add context value' }));
    escribir('Name', 'Otro');
    escribir('Technical id', 'enemyDef');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/already a context value/i);
    expect(guardados()).toHaveLength(0);
  });

  it('avisa de las formulas que usan el valor al borrarlo', async () => {
    mockGame(
      conContexto({
        derived: [
          { id: 'factor', name: 'Factor', formula: '100 / (100 + ctx_enemyDef)' },
        ],
      }),
    );
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Enemy defence' }));

    expect(await screen.findByText(/Factor/)).toBeTruthy();
  });
});

describe('EnemiesEditor', () => {
  it('crea un enemigo con un campo por clave de contexto', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add enemy' }));
    escribir('Name', 'Warden');
    escribir('Enemy defence', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].enemies?.presets?.at(-1)).toMatchObject({
      id: 'warden',
      name: 'Warden',
      stats: { enemyDef: 30 },
    });
  });

  it('sin contexto declarado no deja inventar valores, y lo dice', async () => {
    mockGame({ ...conContexto(), context: undefined });
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Add enemy' }));

    expect(screen.getByText(/an enemy fills them in/i)).toBeTruthy();
  });

  it('edita los valores de un enemigo existente', async () => {
    mockGame(
      conContexto({
        enemies: { presets: [{ id: 'warden', name: 'Warden', stats: { enemyDef: 30 } }] },
      }),
    );
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Warden' }));
    escribir('Enemy defence', '90');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(guardados()).toHaveLength(1));
    expect(guardados()[0].enemies?.presets?.[0].stats).toEqual({ enemyDef: 90 });
  });

  it('borrar un enemigo no avisa de formulas: solo deja de ofrecerse', async () => {
    mockGame(
      conContexto({
        enemies: { presets: [{ id: 'warden', name: 'Warden', stats: { enemyDef: 30 } }] },
      }),
    );
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Warden' }));

    expect(await screen.findByText(/players just stop seeing it/i)).toBeTruthy();
  });
});
