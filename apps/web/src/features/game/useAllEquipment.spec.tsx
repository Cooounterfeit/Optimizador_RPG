import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EquipmentRepository } from '@zenith/data-access';
import type { GameTemplate } from '@zenith/shared-types';

import { setEquipmentRepository } from './repositories';
import { useAllEquipment } from './useAllEquipment';

/**
 * Quien lleva cada pieza
 * ======================
 * Lo que se fija aqui es que la lectura NO se pueda saltar. El mapa arranca
 * vacio, y un consumidor que buscara con el vacio propondria builds con piezas
 * que otro personaje lleva puestas: exactamente lo que esta libreria existe
 * para evitar. Por eso el hook dice `ready`, y hasta que lo dice no se busca.
 */

const plantilla = (): GameTemplate =>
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
    baseProfiles: [
      { id: 'a', name: 'A', base: {} },
      { id: 'b', name: 'B', base: {} },
    ],
  }) as unknown as GameTemplate;

const repo = (list: EquipmentRepository['list']): EquipmentRepository => ({
  get: vi.fn(async () => ({})),
  list,
  save: vi.fn(async () => undefined),
  removeProfile: vi.fn(async () => undefined),
  removeByGame: vi.fn(async () => undefined),
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useAllEquipment', () => {
  it('no esta listo hasta que termina de leer', async () => {
    // Una lectura que no resuelve todavia: el hook debe decir `ready: false`.
    setEquipmentRepository(repo(() => new Promise(() => undefined)));

    const { result } = renderHook(() => useAllEquipment('g', plantilla()));

    expect(result.current.ready).toBe(false);
    expect(result.current.builds).toEqual({});
  });

  it('cuando termina, `ready` es cierto y trae quien lleva cada pieza', async () => {
    setEquipmentRepository(repo(async () => ({ a: { hand: 'w1' }, b: { head: 'h1' } })));

    const { result } = renderHook(() => useAllEquipment('g', plantilla()));

    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.builds).toEqual({ a: { hand: 'w1' }, b: { head: 'h1' } });
  });

  it('un fallo de lectura no deja la app bloqueada para siempre', async () => {
    /**
     * Si `list` falla y `ready` se quedara en falso, "Run search" no volveria a
     * habilitarse nunca. Se sigue con lo que se sabe (nada) y no se registra
     * nada: es el caso normal de un repositorio sin `list`.
     */
    setEquipmentRepository(
      repo(async () => {
        throw new Error('IndexedDB no responde');
      }),
    );

    const { result } = renderHook(() => useAllEquipment('g', plantilla()));

    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.builds).toEqual({});
  });

  it('sin juego no hay nada que leer y esta listo', async () => {
    setEquipmentRepository(repo(async () => ({ a: { hand: 'w1' } })));

    const { result } = renderHook(() => useAllEquipment(undefined, plantilla()));

    expect(result.current.ready).toBe(true);
    expect(result.current.builds).toEqual({});
  });

  it('un `list` que lanza de forma sincrona tampoco bloquea la app', async () => {
    /**
     * El `.catch()` no ve una excepcion sincrona. Si `list()` lanzara antes de
     * devolver la promesa, `ready` se quedaria en `false` para siempre y "Run
     * search" no volveria a habilitarse. Por eso la llamada va en `try`.
     */
    setEquipmentRepository(
      repo(() => {
        throw new Error('adaptador roto');
      }),
    );

    const { result } = renderHook(() => useAllEquipment('g', plantilla()));

    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.builds).toEqual({});
  });

  it('un repositorio sin `list` no rompe la pantalla', async () => {
    // Consumidores viejos o dobles de prueba: sin `list` no se puede leer.
    setEquipmentRepository({ ...repo(async () => ({})), list: undefined as never });

    const { result } = renderHook(() => useAllEquipment('g', plantilla()));

    expect(result.current.ready).toBe(true);
    expect(result.current.builds).toEqual({});
  });
});
