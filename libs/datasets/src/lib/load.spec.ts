import { afterEach, describe, expect, it, vi } from 'vitest';

import { DATASET_KINDS, datasetSchema } from './schemas.js';
import { clearDatasetCache, DatasetError, datasetsOf, loadDataset } from './load.js';

const codex = (version = '1.0.0') => ({
  version,
  profiles: { albedo: { title: 'Kreideprinz', entries: [{ id: 'c1', name: 'Constellation 1' }] } },
  items: {},
  sets: {},
});

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const ref = (over: Record<string, unknown> = {}) => ({
  kind: 'codex',
  url: '/datasets/demo/codex.json',
  version: '1.0.0',
  ...over,
});

afterEach(() => {
  clearDatasetCache();
  vi.restoreAllMocks();
});

describe('registro de esquemas', () => {
  it('conoce el tipo codex', () => {
    expect(DATASET_KINDS).toContain('codex');
    expect(datasetSchema('codex')).toBeDefined();
  });

  it('un tipo desconocido no tiene esquema', () => {
    expect(datasetSchema('loquesea')).toBeUndefined();
  });
});

describe('loadDataset', () => {
  it('descarga, valida y devuelve el contenido', async () => {
    const fetcher = vi.fn(async () => jsonResponse(codex()));

    const loaded = await loadDataset('codex', ref(), { fetcher, gameId: 'g1' });

    expect(fetcher).toHaveBeenCalledWith('/datasets/demo/codex.json');
    expect(loaded.id).toBe('codex');
    expect((loaded.content as { version: string }).version).toBe('1.0.0');
  });

  it('clasifica un fallo de red como "network"', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('offline'));

    const error = await loadDataset('codex', ref(), { fetcher, gameId: 'g1' }).catch((e) => e);

    expect(error).toBeInstanceOf(DatasetError);
    expect(error.reason).toBe('network');
  });

  it('clasifica un 404 como "http" y conserva el estado', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 404 }));

    const error = await loadDataset('codex', ref(), { fetcher, gameId: 'g1' }).catch((e) => e);

    expect(error.reason).toBe('http');
    expect(error.status).toBe(404);
  });

  it('un hash distinto es "hash", no "schema"', async () => {
    const fetcher = vi.fn(async () => jsonResponse(codex()));

    const error = await loadDataset('codex', ref({ sha256: '00'.repeat(32) }), {
      fetcher,
      gameId: 'g1',
    }).catch((e) => e);

    expect(error.reason).toBe('hash');
  });

  it('acepta el hash correcto', async () => {
    const body = JSON.stringify(codex());
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const sha256 = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const fetcher = vi.fn(async () => jsonResponse(codex()));

    await expect(
      loadDataset('codex', ref({ sha256 }), { fetcher, gameId: 'g1' }),
    ).resolves.toMatchObject({ id: 'codex' });
  });

  it('un contenido que no cumple el esquema es "schema"', async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ version: 2, profiles: 'no' }));

    const error = await loadDataset('codex', ref(), { fetcher, gameId: 'g1' }).catch((e) => e);

    expect(error.reason).toBe('schema');
  });

  it('un JSON roto es "schema", no se propaga el SyntaxError', async () => {
    const fetcher = vi.fn(async () => new Response('{no es json', { status: 200 }));

    const error = await loadDataset('codex', ref(), { fetcher, gameId: 'g1' }).catch((e) => e);

    expect(error).toBeInstanceOf(DatasetError);
    expect(error.reason).toBe('schema');
  });

  it('un kind que la app no conoce es "schema"', async () => {
    const fetcher = vi.fn();

    const error = await loadDataset('raro', ref({ kind: 'loquesea' }), {
      fetcher,
      gameId: 'g1',
    }).catch((e) => e);

    expect(error.reason).toBe('schema');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('cacheados: dos llamadas iguales descargan una vez', async () => {
    const fetcher = vi.fn(async () => jsonResponse(codex()));

    await loadDataset('codex', ref(), { fetcher, gameId: 'g1' });
    await loadDataset('codex', ref(), { fetcher, gameId: 'g1' });

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('una version nueva SI vuelve a descargar', async () => {
    const fetcher = vi.fn(async () => jsonResponse(codex()));

    await loadDataset('codex', ref(), { fetcher, gameId: 'g1' });
    await loadDataset('codex', ref({ version: '2.0.0' }), { fetcher, gameId: 'g1' });

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('dos juegos con la misma URL NO comparten entrada', async () => {
    const fetcher = vi.fn(async () => jsonResponse(codex()));

    await loadDataset('codex', ref(), { fetcher, gameId: 'g1' });
    await loadDataset('codex', ref(), { fetcher, gameId: 'g2' });

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('un contenido EMBEBIDO gana a la red y no llama al fetcher', async () => {
    const fetcher = vi.fn();

    const loaded = await loadDataset('codex', ref({ content: codex('9.9.9') }), {
      fetcher,
      gameId: 'g1',
    });

    expect(fetcher).not.toHaveBeenCalled();
    expect((loaded.content as { version: string }).version).toBe('9.9.9');
  });

  it('un embebido invalido falla igual que uno descargado', async () => {
    const error = await loadDataset('codex', ref({ content: { version: 1 } }), {
      fetcher: vi.fn(),
      gameId: 'g1',
    }).catch((e) => e);

    expect(error.reason).toBe('schema');
  });
});

describe('datasetsOf', () => {
  it('separa los refs validos de los invalidos en vez de lanzar', () => {
    const result = datasetsOf({
      datasets: {
        codex: ref(),
        roto: { kind: 'codex' },
        desconocido: ref({ kind: 'loquesea' }),
      },
    });

    expect(result.valid.map((entry) => entry.id)).toEqual(['codex']);
    expect(result.invalid.map((entry) => entry.id).sort()).toEqual(['desconocido', 'roto']);
  });

  it('una plantilla sin datasets devuelve dos listas vacias', () => {
    expect(datasetsOf({})).toEqual({ valid: [], invalid: [] });
  });
});
