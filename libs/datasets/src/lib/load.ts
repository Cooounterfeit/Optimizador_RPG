import { DatasetRefSchema, type DatasetEntry, type DatasetRef } from '@zenith/shared-types';

import { datasetSchema } from './schemas.js';

/** Por que fallo un dataset. La UI necesita distinguirlas para dar un buen mensaje. */
export type DatasetErrorReason = 'network' | 'http' | 'hash' | 'schema' | 'unknown';

/**
 * Error de carga con el motivo clasificado.
 *
 * "No se pudo descargar" y "el dataset esta mal" son problemas distintos y con
 * arreglos distintos: reintentar sirve para el primero y no para el segundo.
 * Sin esta distincion la interfaz solo puede decir "algo fallo".
 *
 * El motivo va en `reason` y no en `cause` porque `Error.cause` ya existe y
 * guarda el error original: pisarlo perderia el detalle de abajo.
 */
export class DatasetError extends Error {
  readonly reason: DatasetErrorReason;
  readonly datasetId: string;
  readonly status?: number;

  constructor(
    datasetId: string,
    reason: DatasetErrorReason,
    message: string,
    options: { status?: number; original?: unknown } = {},
  ) {
    super(message, options.original !== undefined ? { cause: options.original } : undefined);
    this.name = 'DatasetError';
    this.datasetId = datasetId;
    this.reason = reason;
    if (options.status !== undefined) this.status = options.status;
  }
}

/** Un dataset descargado y validado, con la version que lo produjo. */
export interface LoadedDataset {
  id: string;
  ref: DatasetRef;
  content: unknown;
}

const cache = new Map<string, Promise<LoadedDataset>>();

/** Limpia la cache en memoria (tests y cambios de version). */
export function clearDatasetCache(): void {
  cache.clear();
}

const toHex = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

/** sha256 del TEXTO tal como se publico; el hash se calcula sobre bytes, no sobre el objeto. */
async function sha256Of(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(digest);
}

const validate = (id: string, ref: DatasetRef, raw: unknown): LoadedDataset => {
  const schema = datasetSchema(ref.kind);
  if (!schema) {
    throw new DatasetError(
      id,
      'schema',
      `This app does not know how to read a "${ref.kind}" dataset.`,
    );
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new DatasetError(id, 'schema', `The "${id}" dataset is not valid.`, {
      original: parsed.error,
    });
  }
  return { id, ref, content: parsed.data };
};

/**
 * Descarga un dataset y lo valida.
 *
 * Si el ref trae el contenido EMBEBIDO, se usa ese y no se toca la red: es el
 * caso de un paquete exportado, donde la URL solo existia en la maquina del
 * autor. Se valida igual que el descargado, porque viene del mismo sitio —de un
 * archivo que escribio otro— y no hay razon para fiarse mas de uno.
 *
 * Todo fallo sale RECHAZANDO la promesa, nunca como excepcion sincrona: quien
 * llama usa `.catch` o `try/await` indistintamente y ambos deben funcionar. Un
 * `kind` desconocido se detecta antes de pedir nada a la red.
 *
 * La cache es por `gameId::url::version`: sin `gameId`, dos juegos que apunten a
 * la misma URL compartirian entrada y se devolveria el contenido del primero.
 */
export function loadDataset(
  id: string,
  ref: DatasetRef,
  options: { gameId?: string; fetcher?: typeof fetch } = {},
): Promise<LoadedDataset> {
  const key = `${options.gameId ?? ''}::${ref.url}::${ref.version}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const pending = (async () => {
    if (ref.content !== undefined) return validate(id, ref, ref.content);

    if (!datasetSchema(ref.kind)) {
      throw new DatasetError(
        id,
        'schema',
        `This app does not know how to read a "${ref.kind}" dataset.`,
      );
    }

    const fetcher = options.fetcher ?? fetch;
    let response: Response;
    try {
      response = await fetcher(ref.url);
    } catch (error) {
      throw new DatasetError(id, 'network', `Could not download the "${id}" dataset.`, {
        original: error,
      });
    }

    if (!response.ok) {
      throw new DatasetError(
        id,
        'http',
        `The "${id}" dataset is not available (${response.status}).`,
        { status: response.status },
      );
    }

    const text = await response.text();

    if (ref.sha256) {
      const actual = await sha256Of(text);
      if (actual !== ref.sha256.toLowerCase()) {
        throw new DatasetError(
          id,
          'hash',
          `The "${id}" dataset does not match its published checksum.`,
        );
      }
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      throw new DatasetError(id, 'schema', `The "${id}" dataset is not valid JSON.`, {
        original: error,
      });
    }

    return validate(id, ref, raw);
  })();

  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}

/**
 * Los datasets de una plantilla ya validados.
 *
 * Un ref invalido no tumba la plantilla entera —el resto del juego sigue
 * funcionando— pero tampoco desaparece en silencio: se devuelve aparte para que
 * el llamante pueda avisar.
 *
 * Dos comprobaciones distintas, y por eso dos mensajes distintos: que el ref
 * tenga forma de ref (`DatasetRefSchema`) y que su `kind` sea uno que esta app
 * sepa leer. Lo segundo no lo puede decidir el contrato de la plantilla, porque
 * el contrato deja `kind` abierto a proposito.
 */
export function datasetsOf(template: { datasets?: Record<string, unknown> }): {
  valid: DatasetEntry[];
  invalid: { id: string; reason: string }[];
} {
  const valid: DatasetEntry[] = [];
  const invalid: { id: string; reason: string }[] = [];

  for (const [id, raw] of Object.entries(template.datasets ?? {})) {
    const parsed = DatasetRefSchema.safeParse(raw);
    if (!parsed.success) {
      invalid.push({
        id,
        reason: parsed.error.issues[0]?.message ?? 'The dataset reference is not valid.',
      });
      continue;
    }
    if (!datasetSchema(parsed.data.kind)) {
      invalid.push({ id, reason: `Unknown dataset kind "${parsed.data.kind}".` });
      continue;
    }
    valid.push({ id, ref: parsed.data });
  }

  return { valid, invalid };
}
