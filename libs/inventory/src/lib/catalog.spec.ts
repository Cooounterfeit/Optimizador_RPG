import type { GameTemplate } from '@zenith/shared-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearInventoryCatalogCache, loadInventoryCatalog } from './catalog';
import {
  InventoryPointerSchema,
  InventoryRulesSchema,
  inventoryPointer,
  type InventoryPointer,
} from './rules';

const catalog = {
  kind: 'inventory',
  entries: [
    {
      key: 'star-blade',
      name: 'Star Blade',
      rarity: 5,
      type: 'blade',
      maxLevel: 10,
      stats: { power: { value: 40 } },
    },
  ],
  curves: { '1': { growth: 1 } },
};

const pointer: InventoryPointer = {
  kind: 'inventory',
  catalogUrl: 'https://example.test/catalog-1.json',
  catalogVersion: '1',
  rules: InventoryRulesSchema.parse({
    rarities: [1, 2, 3, 4, 5],
    artifactLevelRange: { min: 0, max: 20 },
    itemLevelRange: { min: 0, max: 99 },
  }),
};

const template = (extensions?: Record<string, unknown>): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'demo',
    name: 'Demo',
    description: '',
    stats: [],
    slots: [],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [{ id: 'p', name: 'P', base: {} }],
    constrainableStats: [],
    extensions,
  }) as GameTemplate;

const ok = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 })) as Promise<Response>;

beforeEach(() => clearInventoryCatalogCache());

describe('inventoryPointer', () => {
  it('lee el puntero de extensions.inventory', () => {
    expect(inventoryPointer(template({ inventory: pointer }))).toEqual(pointer);
  });

  it('devuelve null sin extension o con datos invalidos', () => {
    expect(inventoryPointer(template())).toBeNull();
    expect(inventoryPointer(template({ inventory: { kind: 'inventory' } }))).toBeNull();
    expect(
      inventoryPointer(template({ inventory: { kind: 'otro', catalogUrl: '/x' } })),
    ).toBeNull();
  });
});

describe('loadInventoryCatalog', () => {
  it('descarga y valida el catalogo', async () => {
    const fetcher = vi.fn(() => ok(catalog));
    const result = await loadInventoryCatalog(pointer, fetcher as unknown as typeof fetch);

    expect(result.entries[0].key).toBe('star-blade');
    expect(fetcher).toHaveBeenCalledWith(pointer.catalogUrl);
  });

  it('cachea por URL', async () => {
    const fetcher = vi.fn(() => ok(catalog));

    await loadInventoryCatalog(pointer, fetcher as unknown as typeof fetch);
    await loadInventoryCatalog(pointer, fetcher as unknown as typeof fetch);

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('olvida la cache si la descarga falla', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('', { status: 404 })));

    await expect(
      loadInventoryCatalog(pointer, fetcher as unknown as typeof fetch),
    ).rejects.toThrow(/not available \(404\)/);

    fetcher.mockImplementationOnce(() => ok(catalog));
    await expect(
      loadInventoryCatalog(pointer, fetcher as unknown as typeof fetch),
    ).resolves.toMatchObject({ kind: 'inventory' });
  });

  it('rechaza un catalogo con forma invalida', async () => {
    const fetcher = vi.fn(() => ok({ kind: 'inventory', entries: 'nope' }));

    await expect(
      loadInventoryCatalog(pointer, fetcher as unknown as typeof fetch),
    ).rejects.toThrow(/not valid/);
  });

  /**
   * Sin hash, el catalogo se descarga de un CDN de terceros y solo se comprueba
   * su FORMA: un archivo cambiado pasaria si sigue teniendo el mismo esquema.
   */
  it('comprueba el sha256 cuando el puntero lo declara', async () => {
    const cuerpo = JSON.stringify(catalog);
    const bytes = new TextEncoder().encode(cuerpo);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');

    const fetcher = vi.fn(() => ok(catalog));
    const conHash = { ...pointer, catalogSha256: hash };
    await expect(
      loadInventoryCatalog(conHash, fetcher as unknown as typeof fetch),
    ).resolves.toMatchObject({ kind: 'inventory' });

    clearInventoryCatalogCache();
    const malo = { ...pointer, catalogSha256: 'a'.repeat(64) };
    await expect(
      loadInventoryCatalog(malo, fetcher as unknown as typeof fetch),
    ).rejects.toThrow(/checksum/);
  });
});

/**
 * Catalogo dentro de la plantilla.
 *
 * Es lo que hace que un `.zenith.json` se pueda abrir en otra maquina: si el
 * catalogo solo vive en una URL, el archivo viaja sin sus entradas y el juego
 * llega a medias sin decir por que.
 */
describe('loadInventoryCatalog con catalogo embebido', () => {
  const embebido: InventoryPointer = {
    kind: 'inventory',
    catalog: catalog,
    rules: pointer.rules,
  };

  it('usa el catalogo embebido sin tocar la red', async () => {
    const fetcher = vi.fn(() => ok(catalog));
    const result = await loadInventoryCatalog(embebido, fetcher as unknown as typeof fetch);

    expect(result.entries[0].key).toBe('star-blade');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('prefiere el embebido si vienen los dos', async () => {
    const fetcher = vi.fn(() => ok({ kind: 'inventory', entries: [] }));
    const result = await loadInventoryCatalog(
      { ...embebido, catalogUrl: 'https://example.test/otro.json' },
      fetcher as unknown as typeof fetch,
    );

    expect(result.entries).toHaveLength(1);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('valida tambien el embebido', async () => {
    await expect(
      loadInventoryCatalog({ ...embebido, catalog: { kind: 'inventory', entries: 'no' } }),
    ).rejects.toThrow(/embedded inventory catalog is not valid/);
  });

  it('no devuelve el catalogo de otro juego cuando la clave difiere', async () => {
    const primero = await loadInventoryCatalog(embebido, fetch, 'juego-a');
    const segundo = await loadInventoryCatalog(
      { ...embebido, catalog: { kind: 'inventory', entries: [], curves: {} } },
      fetch,
      'juego-b',
    );

    expect(primero.entries).toHaveLength(1);
    expect(segundo.entries).toHaveLength(0);
  });
});

describe('InventoryPointerSchema', () => {
  it('exige catalogo o URL, pero no los dos', () => {
    const rules = pointer.rules;

    expect(
      InventoryPointerSchema.safeParse({ kind: 'inventory', catalogUrl: '/c.json', rules }).success,
    ).toBe(true);
    expect(
      InventoryPointerSchema.safeParse({ kind: 'inventory', catalog, rules }).success,
    ).toBe(true);
    // Ni uno ni otro: no hay nada que cargar.
    expect(InventoryPointerSchema.safeParse({ kind: 'inventory', rules }).success).toBe(false);
  });
});
