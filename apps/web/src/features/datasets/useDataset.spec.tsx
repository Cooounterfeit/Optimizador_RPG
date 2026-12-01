import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DatasetRepository, StoredDataset } from '@zenith/data-access';
import { clearDatasetCache } from '@zenith/datasets';

import { setDatasetRepository } from '../game/repositories';
import { useDataset } from './useDataset';

const memoryRepo = (seed: StoredDataset[] = []) => {
  const rows = new Map<string, StoredDataset>();
  for (const row of seed) rows.set(`${row.gameId}::${row.datasetId}`, row);
  const repo: DatasetRepository = {
    get: vi.fn(async (gameId: string, datasetId: string) =>
      rows.get(`${gameId}::${datasetId}`),
    ),
    list: vi.fn(async (gameId: string) =>
      [...rows.values()].filter((row) => row.gameId === gameId),
    ),
    save: vi.fn(async (row: StoredDataset) => {
      rows.set(`${row.gameId}::${row.datasetId}`, row);
    }),
    remove: vi.fn(async (gameId: string, datasetId: string) => {
      rows.delete(`${gameId}::${datasetId}`);
    }),
    removeByGame: vi.fn(async (gameId: string) => {
      for (const key of [...rows.keys()]) if (key.startsWith(`${gameId}::`)) rows.delete(key);
    }),
  };
  return { repo, rows };
};

const codex = { version: '1.0.0', profiles: { a: { title: 'A' } }, items: {}, sets: {} };

/** Ref estable entre renders: el hook depende de sus campos, no del objeto. */
const CODEX_REF = { kind: 'codex', url: '/datasets/demo/codex.json', version: '1.0.0' } as const;

const jsonResponse = (body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

beforeEach(() => {
  clearDatasetCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useDataset', () => {
  it('sin puntero se queda en idle y no pide nada', () => {
    const { repo } = memoryRepo();
    setDatasetRepository(repo);

    const { result } = renderHook(() => useDataset('g1', null, null));

    expect(result.current.status).toBe('idle');
    expect(repo.get).not.toHaveBeenCalled();
  });

  it('descarga y guarda cuando no hay copia local', async () => {
    const { repo, rows } = memoryRepo();
    setDatasetRepository(repo);
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(codex)));

    const { result } = renderHook(() => useDataset('g1', 'codex', CODEX_REF));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.content).toMatchObject({ version: '1.0.0' });
    expect(rows.get('g1::codex')?.version).toBe('1.0.0');
  });

  it('usa la copia local de la misma version y NO descarga', async () => {
    const { repo } = memoryRepo([
      {
        gameId: 'g1',
        datasetId: 'codex',
        kind: 'codex',
        version: '1.0.0',
        content: { version: '1.0.0', kicker: 'local' },
        fetchedAt: 1,
      },
    ]);
    setDatasetRepository(repo);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    const { result } = renderHook(() => useDataset('g1', 'codex', CODEX_REF));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.content).toMatchObject({ kicker: 'local' });
  });

  it('una version vieja en la base se refresca desde la red', async () => {
    const { repo } = memoryRepo([
      {
        gameId: 'g1',
        datasetId: 'codex',
        kind: 'codex',
        version: '0.9.0',
        content: { version: '0.9.0' },
        fetchedAt: 1,
      },
    ]);
    setDatasetRepository(repo);
    const fetcher = vi.fn(async () => jsonResponse(codex));
    vi.stubGlobal('fetch', fetcher);

    const { result } = renderHook(() => useDataset('g1', 'codex', CODEX_REF));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result.current.content).toMatchObject({ version: '1.0.0' });
  });

  it('si la red falla, queda en error con el mensaje', async () => {
    const { repo } = memoryRepo();
    setDatasetRepository(repo);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    );

    const { result } = renderHook(() => useDataset('g1', 'codex', CODEX_REF));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toContain('not available');
  });

  /**
   * Regresion del bucle: un llamante normal arma el ref en el render, asi que
   * el objeto es nuevo cada vez. Si el efecto dependiera del objeto en vez de
   * sus campos, cada render relanzaria la carga y el test anterior se comia la
   * memoria de la maquina en lugar de fallar.
   */
  it('un ref nuevo por render NO relanza la carga', async () => {
    const { repo } = memoryRepo();
    setDatasetRepository(repo);
    const fetcher = vi.fn(async () => jsonResponse(codex));
    vi.stubGlobal('fetch', fetcher);

    const { result, rerender } = renderHook(() =>
      useDataset('g1', 'codex', { kind: 'codex', url: '/datasets/demo/codex.json', version: '1.0.0' }),
    );

    await waitFor(() => expect(result.current.status).toBe('ready'));
    rerender();
    rerender();

    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
