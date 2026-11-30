import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { setGameRepository } from '../game/repositories';
import {
  setOptimizerRepository,
  type OptimizerRepository,
} from '../optimizer/optimizer-repository';

import { useSaveOptimizer } from './useSaveOptimizer';

/**
 * Guardar en la cuenta
 * ====================
 * El orden de los dos guardados es el contrato de este hook: primero la nube,
 * despues el vinculo local. Al contrario, un fallo de red dejaria un `remoteId`
 * que no existe y el siguiente guardado intentaria actualizar una fila fantasma.
 * Eso es lo que se prueba aqui, junto con que sin sesion no se manda nada.
 *
 * La sesion se dobla con un estado mutable porque el hook la lee al pintar: un
 * `doMock` por caso no llegaria a tiempo, el modulo ya esta resuelto.
 */
let estadoSesion: 'ready' | 'anonymous' | 'unconfigured' | 'loading' = 'ready';

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ status: estadoSesion }),
}));

const plantilla = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g1',
    name: 'G',
    description: '',
    stats: [],
    slots: [],
    sets: [],
    derived: [],
    objectives: [],
    constrainableStats: [],
    baseProfiles: [],
  }) as unknown as GameTemplate;

const filaLocal = (extra: Record<string, unknown> = {}) => ({
  id: 'g1',
  template: plantilla(),
  remoteId: undefined as string | undefined,
  shared: false,
  forkedFrom: undefined as string | undefined,
  ...extra,
});

const juegos = (row = filaLocal()) => {
  const guardados: unknown[] = [];
  setGameRepository({
    get: vi.fn(async () => row),
    list: vi.fn(async () => [row]),
    save: vi.fn(async (next: unknown) => {
      guardados.push(next);
    }),
    remove: vi.fn(async () => undefined),
  } as never);
  return guardados;
};

const optimizadores = (over: Partial<OptimizerRepository> = {}) =>
  ({
    getOptimizer: vi.fn(async () => undefined),
    createOptimizer: vi.fn(async () => 'remote-nuevo'),
    updateOptimizer: vi.fn(async () => undefined),
    deleteOptimizer: vi.fn(async () => undefined),
    listMine: vi.fn(async () => []),
    setPublished: vi.fn(async () => undefined),
    ...over,
  }) as OptimizerRepository;

const montar = () =>
  renderHook(() => useSaveOptimizer(plantilla()), { wrapper: MemoryRouter });

afterEach(() => {
  estadoSesion = 'ready';
  vi.restoreAllMocks();
});

describe('useSaveOptimizer · disponibilidad', () => {
  it('sin cuentas configuradas no se puede guardar', () => {
    estadoSesion = 'unconfigured';
    setOptimizerRepository(optimizadores());
    juegos();

    expect(montar().result.current.availability).toBe('unavailable');
  });

  it('con sesion anonima pide iniciar sesion', () => {
    estadoSesion = 'anonymous';
    setOptimizerRepository(optimizadores());
    juegos();

    expect(montar().result.current.availability).toBe('needsSession');
  });

  it('con sesion lista se puede guardar', () => {
    setOptimizerRepository(optimizadores());
    juegos();

    expect(montar().result.current.availability).toBe('ready');
  });
});

describe('useSaveOptimizer · guardado', () => {
  it('la primera vez crea la fila y despues escribe el vinculo local', async () => {
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    const guardados = juegos();
    const { result } = montar();

    await act(async () => {
      await result.current.save(true);
    });

    expect(optimos.createOptimizer).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('saved');
    expect(result.current.link).toEqual({ remoteId: 'remote-nuevo', shared: true });
    // Y el local se entera, que es lo que evita duplicar en el siguiente clic.
    expect(guardados).toHaveLength(1);
    expect((guardados[0] as { remoteId: string }).remoteId).toBe('remote-nuevo');
  });

  it('si ya estaba guardado, actualiza en vez de crear otra fila', async () => {
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    juegos(filaLocal({ remoteId: 'remote-existente', shared: true }));
    const { result } = montar();

    await waitFor(() => expect(result.current.link?.remoteId).toBe('remote-existente'));
    await act(async () => {
      await result.current.save(false);
    });

    expect(optimos.createOptimizer).not.toHaveBeenCalled();
    expect(optimos.updateOptimizer).toHaveBeenCalledWith('remote-existente', expect.anything());
  });

  it('si la nube falla, se dice y NO se escribe el vinculo local', async () => {
    /**
     * El orden importa: escribir el vinculo antes de la confirmacion dejaria un
     * remoteId que no existe.
     */
    setOptimizerRepository(
      optimizadores({
        createOptimizer: vi.fn(async () => {
          throw new Error('sin red');
        }),
      }),
    );
    const guardados = juegos();
    const { result } = montar();

    await act(async () => {
      await result.current.save(true);
    });

    expect(result.current.phase).toBe('failed');
    expect(result.current.error).toBeTruthy();
    expect(result.current.detail).toBe('sin red');
    expect(guardados).toHaveLength(0);
  });

  it('sin sesion no manda nada aunque se llame a `save`', async () => {
    // La guarda vive en el hook, no solo en el boton.
    estadoSesion = 'anonymous';
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    juegos();
    const { result } = montar();

    await act(async () => {
      await result.current.save(true);
    });

    expect(optimos.createOptimizer).not.toHaveBeenCalled();
    expect(result.current.phase).toBe('idle');
  });

  it('un borrador que salio de otro optimizador recuerda de donde salio', async () => {
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    juegos(filaLocal({ forkedFrom: '11111111-1111-4111-8111-111111111111' }));
    const { result } = montar();

    await waitFor(() => expect(result.current.availability).toBe('ready'));
    await act(async () => {
      await result.current.save(true);
    });

    expect(optimos.createOptimizer).toHaveBeenCalledWith(
      expect.objectContaining({ forkedFrom: '11111111-1111-4111-8111-111111111111' }),
    );
  });

  it('el titulo escrito manda sobre el nombre del juego', async () => {
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    juegos();
    const { result } = montar();

    await act(async () => {
      await result.current.save(true, 'Mi build de DPS');
    });

    expect(optimos.createOptimizer).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Mi build de DPS' }),
    );
  });
});

describe('useSaveOptimizer · visibilidad', () => {
  it('despublicar solo toca `published` y actualiza el vinculo local', async () => {
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    const guardados = juegos(filaLocal({ remoteId: 'remote-1', shared: true }));
    const { result } = montar();
    await waitFor(() => expect(result.current.link?.remoteId).toBe('remote-1'));

    await act(async () => {
      await result.current.setPublished(false);
    });

    expect(optimos.setPublished).toHaveBeenCalledWith('remote-1', false);
    expect(optimos.updateOptimizer).not.toHaveBeenCalled();
    expect(result.current.link).toEqual({ remoteId: 'remote-1', shared: false });
    expect((guardados[0] as { shared: boolean }).shared).toBe(false);
  });

  it('sin vinculo no hay nada que despublicar', async () => {
    const optimos = optimizadores();
    setOptimizerRepository(optimos);
    juegos();
    const { result } = montar();

    await act(async () => {
      await result.current.setPublished(false);
    });

    expect(optimos.setPublished).not.toHaveBeenCalled();
  });
});
