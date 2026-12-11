import { z } from 'zod';

/**
 * Contexto del juego
 * ==================
 * Numeros que son FIJOS durante una busqueda pero no son estadisticas y no
 * pertenecen al personaje: el nivel del enemigo, su resistencia, el modo de
 * critico, el nivel de un talento, si el escudo esta activo.
 *
 * Por que hace falta un bloque aparte. Una estadistica se ACUMULA entre piezas,
 * y el perfil base es fijo pero es DEL PERSONAJE. Todo lo que no encaja en
 * ninguno de los dos no tenia sitio, y acababa metido en el perfil: cambiar de
 * enemigo obligaba a cambiar de personaje. Eso es lo que arregla este bloque.
 *
 * Por que no toca el motor. El motor ya maneja valores fijos con dos prefijos
 * (`base_` y `skill_`, ver `optimizer.ts`). El contexto es el mismo canal con
 * otro nombre, asi que entra sin cambiar una linea del buscador ni de la poda:
 * un valor de rango [v, v] no anade dimensiones y `if(cond_x, a, b)` resuelve a
 * una rama concreta, que es lo que conserva la cota rapida por esquina.
 */

/**
 * De donde sale el valor de un contexto, cuando no es fijo.
 *
 * POR QUE EXISTE
 * --------------
 * Un multiplicador de talento depende del personaje: el ataque cargado de uno da
 * 0.742 y el de otro 0.618. Antes no habia forma de decirlo, asi que la
 * plantilla lo cableaba con `if(nivel == 0, 230.4, ...)`: una tabla con los
 * numeros de UN personaje aplicada a todos los demas, en silencio.
 *
 * `from` declara que parametro del dataset del personaje alimenta esa variable.
 * La plantilla queda diciendo COMO se calcula; el valor viene del dato.
 *
 * Es opcional y aditivo: sin `from`, el contexto se resuelve como siempre, con
 * su `default`. Una plantilla que no lo use no cambia de comportamiento.
 */
export const ContextSourceSchema = z.object({
  /** Id del dataset declarado en `template.datasets` (p. ej. `talents`). */
  dataset: z.string().min(1),
  /**
   * Ruta del parametro dentro del dataset del personaje, con puntos:
   * `normal.charged.dmg`. El motor la usa como clave en los valores resueltos.
   */
  path: z.string().min(1),
});

export type ContextSource = z.infer<typeof ContextSourceSchema>;

/** Un valor del contexto: un numero con rango y, si se quiere, opciones con nombre. */
export const ContextValueSchema = z.object({
  label: z.string().min(1),
  default: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
  /**
   * Opciones con nombre. El valor sigue siendo numerico: es lo que permite
   * escribir `if(crit_mode == 2, ...)` sin que el motor sepa que significa.
   */
  options: z
    .array(z.object({ label: z.string().min(1), value: z.number() }))
    .optional(),
  /**
   * Si viene, el valor sale del dataset del personaje y `default` solo se usa
   * cuando el dataset no trae ese parametro.
   */
  from: ContextSourceSchema.optional(),
});

export type ContextValue = z.infer<typeof ContextValueSchema>;

/** Un interruptor: 0 o 1. Se separa de `values` porque la UI lo pinta distinto. */
export const ConditionalSchema = z.object({
  label: z.string().min(1),
  default: z.number().min(0).max(1),
});

export type Conditional = z.infer<typeof ConditionalSchema>;

export const ContextDefSchema = z.object({
  values: z.record(z.string(), ContextValueSchema).default({}),
  conditionals: z.record(z.string(), ConditionalSchema).default({}),
});

export type ContextDef = z.infer<typeof ContextDefSchema>;

/** Nombre con el que una formula ve un valor del contexto. */
export const ctxVar = (id: string): string => `ctx_${id}`;

/** Nombre con el que una formula ve un condicional. */
export const condVar = (id: string): string => `cond_${id}`;

/**
 * Los ids de contexto no llevan prefijo en el dato, pero si en la formula.
 * Una formula que escriba `ctx_nivel` busca `values.nivel`, y esto lo deja
 * explicito en vez de repartido por tres sitios.
 */
export const isContextVar = (name: string): boolean =>
  name.startsWith('ctx_') || name.startsWith('cond_');

/** Todos los nombres que el contexto expone a las formulas. */
export function contextVariables(def: ContextDef | undefined): string[] {
  if (!def) return [];
  return [
    ...Object.keys(def.values ?? {}).map(ctxVar),
    ...Object.keys(def.conditionals ?? {}).map(condVar),
  ];
}

/** Valor por defecto de cada nombre, ya con su prefijo. */
export function contextDefaults(def: ContextDef | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!def) return out;
  for (const [id, value] of Object.entries(def.values ?? {})) out[ctxVar(id)] = value.default;
  for (const [id, value] of Object.entries(def.conditionals ?? {})) out[condVar(id)] = value.default;
  return out;
}

/**
 * Recorta un valor a su rango declarado.
 *
 * Se recorta y no se rechaza a proposito: un contexto fuera de rango suele
 * venir de un guardado viejo o de un enemigo que ya no existe, y romper la
 * busqueda entera por eso seria peor que usar el extremo mas cercano.
 */
export function clampContextValue(value: ContextValue, raw: number): number {
  if (!Number.isFinite(raw)) return value.default;
  const min = value.min ?? Number.NEGATIVE_INFINITY;
  const max = value.max ?? Number.POSITIVE_INFINITY;
  return Math.min(Math.max(raw, min), max);
}
