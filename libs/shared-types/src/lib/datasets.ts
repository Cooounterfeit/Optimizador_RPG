import { z } from 'zod';

/**
 * Puntero a un conjunto de datos que la plantilla NO lleva dentro.
 *
 * La plantilla guarda los numeros que evalua el motor; el texto largo (codex,
 * traducciones, fichas) vive aparte y se descarga bajo demanda. Este esquema es
 * lo unico que viaja en la plantilla: una direccion, no el contenido.
 *
 * `kind` es texto libre a proposito. El core no sabe que tipos existen: los
 * valida el registro de `@zenith/datasets`, que es quien puede crecer sin tocar
 * este contrato. Asi una plantilla con un `kind` desconocido sigue siendo
 * valida y simplemente no se descarga.
 */
export const DatasetRefSchema = z.object({
  /** Que tipo de contenido es: "catalog", "codex", "locale"... */
  kind: z.string(),
  /** De donde se descarga. Relativa al sitio o absoluta (necesita CORS). */
  url: z.string().min(1),
  /** Version legible del contenido. Si cambia, se vuelve a descargar. */
  version: z.string(),
  /** sha256 del contenido publicado; opcional pero recomendado. */
  sha256: z.string().optional(),
  /** Si el juego no funciona sin el. El resto son mejoras. */
  required: z.boolean().optional(),
  /**
   * El dataset entero, dentro del paquete. Mismo criterio que el catalogo de
   * inventario: si viene embebido manda y no se toca la red, que es lo que hace
   * que un `.zenith.json` exportado funcione en otra maquina el primer dia.
   */
  content: z.unknown().optional(),
});

export type DatasetRef = z.infer<typeof DatasetRefSchema>;

/** Los datasets de una plantilla, por id estable elegido por el autor. */
export const DatasetRefsSchema = z.record(z.string(), DatasetRefSchema);

export type DatasetRefs = z.infer<typeof DatasetRefsSchema>;

/** Un ref ya identificado, tal como lo devuelve `datasetsOf`. */
export interface DatasetEntry {
  id: string;
  ref: DatasetRef;
}
