import { z } from 'zod';

import { type ContextValue } from './context.js';

/**
 * Efectos temporales de un juego (pociones, buffs, auras, consumibles).
 *
 * Es un mecanismo GENÉRICO y OPCIONAL, hermano de los modificadores de ítem:
 * la plantilla declara qué efectos existen y qué mueve cada nivel; el jugador
 * activa cuáles y a qué nivel; el motor los resuelve a `stats` y a `context`
 * antes de los derivados.
 *
 * No simula tiempo. Un efecto es una entrada fija mientras la búsqueda dura:
 * "con Strength II puesto, el daño de arma sube 6". Duración, ticks y cooldowns
 * quedan fuera (ver D1 del plan).
 *
 * Nada aquí nombra un juego concreto. Un juego con pociones declararía estos
 * efectos; un juego sin buffs no declara la extensión y su resultado no cambia.
 */

/** Etiquetas visibles para el vocabulario de cada juego. */
export const EffectLabelsSchema = z.object({
  singular: z.string().optional(),
  plural: z.string().optional(),
  /** Cómo llama el juego al nivel ("amplifier", "grade", "stack"...). */
  level: z.string().optional(),
});

export type EffectLabels = z.infer<typeof EffectLabelsSchema>;

/**
 * Un valor de contexto que el efecto escribe.
 *
 * `id` es la clave SIN prefijo (la que vive en `template.context.values`). El
 * efecto la publica en `req.context` al aplicarse, para que las fórmulas
 * puedan leerla como `ctx_<id>`.
 */
export const EffectDeclaredValueSchema = z.object({
  id: z.string(),
  label: z.string(),
  default: z.number().default(0),
});

export type EffectDeclaredValue = z.infer<typeof EffectDeclaredValueSchema>;

/**
 * Qué aporta un efecto por cada nivel.
 *
 * Exactamente uno de `stat` o `contextValue`:
 *  - `stat` sumará a `stats` del ítem sintético de efectos.
 *  - `contextValue` escribirá el valor en el contexto de la búsqueda.
 *
 * El valor aportado es `base + perLevel × nivel`. Con `base: 0` y `perLevel: 3`
 * un nivel 2 aporta 6; con `base: 1` y `perLevel: 0.5`, un nivel 4 aporta 3.
 */
export const EffectPerLevelSchema = z.object({
  stat: z.string().optional(),
  contextValue: z.string().optional(),
  base: z.number().default(0),
  perLevel: z.number().default(1),
});

export type EffectPerLevel = z.infer<typeof EffectPerLevelSchema>;

/** Un efecto declarado por la plantilla. */
export const EffectDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  /**
   * Perjudicial (`bad`) o beneficioso (`good`). Es presentación y sirve para
   * agrupar en la UI; el motor los trata igual.
   */
  kind: z.enum(['good', 'bad']).default('good'),
  /** Nivel máximo seleccionable. 1 = efecto binario (encendido/apagado). */
  maxLevel: z.number().int().min(1),
  /**
   * Grupo de exclusión: como mucho un efecto de cada grupo a la vez. Es lo que
   * impide estar bajo Strength y Weakness del mismo eje.
   */
  exclusiveGroup: z.string().optional(),
  /**
   * Efectos que ESTE anula. Si los dos están activos, los listados se ignoran.
   * Es la inmunidad declarada como dato, no como regla del motor.
   */
  immunityFrom: z.array(z.string()).optional(),
  /** Valores de contexto que el efecto escribe, con su etiqueta y default. */
  declares: z.array(EffectDeclaredValueSchema).optional(),
  /** Lo que aporta por nivel. Vacío = efecto de catálogo, sin fórmula. */
  perLevel: z.array(EffectPerLevelSchema).default([]),
});

export type EffectDef = z.infer<typeof EffectDefSchema>;

/**
 * Puntero a los efectos del juego, dentro de `template.extensions`.
 *
 * Igual que los modificadores: validación perezosa. Si falta o está mal, el
 * motor no aplica efectos y el resto del cálculo no cambia.
 */
export const EffectPointerSchema = z.object({
  kind: z.literal('effects'),
  labels: EffectLabelsSchema.optional(),
  definitions: z.array(EffectDefSchema),
});

export type EffectPointer = z.infer<typeof EffectPointerSchema>;

/** Una elección del jugador: el efecto y el nivel al que está. */
export const EffectSelectionSchema = z.object({
  id: z.string(),
  level: z.number().int().min(1),
});

export type EffectSelection = z.infer<typeof EffectSelectionSchema>;

/** Lo mínimo que necesita el accesor: cualquier objeto con `extensions`. */
export interface EffectCapableTemplate {
  extensions?: Record<string, unknown>;
}

/**
 * Valores de contexto que aportan los efectos, como `ContextValue`.
 *
 * `declares` es la forma que tiene un efecto de decir "yo escribo esta clave".
 * Para que una fórmula pueda leerla como `ctx_<id>`, esa clave tiene que existir
 * en `template.context`; esto es lo que la fusiona antes de compilar, en vez de
 * obligar al autor a declararla dos veces.
 */
export function effectContextValues(pointer: EffectPointer | null): Record<string, ContextValue> {
  const out: Record<string, ContextValue> = {};
  for (const def of pointer?.definitions ?? []) {
    for (const declared of def.declares ?? []) {
      out[declared.id] = { label: declared.label, default: declared.default };
    }
  }
  return out;
}

/**
 * La plantilla con los `declares` de sus efectos ya dentro de `context.values`.
 *
 * Idempotente y sin mutar la entrada. Si no hay efectos, `declares` ni contexto,
 * devuelve la MISMA plantilla: es lo que garantiza que un juego sin efectos
 * valide y calcule exactamente igual que antes.
 */
export function withEffectContext<T extends EffectCapableTemplate>(template: T): T {
  // El validador recibe `unknown`: un JSON roto no puede reventar aqui antes de
  // que se reporte `E_ROOT`.
  if (!template || typeof template !== 'object') return template;
  const extra = effectContextValues(effectPointer(template));
  if (Object.keys(extra).length === 0) return template;
  const context = (template as { context?: { values?: Record<string, ContextValue>; conditionals?: Record<string, unknown> } }).context;
  return {
    ...template,
    context: {
      ...(context ?? {}),
      values: { ...extra, ...(context?.values ?? {}) },
    },
  } as T;
}

/** Lee los efectos desde `template.extensions.effects`. */
export function effectPointer(template: EffectCapableTemplate): EffectPointer | null {
  const parsed = EffectPointerSchema.safeParse(template.extensions?.effects);
  return parsed.success ? parsed.data : null;
}

/** Definición por id, o `undefined` si la plantilla no la declara. */
export function effectDefinition(pointer: EffectPointer, id: string): EffectDef | undefined {
  return pointer.definitions.find((def) => def.id === id);
}

/** Nombre visible de un efecto, o su id si no está declarado. */
export function effectName(pointer: EffectPointer, id: string): string {
  return effectDefinition(pointer, id)?.name ?? id;
}

/**
 * Lo que un efecto aporta a un nivel dado, ya multiplicado.
 *
 * Devuelve `[]` para un efecto de catálogo (sin `perLevel`). El nivel se
 * recorta al rango declarado: un guardado viejo con nivel 5 en un efecto que
 * ahora llega a 3 aporta lo de 3, no revienta.
 */
export function effectContributions(
  def: EffectDef,
  level: number,
): { stat?: string; contextValue?: string; value: number }[] {
  const lvl = Math.max(1, Math.min(Math.floor(level) || 1, def.maxLevel));
  return def.perLevel.map((row) => ({
    ...(row.stat !== undefined ? { stat: row.stat } : {}),
    ...(row.contextValue !== undefined ? { contextValue: row.contextValue } : {}),
    value: row.base + row.perLevel * lvl,
  }));
}

/** Texto de una elección: "Strength 2". */
export function formatEffect(
  pointer: EffectPointer,
  applied: { id: string; level: number },
): string {
  return `${effectName(pointer, applied.id)} ${applied.level}`;
}

/**
 * Los efectos que de verdad quedan activos, ya resueltos.
 *
 * Tres reglas, todas de datos y ninguna del motor:
 *
 *  1. Un efecto que la plantilla no define se ignora, igual que un contexto
 *     viejo: un guardado no puede romper una plantilla que cambió.
 *  2. `immunityFrom` quita de la lista al efecto anulado. Si A anula a B y los
 *     dos están elegidos, B no aporta nada.
 *  3. `exclusiveGroup` deja pasar al PRIMERO de la lista y descarta al resto.
 *     El orden de la selección es la intención del jugador; el motor no decide
 *     por él cuál gana.
 */
export function activeEffects(
  pointer: EffectPointer,
  selection: readonly EffectSelection[] | undefined,
): { def: EffectDef; level: number }[] {
  if (!selection || selection.length === 0) return [];
  const byId = new Map(pointer.definitions.map((def) => [def.id, def]));
  const chosen: { def: EffectDef; level: number }[] = [];
  const seen = new Set<string>();

  for (const applied of selection) {
    const def = byId.get(applied.id);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    chosen.push({
      def,
      level: Math.max(1, Math.min(Math.floor(applied.level) || 1, def.maxLevel)),
    });
  }

  const immune = new Set<string>();
  for (const { def } of chosen) {
    for (const id of def.immunityFrom ?? []) if (id !== def.id) immune.add(id);
  }

  const groups = new Set<string>();
  const out: { def: EffectDef; level: number }[] = [];
  for (const entry of chosen) {
    if (immune.has(entry.def.id)) continue;
    if (entry.def.exclusiveGroup) {
      if (groups.has(entry.def.exclusiveGroup)) continue;
      groups.add(entry.def.exclusiveGroup);
    }
    out.push(entry);
  }
  return out;
}

/** Problema de una selección de efectos, con código estable para pruebas. */
export interface EffectSelectionIssue {
  code: string;
  message: string;
}

/**
 * Revisa una selección del jugador contra la plantilla.
 *
 * El motor es tolerante con los datos del jugador (ignora lo que no entiende,
 * igual que hace con un contexto viejo), pero el autor y la UI necesitan saber
 * exactamente qué está mal. Por eso esto es una función aparte: informa sin
 * impedir el cálculo.
 */
export function checkEffectSelection(
  pointer: EffectPointer | null,
  selection: readonly EffectSelection[] | undefined,
): EffectSelectionIssue[] {
  if (!selection || selection.length === 0) return [];
  const issues: EffectSelectionIssue[] = [];

  if (!pointer) {
    return [
      {
        code: 'E_EFECTO_SIN_DECLARACION',
        message: 'Hay efectos seleccionados, pero la plantilla no declara extensions.effects: se ignoran.',
      },
    ];
  }

  const seen = new Set<string>();
  const groups = new Map<string, string>();

  for (const applied of selection) {
    const def = effectDefinition(pointer, applied.id);
    if (!def) {
      issues.push({
        code: 'E_EFECTO_DESCONOCIDO',
        message: `El efecto "${applied.id}" no esta declarado.`,
      });
      continue;
    }
    if (seen.has(applied.id)) {
      issues.push({
        code: 'E_EFECTO_REPETIDO',
        message: `El efecto "${applied.id}" esta seleccionado mas de una vez.`,
      });
    }
    seen.add(applied.id);

    if (
      !Number.isInteger(applied.level) ||
      applied.level < 1 ||
      applied.level > def.maxLevel
    ) {
      issues.push({
        code: 'E_EFECTO_NIVEL',
        message: `El efecto "${def.name}" esta a nivel ${applied.level}; el maximo es ${def.maxLevel}.`,
      });
    }

    if (def.exclusiveGroup) {
      const other = groups.get(def.exclusiveGroup);
      if (other) {
        issues.push({
          code: 'E_EFECTO_EXCLUSIVO',
          message: `"${other}" y "${applied.id}" son del mismo grupo exclusivo "${def.exclusiveGroup}".`,
        });
      } else {
        groups.set(def.exclusiveGroup, applied.id);
      }
    }
  }

  return issues;
}
