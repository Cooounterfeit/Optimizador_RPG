import type { z } from 'zod';

import { CodexSchema } from './codex.js';

/**
 * Registro `kind -> esquema`.
 *
 * Vive aqui y no en `shared-types` a proposito: el contrato de la plantilla
 * declara `kind` como texto libre, y es este registro quien decide que tipos
 * existen de verdad. Asi anadir un tipo (traducciones, catalogo) no obliga a
 * cambiar el esquema de la plantilla, y una plantilla que declare un `kind`
 * desconocido sigue siendo valida: simplemente no se descarga.
 */
export const DATASET_SCHEMAS: Record<string, z.ZodType> = {
  codex: CodexSchema,
};

/** Tipos de dataset que esta version de la app sabe leer. */
export const DATASET_KINDS = Object.keys(DATASET_SCHEMAS);

export function datasetSchema(kind: string): z.ZodType | undefined {
  return DATASET_SCHEMAS[kind];
}
