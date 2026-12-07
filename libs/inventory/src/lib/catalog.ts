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

/** `sha256` del texto publicado, en hexadecimal minuscula. */
async function sha256Of(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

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

    /**
     * Se lee como TEXTO y no como JSON porque el hash se calcula sobre los bytes
     * publicados: `response.json()` normaliza espacios y el `sha256` dejaria de
     * cuadrar con el archivo que hay en el CDN.
     *
     * `text()` es lo normal, pero se acepta una respuesta que solo traiga `json()`
     * (dobles de prueba y algunos entornos): sin hash no hace falta el texto, y
     * con hash no se puede comprobar, asi que se dice en vez de dar por bueno.
     */
    const text = typeof response.text === 'function' ? await response.text() : null;
    const body = text ?? JSON.stringify(await response.json());

    if (pointer.catalogSha256) {
      if (text === null) {
        throw new Error('The inventory catalog could not be read as text, so its checksum cannot be verified.');
      }
      const actual = await sha256Of(text);
      if (actual !== pointer.catalogSha256.toLowerCase()) {
        throw new Error('The inventory catalog does not match its published checksum.');
      }
    }

    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      throw new Error('The inventory catalog is not valid JSON.');
    }

    const parsed = InventoryCatalogSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error('The inventory catalog is not valid.');
    }

    return parsed.data;
  })();

  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
