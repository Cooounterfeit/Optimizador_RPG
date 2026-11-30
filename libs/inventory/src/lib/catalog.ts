import { z } from 'zod';

import { InventoryEntrySchema } from './entries.js';
import type { InventoryPointer } from './rules.js';

export const InventoryCatalogSchema = z.object({
  kind: z.literal('inventory'),
  entries: z.array(InventoryEntrySchema),
  curves: z.record(z.string(), z.record(z.string(), z.number())).default({}),
});

export type InventoryCatalog = z.infer<typeof InventoryCatalogSchema>;

const cache = new Map<string, Promise<InventoryCatalog>>();

/** Limpia la cache en memoria (tests y cambios de version). */
export function clearInventoryCatalogCache(): void {
  cache.clear();
}

/**
 * Descarga y valida el catalogo apuntado por la plantilla.
 *
 * Si la plantilla trae el catalogo EMBEBIDO, se usa ese y no se toca la red:
 * es el caso de un `.zenith.json` abierto en otro equipo, donde `catalogUrl`
 * apuntaba a una ruta que solo existia en la maquina del autor. El catalogo
 * embebido se valida igual que el descargado, porque viene del mismo sitio
 * —de un archivo que escribio otro— y no hay razon para fiarse mas de uno.
 *
 * La cache es por clave estable: la URL, o el `gameId` cuando el catalogo viaja
 * dentro. Con la URL sola, dos juegos con catalogo embebido compartirian
 * entrada y se devolveria el catalogo del primero.
 */
export function loadInventoryCatalog(
  pointer: InventoryPointer,
  fetcher: typeof fetch = fetch,
  cacheKey?: string,
): Promise<InventoryCatalog> {
  if (pointer.catalog !== undefined) {
    const parsed = InventoryCatalogSchema.safeParse(pointer.catalog);
    if (parsed.success) return Promise.resolve(parsed.data);
    return Promise.reject(new Error('The embedded inventory catalog is not valid.'));
  }

  const url = pointer.catalogUrl;
  if (!url) {
    return Promise.reject(new Error('The game declares no inventory catalog.'));
  }

  const key = cacheKey ? `${cacheKey}::${url}` : url;
  const cached = cache.get(key);
  if (cached) return cached;

  const pending = (async () => {
    const response = await fetcher(url);
    if (!response.ok) {
      throw new Error(`The inventory catalog is not available (${response.status}).`);
    }

    const parsed = InventoryCatalogSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new Error('The inventory catalog is not valid.');
    }

    return parsed.data;
  })();

  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
