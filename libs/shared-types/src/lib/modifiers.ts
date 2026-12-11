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
 * Cuántos modificadores admite una ranura y de qué pools, para las piezas que
 * no vienen del catálogo (creadas a mano).
 *
 * Es el fallback genérico: una pieza de catálogo ya declara su capacidad en la
 * entrada; una pieza escrita a mano no tiene entrada, así que la plantilla dice
 * "un casco acepta 3 encantamientos de este pool".
 */
export const ModifierSlotDefaultsSchema = z.object({
  modifierSlots: z.number().int().min(0),
  pools: z.array(z.string()).default([]),
});

export type ModifierSlotDefaults = z.infer<typeof ModifierSlotDefaultsSchema>;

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
  /** Capacidad y pools por ranura, para piezas creadas a mano. */
  slots: z.record(z.string(), ModifierSlotDefaultsSchema).default({}),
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

/** Lo que una pieza declara sobre sus modificadores (entrada de catálogo). */
export interface ModifierCapacitySource {
  modifierSlots?: number;
  modifierPools?: string[];
}

/**
 * Capacidad de una pieza: primero lo que declara la entrada del catálogo y,
 * si no, lo que la plantilla declara para su ranura.
 *
 * Devuelve `slots: 0` cuando nadie lo declara: una pieza no acepta
 * modificadores por defecto. Es el default seguro, porque agregar capacidad que
 * el autor no pidió rompería la validación (`E_MODIFICADOR_SLOTS_ITEM`).
 */
export function modifierCapacityFor(
  pointer: ModifierPointer,
  slotId: string,
  entry?: ModifierCapacitySource | null,
): { slots: number; pools: string[] } {
  const slot = pointer.slots[slotId];
  return {
    slots: entry?.modifierSlots ?? slot?.modifierSlots ?? 0,
    pools: entry?.modifierPools ?? slot?.pools ?? [],
  };
}

/** Definiciones legales para una lista de pools, en el orden de la plantilla. */
export function legalModifierDefs(
  pointer: ModifierPointer,
  pools: readonly string[],
): ModifierDef[] {
  const allowed = new Set<string>();
  for (const pool of pools) {
    for (const id of pointer.pools[pool] ?? []) allowed.add(id);
  }
  return pointer.definitions.filter((def) => allowed.has(def.id));
}

/** Nombre visible de un modificador, o su id si la plantilla no lo declara. */
export function modifierName(pointer: ModifierPointer, id: string): string {
  return pointer.definitions.find((def) => def.id === id)?.name ?? id;
}

/**
 * Texto de una elección: "Protection 3".
 *
 * El rango va como número porque es genérico; un juego que quiera numerales
 * puede nombrar el modificador como quiera, pero el rango siempre es el dato.
 */
export function formatModifier(
  pointer: ModifierPointer,
  applied: { id: string; rank: number },
): string {
  return `${modifierName(pointer, applied.id)} ${applied.rank}`;
}
