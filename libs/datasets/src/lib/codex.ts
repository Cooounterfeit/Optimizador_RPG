import { z } from 'zod';

/**
 * Texto largo de un juego, indexado por **id de plantilla** y nunca por nombre
 * visible.
 *
 * El motivo es de diseño, no de estilo: si el indice fuera el nombre, cambiar
 * de idioma romperia todas las referencias a la vez. Con el id como clave, una
 * capa de traduccion puede sobrescribir el texto sin tocar la plantilla ni este
 * dataset.
 */
export const CodexEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  /** Nivel/rango al que se desbloquea. */
  rank: z.number().optional(),
  kind: z.string().optional(),
});

export const CodexProfileSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  /** Entradas ordenadas: constelaciones, pasivas, lo que declare el juego. */
  entries: z.array(CodexEntrySchema).optional(),
});

export const CodexItemSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  passiveName: z.string().optional(),
  /** Texto por rango de refinamiento: { "1": "...", ..., "5": "..." }. */
  passive: z.record(z.string(), z.string()).optional(),
});

export const CodexSetSchema = z.object({
  name: z.string().optional(),
  /** Texto por numero de piezas: { "2": "...", "4": "..." }. */
  bonuses: z.record(z.string(), z.string()).optional(),
  pieces: z
    .record(z.string(), z.object({ name: z.string(), description: z.string().optional() }))
    .optional(),
});

export const CodexSchema = z.object({
  version: z.string(),
  profiles: z.record(z.string(), CodexProfileSchema).default({}),
  items: z.record(z.string(), CodexItemSchema).default({}),
  sets: z.record(z.string(), CodexSetSchema).default({}),
});

export type Codex = z.infer<typeof CodexSchema>;
export type CodexEntry = z.infer<typeof CodexEntrySchema>;
export type CodexProfile = z.infer<typeof CodexProfileSchema>;
export type CodexItem = z.infer<typeof CodexItemSchema>;
export type CodexSet = z.infer<typeof CodexSetSchema>;
