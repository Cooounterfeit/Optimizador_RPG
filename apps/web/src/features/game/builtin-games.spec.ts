import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { GamePackage } from '@zenith/data-access';
import { parsePackage } from '@zenith/data-access';
import { validateTemplate } from '@zenith/core-engine';
import type { Item } from '@zenith/shared-types';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { builtinCards, builtinGames, findBuiltinGame } from './builtin-games';

/**
 * En jsdom `import.meta.url` no siempre es `file:`, asi que se ubica la raiz del
 * workspace desde el directorio de trabajo. Nx puede correr en la raiz o en el
 * proyecto, por eso se prueba hacia arriba.
 */
const workspaceRoot = (() => {
  const cwd = process.cwd();
  const candidates = [cwd, resolve(cwd, '..'), resolve(cwd, '../..'), resolve(cwd, '../../..')];
  const found = candidates.find((candidate) =>
    existsSync(resolve(candidate, 'apps/web/public/seeds/gacha-demo.zenith.json')),
  );
  if (!found) throw new Error('Workspace root not found');
  return found;
})();

const read = (relative: string): unknown =>
  JSON.parse(readFileSync(resolve(workspaceRoot, relative), 'utf8'));

const seed = read('apps/web/public/seeds/gacha-demo.zenith.json');
const minecraftSeed = read('apps/web/public/seeds/minecraft.zenith.json');

describe('semilla local sintetica', () => {
  it('valida con el validador completo del motor', () => {
    const pkg = seed as { template: unknown; items: Item[] };
    const report = validateTemplate(pkg.template, pkg.items);
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    expect(errors).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('se ofrece como tarjeta integrada en el catalogo mock', () => {
    expect(builtinCards.some((card) => card.id === 'gacha-demo')).toBe(true);
    expect(findBuiltinGame('gacha-demo')?.card.gameName).toBe('Astral Forge');
  });
});

describe('semilla local de Minecraft', () => {
  it('importa con el mismo camino que /abrir y valida con el motor', () => {
    const pkg = parsePackage(minecraftSeed);
    const report = validateTemplate(pkg.template, pkg.items);
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    expect(errors).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('trae el catalogo embebido y un icono por entrada', () => {
    const pkg = parsePackage(minecraftSeed);
    const entries = pkg.template.extensions?.inventory as
      | { catalog?: { entries?: unknown[] } }
      | undefined;
    const assets = pkg.template.assets as { weapons?: Record<string, string> } | undefined;

    expect(entries?.catalog?.entries).toHaveLength(56);
    expect(Object.keys(assets?.weapons ?? {})).toHaveLength(56);

    for (const path of Object.values(assets?.weapons ?? {})) {
      expect(existsSync(resolve(workspaceRoot, 'apps/web/public/datasets/minecraft', path))).toBe(
        true,
      );
    }
  });

  it('se ofrece en el catalogo mock', () => {
    expect(findBuiltinGame('minecraft-demo')?.card.gameName).toBe('Minecraft');
  });
});

/**
 * La carga de la semilla
 * ======================
 * Dos detalles que no se ven leyendo el codigo y que rompen la demo si fallan:
 * el paquete se pide UNA vez (cache por URL), y un fallo de red se olvida para
 * que el reintento funcione sin recargar la pagina.
 */
const respuesta = (body: unknown, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body,
});

const cargar = (): Promise<GamePackage> => builtinGames[0].load();

describe('carga de la semilla integrada', () => {
  /**
   * La cache de `loadSeed` es un `Map` de modulo: en vez de intentar limpiarla
   * entre casos (el binding ya importado no se recarga), se contesta distinto a
   * cada caso y se comprueba lo que importa de cada uno.
   */
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pide el seed publicado y lo parsea', async () => {
    const fetchFalso = vi.fn(async () => respuesta(seed));
    vi.stubGlobal('fetch', fetchFalso);

    const pkg = await cargar();

    expect(pkg.template.gameId).toBe('gacha-demo');
    expect(fetchFalso).toHaveBeenCalledWith('/seeds/gacha-demo.zenith.json');
  });

  it('dos cargas compartidas devuelven el MISMO objeto, no dos parseos', async () => {
    // Ya cacheado por el caso anterior: la garantia es la identidad.
    const [a, b] = await Promise.all([cargar(), cargar()]);
    expect(a).toBe(b);
  });

  it('un seed no disponible lo dice con su status', async () => {
    /**
     * La cache de `loadSeed` solo se llena con exito, pero es un `Map` de
     * modulo: para probar el camino de error hace falta un modulo FRESCO, asi
     * que se importa de nuevo tras `resetModules`.
     */
    vi.resetModules();
    vi.stubGlobal('fetch', async () => respuesta({}, false, 404));
    const fresco = await import('./builtin-games');

    await expect(fresco.builtinGames[0].load()).rejects.toThrow(/not available \(404\)/);
  });

  it('tras un fallo, la siguiente llamada reintenta', async () => {
    vi.resetModules();
    let intentos = 0;
    vi.stubGlobal('fetch', async () => {
      intentos += 1;
      return intentos === 1 ? respuesta({}, false, 500) : respuesta(seed);
    });
    const fresco = await import('./builtin-games');

    await expect(fresco.builtinGames[0].load()).rejects.toThrow();
    const limpio = await fresco.builtinGames[0].load();

    expect(limpio.template.gameId).toBe('gacha-demo');
    expect(intentos).toBe(2);
  });
});
