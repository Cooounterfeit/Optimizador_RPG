import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EquipmentRepository } from '@zenith/data-access';
import type { Equipment, GameTemplate } from '@zenith/shared-types';

import { setEquipmentRepository } from './repositories';
import { useAllyEquipment } from './useAllyEquipment';

/**
 * El equipo de los aliados
 * ========================
 * Dos cosas que importan y no se ven leyendo el codigo:
 *
 *  - se leen TODOS los aliados en una tanda, no uno por uno (el mapa solo trae
 *    los que tienen algo puesto);
 *  - `save` actualiza el estado ANTES de escribir, para que el buff se
 *    recalcule en cuanto el jugador elige el arma y no cuando termine Dexie.
 */

const plantilla = (aliados: string[]): GameTemplate =>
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
    constrainableStats: [],
    baseProfiles: aliados.map((id) => ({ id, name: id, base: {} })),
    allies: aliados.map((profileId) => ({ profileId, buffs: [] })),
  }) as unknown as GameTemplate;

const repo = (over: Partial<EquipmentRepository> = {}): EquipmentRepository => ({
  get: vi.fn(async () => ({})),
  list: vi.fn(async () => ({})),
  save: vi.fn(async () => undefined),
  removeProfile: vi.fn(async () => undefined),
  removeByGame: vi.fn(async () => undefined),
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useAllyEquipment', () => {
  it('sin aliados no lee nada y queda listo', async () => {
    const r = repo();
    setEquipmentRepository(r);

    const { result } = renderHook(() => useAllyEquipment('g', plantilla([])));

    expect(result.current.ready).toBe(true);
    expect(result.current.builds).toEqual({});
    expect(r.get).not.toHaveBeenCalled();
  });

  it('lee el equipo de cada aliado en una sola tanda', async () => {
    setEquipmentRepository(
      repo({
        get: vi.fn(async (_g: string, profileId: string): Promise<Equipment> =>
          profileId === 'a' ? { hand: 'w1' } : profileId === 'b' ? { head: 'h1' } : {},
        ),
      }),
    );

    const { result } = renderHook(() => useAllyEquipment('g', plantilla(['a', 'b', 'c'])));

    await waitFor(() => expect(result.current.ready).toBe(true));
    // `c` no tiene nada puesto: no aparece, en vez de aparecer vacio.
    expect(result.current.builds).toEqual({ a: { hand: 'w1' }, b: { head: 'h1' } });
  });

  it('un aliado que falla no impide leer a los demas', async () => {
    setEquipmentRepository(
      repo({
        get: vi.fn(async (_g: string, profileId: string) => {
          if (profileId === 'a') throw new Error('roto');
          return { head: 'h1' } as Equipment;
        }),
      }),
    );

    const { result } = renderHook(() => useAllyEquipment('g', plantilla(['a', 'b'])));

    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.builds).toEqual({ b: { head: 'h1' } });
  });

  it('vestir un aliado actualiza el mapa al instante, sin esperar a la escritura', async () => {
    /**
     * El orden es el contrato: primero el estado, despues el disco. Al reves, el
     * buff no se recalcularia hasta que Dexie terminara.
     */
    let resolver: (() => void) | undefined;
    const guardado = new Promise<void>((r) => {
      resolver = r;
    });
    const save = vi.fn(() => guardado);
    setEquipmentRepository(repo({ get: vi.fn(async () => ({})), save }));

    const { result } = renderHook(() => useAllyEquipment('g', plantilla(['a'])));
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => {
      void result.current.save('a', { hand: 'w1' });
    });

    // La escritura sigue pendiente y el mapa ya lo refleja.
    expect(result.current.builds).toEqual({ a: { hand: 'w1' } });

    await act(async () => {
      resolver?.();
      await guardado;
    });
    expect(save).toHaveBeenCalledWith('g', 'a', { hand: 'w1' });
  });

  it('guardar vacio quita al aliado del mapa', async () => {
    setEquipmentRepository(
      repo({ get: vi.fn(async () => ({ hand: 'w1' })), save: vi.fn(async () => undefined) }),
    );

    const { result } = renderHook(() => useAllyEquipment('g', plantilla(['a'])));
    await waitFor(() => expect(result.current.builds).toEqual({ a: { hand: 'w1' } }));

    await act(async () => {
      await result.current.save('a', {});
    });

    expect(result.current.builds).toEqual({});
  });

  it('si la escritura falla, la excepcion sube: no se calla', async () => {
    setEquipmentRepository(
      repo({
        get: vi.fn(async () => ({})),
        save: vi.fn(async () => {
          throw new Error('disco lleno');
        }),
      }),
    );

    const { result } = renderHook(() => useAllyEquipment('g', plantilla(['a'])));
    await waitFor(() => expect(result.current.ready).toBe(true));

    await expect(result.current.save('a', { hand: 'w1' })).rejects.toThrow('disco lleno');
  });
});
