import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { InventoryRepository } from '@zenith/data-access';
import type { Item } from '@zenith/shared-types';

import { setInventoryRepository } from '../game/repositories';

import { inventoryCopy } from './copy';
import { useInventory } from './useInventory';

/**
 * El inventario del juego activo
 * ==============================
 * Lo que se fija aqui es el "quien lee a quien":
 *
 *  - una lectura vieja no pisa a una nueva (se pide dos veces y la primera
 *    termina despues: el numero de peticion decide);
 *  - `loadedFor` distingue "todavia no leido" de "leido y vacio", que es lo que
 *    evita pintar "sin objetos" en el instante antes de cargar;
 *  - el candado se aplica pieza por pieza, leyendo el objeto actual.
 */

const pieza = (id: string, extra: Partial<Item> = {}): Item =>
  ({ id, slot: 'hand', name: id, stats: {}, ...extra }) as Item;

const repo = (over: Partial<InventoryRepository> = {}): InventoryRepository => ({
  getAll: vi.fn(async () => []),
  getById: vi.fn(async () => undefined),
  addItem: vi.fn(async () => undefined),
  addMany: vi.fn(async () => undefined),
  updateItem: vi.fn(async () => undefined),
  removeItem: vi.fn(async () => undefined),
  removeMany: vi.fn(async () => undefined),
  searchItems: vi.fn(async () => []),
  removeByGame: vi.fn(async () => undefined),
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useInventory', () => {
  it('sin juego la lista queda vacia y sin dueno', async () => {
    const r = repo();
    setInventoryRepository(r);

    const { result } = renderHook(() => useInventory(undefined));

    await waitFor(() => expect(result.current.items).toEqual([]));
    expect(result.current.loadedFor).toBeNull();
    expect(r.getAll).not.toHaveBeenCalled();
  });

  it('lee el inventario y marca para que juego', async () => {
    setInventoryRepository(repo({ getAll: vi.fn(async () => [pieza('a')]) }));

    const { result } = renderHook(() => useInventory('g'));

    await waitFor(() => expect(result.current.loadedFor).toBe('g'));
    expect(result.current.items).toHaveLength(1);
  });

  it('distingue "no leido" de "leido y vacio"', async () => {
    // Antes de resolver, `loadedFor` es null aunque `items` ya sea []; es lo que
    // permite no pintar "sin objetos" mientras carga.
    setInventoryRepository(repo({ getAll: () => new Promise(() => undefined) }));

    const { result } = renderHook(() => useInventory('g'));

    expect(result.current.items).toBeNull();
    expect(result.current.loadedFor).toBeNull();
  });

  it('una lectura vieja no pisa a la nueva', async () => {
    /**
     * Se piden dos lecturas y la primera contesta al final. Sin el numero de
     * peticion, ganaria la vieja y el usuario veria datos de hace dos cambios.
     */
    let resolverPrimera: ((v: Item[]) => void) | undefined;
    let llamadas = 0;
    setInventoryRepository(
      repo({
        getAll: vi.fn(() => {
          llamadas++;
          if (llamadas === 1) {
            return new Promise<Item[]>((r) => {
              resolverPrimera = r;
            });
          }
          return Promise.resolve([pieza('nueva')]);
        }),
      }),
    );

    const { result } = renderHook(() => useInventory('g'));

    await act(async () => {
      await result.current.reload();
    });
    await waitFor(() => expect(result.current.items?.[0]?.id).toBe('nueva'));

    // Ahora llega la vieja, tarde.
    await act(async () => {
      resolverPrimera?.([pieza('vieja')]);
      await Promise.resolve();
    });

    expect(result.current.items?.[0]?.id).toBe('nueva');
  });

  it('un fallo de lectura se dice y no deja la lista mintiendo', async () => {
    setInventoryRepository(
      repo({
        getAll: vi.fn(async () => {
          throw new Error('IndexedDB cerrada');
        }),
      }),
    );

    const { result } = renderHook(() => useInventory('g'));

    await waitFor(() => expect(result.current.error).toBe('IndexedDB cerrada'));
  });

  it('un fallo sin mensaje usa el texto generico', async () => {
    setInventoryRepository(
      repo({
        getAll: vi.fn(async () => {
          throw 'texto suelto';
        }),
      }),
    );

    const { result } = renderHook(() => useInventory('g'));

    await waitFor(() => expect(result.current.error).toBe(inventoryCopy.errors.unknown));
  });

  it('agregar escribe con el juego activo y recarga', async () => {
    const addItem = vi.fn(async () => undefined);
    const getAll = vi.fn(async () => [pieza('nueva')]);
    setInventoryRepository(repo({ addItem, getAll }));

    const { result } = renderHook(() => useInventory('g'));
    await waitFor(() => expect(result.current.loadedFor).toBe('g'));
    const antes = getAll.mock.calls.length;

    await act(async () => {
      await result.current.add(pieza('nueva'));
    });

    expect(addItem).toHaveBeenCalledWith(pieza('nueva'), 'g');
    expect(getAll.mock.calls.length).toBe(antes + 1);
  });

  it('sin juego, agregar no escribe nada', async () => {
    const addItem = vi.fn(async () => undefined);
    setInventoryRepository(repo({ addItem }));

    const { result } = renderHook(() => useInventory(undefined));
    await act(async () => {
      await result.current.add(pieza('x'));
    });

    expect(addItem).not.toHaveBeenCalled();
  });

  it('actualizar y borrar pasan por el repositorio y recargan', async () => {
    const updateItem = vi.fn(async () => undefined);
    const removeItem = vi.fn(async () => undefined);
    setInventoryRepository(repo({ updateItem, removeItem }));

    const { result } = renderHook(() => useInventory('g'));
    await waitFor(() => expect(result.current.loadedFor).toBe('g'));

    await act(async () => {
      await result.current.update(pieza('a'));
      await result.current.remove('a');
    });

    expect(updateItem).toHaveBeenCalledWith(pieza('a'), 'g');
    expect(removeItem).toHaveBeenCalledWith('a');
  });

  it('borrar varios con lista vacia no toca el repositorio', async () => {
    const removeMany = vi.fn(async () => undefined);
    setInventoryRepository(repo({ removeMany }));

    const { result } = renderHook(() => useInventory('g'));
    await waitFor(() => expect(result.current.loadedFor).toBe('g'));

    await act(async () => {
      await result.current.removeMany([]);
    });

    expect(removeMany).not.toHaveBeenCalled();
  });

  it('el candado se escribe pieza por pieza, leyendo el objeto actual', async () => {
    /**
     * No se guarda el candado a ciegas: cada pieza se relee del inventario
     * cargado y se escribe entera, para no perder sus stats al pasar por Dexie.
     */
    const updateItem = vi.fn(async () => undefined);
    const existentes = [pieza('a', { name: 'Uno' }), pieza('b', { name: 'Dos' })];
    setInventoryRepository(repo({ getAll: vi.fn(async () => existentes), updateItem }));

    const { result } = renderHook(() => useInventory('g'));
    await waitFor(() => expect(result.current.loadedFor).toBe('g'));

    await act(async () => {
      await result.current.setLocked(['a', 'b', 'no-existe'], true);
    });

    expect(updateItem).toHaveBeenCalledTimes(2);
    expect(updateItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a', name: 'Uno', lock: true }),
      'g',
    );
    expect(updateItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b', name: 'Dos', lock: true }),
      'g',
    );
  });

  it('desbloquear escribe `lock: false`', async () => {
    const updateItem = vi.fn(async () => undefined);
    setInventoryRepository(
      repo({ getAll: vi.fn(async () => [pieza('a', { lock: true })]), updateItem }),
    );

    const { result } = renderHook(() => useInventory('g'));
    await waitFor(() => expect(result.current.loadedFor).toBe('g'));

    await act(async () => {
      await result.current.setLocked(['a'], false);
    });

    expect(updateItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a', lock: false }),
      'g',
    );
  });

  it('sin juego o sin ids, el candado no hace nada', async () => {
    const updateItem = vi.fn(async () => undefined);
    setInventoryRepository(repo({ updateItem }));

    const { result } = renderHook(() => useInventory(undefined));
    await act(async () => {
      await result.current.setLocked(['a'], true);
    });

    expect(updateItem).not.toHaveBeenCalled();
  });
});
