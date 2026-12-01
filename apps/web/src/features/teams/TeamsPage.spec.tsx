import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TeamRepository } from '@zenith/data-access';
import type { GameTemplate } from '@zenith/shared-types';

import { setGameRepository, setInventoryRepository, setTeamRepository } from '../game/repositories';
import { fakeGameRepository, fakeInventoryRepository } from '../game/testing';
import { workspaceElement } from '../optimizer/workspace/testing';

/**
 * Equipos en el workspace
 * =======================
 * `TeamsPage` se monto sin test de render y quedaba al 5 %. Se monta por la ruta
 * real (`/equipos`) y no con un contexto falso: la pagina lee
 * `useOptimizerWorkspace()`, y montarla fuera probaria otra cosa.
 *
 * El repositorio de equipos necesita su doble: sin el, jsdom no tiene
 * IndexedDB y la pagina pinta un error de lectura en vez de la lista.
 */

const plantilla = (conAliados = true): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [],
    slots: [],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [
      { id: 'hero', name: 'Hero', base: {} },
      { id: 'a', name: 'Ally A', base: {} },
      { id: 'b', name: 'Ally B', base: {} },
      { id: 'c', name: 'Ally C', base: {} },
    ],
    constrainableStats: [],
    ...(conAliados
      ? {
          allies: [
            { profileId: 'a', buffs: [] },
            { profileId: 'b', buffs: [] },
            { profileId: 'c', buffs: [] },
          ],
          team: { maxSize: 2, stacking: 'max' },
        }
      : {}),
  }) as unknown as GameTemplate;

const equipos = (over: Partial<TeamRepository> = {}): TeamRepository => ({
  list: vi.fn(async () => []),
  get: vi.fn(async () => undefined),
  create: vi.fn(async (team) => ({ id: 't1', createdAt: 1, updatedAt: 1, ...(team as object) }) as never),
  update: vi.fn(async (id) => ({ id }) as never),
  remove: vi.fn(async () => undefined),
  removeByGame: vi.fn(async () => undefined),
  ...over,
});

const fila = (extra: Record<string, unknown> = {}) => ({
  id: 't1',
  gameId: 'g',
  profileId: 'hero',
  name: 'Equipo',
  allyIds: [] as string[],
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

const montar = (conAliados = true, repo = equipos()) => {
  setGameRepository(fakeGameRepository([{ id: 'g', template: plantilla(conAliados) }]).repo);
  setInventoryRepository(fakeInventoryRepository());
  setTeamRepository(repo);
  return render(workspaceElement('/optimizer/g/equipos'));
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TeamsPage en el workspace', () => {
  it('pinta la cabecera de equipos', async () => {
    montar();
    expect(await screen.findByText(/Saved teams/i)).toBeTruthy();
  });

  it('sin equipos guardados invita a crear uno', async () => {
    montar();
    expect(await screen.findByText(/No saved teams yet/i)).toBeTruthy();
  });

  it('ofrece crear un equipo', async () => {
    montar();
    expect(await screen.findByRole('button', { name: /New team/i })).toBeTruthy();
  });

  it('lista los equipos guardados con sus aliados', async () => {
    montar(true, equipos({ list: vi.fn(async () => [fila({ allyIds: ['a'] }) as never]) }));

    expect(await screen.findByRole('button', { name: 'Equipo' })).toBeTruthy();
    // Un aliado marcado y el resto disponibles.
    expect(await screen.findByLabelText('Ally A, in Equipo')).toBeTruthy();
  });

  it('sin aliados declarados la seccion no se ofrece en el rail', async () => {
    montar(false);
    await waitFor(() => {
      expect(screen.queryByText(/Saved teams/i)).toBeNull();
    });
  });

  it('un error de lectura se muestra en pantalla', async () => {
    montar(
      true,
      equipos({
        list: vi.fn(async () => {
          throw new Error('IndexedDB rota');
        }),
      }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('la seccion solo se monta al visitarla', async () => {
    montar();
    // El workspace monta secciones al primer uso; en `/equipos` esta es la unica.
    await waitFor(() =>
      expect(document.querySelector('[data-section="teams"]')).not.toBeNull(),
    );
    expect(document.querySelector('[data-section="inventory"]')).toBeNull();
  });
});
