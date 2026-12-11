/**
 * Los stats base de un perfil, siempre como objeto.
 *
 * POR QUE EXISTE
 * --------------
 * `base` es OPCIONAL en el esquema, y eso es correcto: la plantilla es
 * configuracion y los numeros viven en el dataset, que se hidrata al cargar. Un
 * perfil recien escrito a mano no tiene `base` hasta que se hidrata.
 *
 * Pero el resto del codigo lo leia como si siempre estuviera (`p.base.hp`), y
 * TypeScript lo marcaba en ~45 sitios: o se ponian `!` por todas partes, o se
 * ensuciaba cada llamada con `?? {}`. Este helper centraliza la respuesta "un
 * perfil sin base tiene cero stats", que es la verdad: sin hidratar no hay
 * numeros que leer, y recorrer un objeto vacio es lo mismo que no recorrerlo.
 *
 * LO QUE NO RESUELVE
 * ------------------
 * No hidrata. Un perfil sin `base` sigue dando 0 hasta que `hidratarPerfiles` lo
 * rellene. Esto evita el `undefined`, no el vacio: son dos fallos distintos y
 * aqui solo se arregla el primero, que es el ruidoso, para que el segundo se vea.
 *
 * Vive en `shared-types` y no en `core-engine` porque lo necesitan los dos: el
 * motor, la app y el editor. Un helper duplicado en cada lib es como acaban
 * divergiendo dos definiciones de "lo mismo".
 */

/** Lo minimo que hay que tener para leer un `base`: un perfil o nada. */
export interface ConBase {
  base?: Record<string, number>;
}

/** Los stats base, siempre un objeto. Un perfil sin `base` da `{}`. */
export function baseOf(perfil: ConBase | undefined | null): Record<string, number> {
  return perfil?.base ?? {};
}

/** Una clave concreta de los stats base, o 0 si no existe o no es un numero. */
export function baseValue(perfil: ConBase | undefined | null, clave: string): number {
  const v = perfil?.base?.[clave];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
