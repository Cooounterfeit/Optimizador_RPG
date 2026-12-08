import { z } from 'zod';

/**
 * Modificadores de item (encantamientos, prefijos, runas, gemas).
 *
 * Es un mecanismo GENÉRICO y OPCIONAL: la plantilla declara qué modificadores
 * existen y en qué pools; el catálogo dice cuántos acepta cada pieza; el
 * inventario guarda cuál lleva. El motor NO los interpreta: un resolvedor los
 * convierte a `stats` antes de buscar (ver `resolve.ts` en core-engine).
 *
 * Nada aquí nombra un juego concreto. Un juego con prefijos declararía un solo
 * modificador por pieza, otro con encantamientos varios desde un pool limitado,
 * y un juego que no los tiene simplemente no declara la extensión: su resultado
 * no cambia.
 */

/**
 * Un modificador declarado por la plantilla.
 *
 * `effectsPerRank` son los números que aporta CADA rango. El resolvedor los
 * multiplica por el rango y los suma a `stats`; por eso las claves deben ser
 * estadísticas declaradas en la plantilla.
 */
export const ModifierDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Rango máximo que puede alcanzar el modificador (1 = único). */
  maxRank: z.number().int().min(1),
  /** Cuánto mueve cada estadística por rango. */
  effectsPerRank: z.record(z.string(), z.number()),
  /**
   * Grupo de exclusión: como mucho un modificador de cada grupo por pieza.
   * Es lo que impide poner dos veces el mismo tipo de protección.
   */
  exclusiveGroup: z.string().optional(),
  /** Requisitos para poder aplicarlo, contra las estadísticas del perfil base. */
  requires: z.record(z.string(), z.number()).optional(),
  /** Estadística de coste, si el modificador consume un recurso. */
  cost: z.string().optional(),
});

export type ModifierDef = z.infer<typeof ModifierDefSchema>;

/** Etiquetas visibles para el vocabulario de cada juego. */
export const ModifierLabelsSchema = z.object({
  singular: z.string().optional(),
  plural: z.string().optional(),
  rank: z.string().optional(),
});

export type ModifierLabels = z.infer<typeof ModifierLabelsSchema>;

/**
 * Puntero a los modificadores del juego, dentro de `template.extensions`.
 *
 * Se valida de forma perezosa (como `extensions.inventory`): si la plantilla no
 * lo declara, o lo declara mal, el resto del motor funciona igual y el motor
 * simplemente no resuelve modificadores.
 */
export const ModifierPointerSchema = z.object({
  kind: z.literal('modifiers'),
  labels: ModifierLabelsSchema.optional(),
  definitions: z.array(ModifierDefSchema),
  /** Qué modificadores admite cada pool, por id. */
  pools: z.record(z.string(), z.array(z.string())).default({}),
});

export type ModifierPointer = z.infer<typeof ModifierPointerSchema>;

/** Lo mínimo que necesita el accesor: cualquier objeto con `extensions`. */
export interface ModifierCapableTemplate {
  extensions?: Record<string, unknown>;
}

/** Lee los modificadores desde `template.extensions.modifiers`. */
export function modifierPointer(template: ModifierCapableTemplate): ModifierPointer | null {
  const parsed = ModifierPointerSchema.safeParse(template.extensions?.modifiers);
  return parsed.success ? parsed.data : null;
}

/**
 * Aviso de explosión combinatoria.
 *
 * No es un error: la variante se genera solo para lo que el jugador posee. Pero
 * una entrada con muchos slots y un pool grande es una señal de que conviene
 * recortar el pool o expandir solo lo poseído.
 */
export const MODIFIER_VARIANT_LIMIT = 20000;

/**
 * Cota superior del número de variantes que una entrada podría generar.
 *
 * `(1 + Σ maxRank)^slots`: un slot puede quedar vacío (el `1`) o llevar
 * cualquiera de los modificadores permitidos con su rango. Es una cota tosca
 * pero segura: sirve para avisar antes de que la expansión explote.
 */
export function modifierVariantBound(
  entry: { modifierSlots?: number; modifierPools?: string[] },
  pointer: ModifierPointer,
): number {
  const slots = entry.modifierSlots ?? 0;
  if (slots <= 0) return 1;

  const defs = new Map(pointer.definitions.map((def) => [def.id, def]));
  const allowed = new Set<string>();
  for (const pool of entry.modifierPools ?? []) {
    for (const id of pointer.pools[pool] ?? []) allowed.add(id);
  }

  let branch = 1;
  for (const id of allowed) branch += defs.get(id)?.maxRank ?? 0;

  return Math.pow(branch, slots);
}
