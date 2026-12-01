import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Team, TeamRepository } from '@zenith/data-access';

import { setTeamRepository } from './repositories';
import { useTeams } from './useTeams';

/**
 * Equipos de un personaje
 * =======================
 * Lo que se fija: se leen los del personaje activo, cada operacion vuelve a leer
 * del repositorio (en vez de parchear el estado a mano, que es como se
 * desincroniza) y un error no deja la pantalla en blanco.
 */

const equipo = (extra: Partial<Team> = {}): Team =>
  ({
    id: 't1',
    gameId: 'g',
    profileId: 'hero',
    name: 'Team 1',
    allyIds: [],
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  }) as Team;

const repo = (over: Partial<TeamRepository> = {}): TeamRepository => ({
  list: vi.fn(async () => []),
  get: vi.fn(async () => undefined),
  create: vi.fn(async (team) => equipo(team as Partial<Team>)),
  update: vi.fn(async (id, patch) => equipo({ id, ...patch })),
  remove: vi.fn(async () => undefined),
  removeByGame: vi.fn(async () => undefined),
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useTeams', () => {
  it('sin personaje no lee nada y queda listo', async () => {
    const r = repo();
    setTeamRepository(r);

    const { result } = renderHook(() => useTeams('g', undefined));

    expect(result.current.ready).toBe(true);
    expect(result.current.teams).toEqual([]);
    expect(r.list).not.toHaveBeenCalled();
  });

  it('lee los equipos del personaje', async () => {
    setTeamRepository(repo({ list: vi.fn(async () => [equipo()]) }));

    const { result } = renderHook(() => useTeams('g', 'hero'));

    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.teams).toHaveLength(1);
  });

  it('crear escribe con el juego y el personaje activos', async () => {
    const create = vi.fn(async () => equipo());
    setTeamRepository(repo({ create }));

    const { result } = renderHook(() => useTeams('g', 'hero'));
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.save({ name: 'Mío', allyIds: ['a'] });
    });

    expect(create).toHaveBeenCalledWith({
      name: 'Mío',
      allyIds: ['a'],
      gameId: 'g',
      profileId: 'hero',
    });
  });

  it('crear refresca la lista', async () => {
    const list = vi.fn(async () => [equipo()]);
    setTeamRepository(repo({ list }));

    const { result } = renderHook(() => useTeams('g', 'hero'));
    await waitFor(() => expect(result.current.ready).toBe(true));
    const antes = list.mock.calls.length;

    await act(async () => {
      await result.current.save({ name: 'Mío', allyIds: [] });
    });

    expect(list.mock.calls.length).toBe(antes + 1);
  });

  it('sin personaje, crear no escribe', async () => {
    const create = vi.fn(async () => equipo());
    setTeamRepository(repo({ create }));

    const { result } = renderHook(() => useTeams('g', undefined));
    await act(async () => {
      await result.current.save({ name: 'X', allyIds: [] });
    });

    expect(create).not.toHaveBeenCalled();
  });

  it('renombrar y cambiar aliados van por separado', async () => {
    const update = vi.fn(async (id, patch) => equipo({ id, ...patch }));
    setTeamRepository(repo({ update }));

    const { result } = renderHook(() => useTeams('g', 'hero'));
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.rename('t1', 'Nuevo');
      await result.current.setAllies('t1', ['a', 'b']);
    });

    expect(update).toHaveBeenNthCalledWith(1, 't1', { name: 'Nuevo' });
    expect(update).toHaveBeenNthCalledWith(2, 't1', { allyIds: ['a', 'b'] });
  });

  it('borrar escribe y refresca', async () => {
    const remove = vi.fn(async () => undefined);
    setTeamRepository(repo({ remove }));

    const { result } = renderHook(() => useTeams('g', 'hero'));
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.remove('t1');
    });

    expect(remove).toHaveBeenCalledWith('t1');
  });

  it('un error de lectura se dice y no deja la lista mintiendo', async () => {
    setTeamRepository(
      repo({
        list: vi.fn(async () => {
          throw new Error('IndexedDB cerrada');
        }),
      }),
    );

    const { result } = renderHook(() => useTeams('g', 'hero'));

    await waitFor(() => expect(result.current.error).toBe('IndexedDB cerrada'));
    expect(result.current.teams).toEqual([]);
    expect(result.current.ready).toBe(true);
  });

  it('un error al crear se dice y no rompe la pantalla', async () => {
    setTeamRepository(
      repo({
        create: vi.fn(async () => {
          throw new Error('sin espacio');
        }),
      }),
    );

    const { result } = renderHook(() => useTeams('g', 'hero'));
    await waitFor(() => expect(result.current.ready).toBe(true));

    let creado: unknown = 'sin-asignar';
    await act(async () => {
      creado = await result.current.save({ name: 'X', allyIds: [] });
    });

    expect(creado).toBeNull();
    expect(result.current.error).toBe('sin espacio');
  });

  it('propone un nombre que no repita los existentes', async () => {
    setTeamRepository(repo({ list: vi.fn(async () => [equipo({ name: 'Team 1' })]) }));

    const { result } = renderHook(() => useTeams('g', 'hero'));

    await waitFor(() => expect(result.current.suggestedName).toBe('Team 2'));
  });
});
