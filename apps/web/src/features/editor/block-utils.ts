import type { GameTemplate } from '@zenith/shared-types';

/**
 * Utilidades compartidas de los editores de bloque
 * ================================================
 * Los seis bloques que faltan repiten las mismas tres operaciones: derivar un
 * id libre, guardar una copia modificada de la plantilla y validar un nombre.
 * Estaban a punto de existir seis veces; viven aqui.
 *
 * Todas son funciones puras sobre la plantilla. Ninguna sabe de React ni de
 * estado: eso queda en cada editor, que es donde de verdad cambia algo.
 */

/** Palabras que un id no puede ser: chocarian con nombres del lenguaje. */
const RESERVED = new Set(['if', 'min', 'max', 'floor', 'ceil', 'round', 'abs', 'sqrt', 'log', 'log10', 'exp', 'pow', 'clamp']);

/**
 * Un id valido, libre y legible a partir de una raiz.
 *
 * Se numera la RAIZ y no el resultado: `ring2` y no `ring_2`, por la misma
 * razon que `suggestStatId` documenta — el guion bajo final esta reservado para
 * marcar la version porcentual de una estadistica, y ensuciarlo aqui romperia
 * la convencion que siguen las plantillas que ya existen.
 */
export function freeId(root: string, taken: readonly string[]): string {
  const clean = root
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word, index) => (index === 0 ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1).toLowerCase()))
    .join('');

  const base = !clean ? 'item' : /^[0-9]/.test(clean) ? `_${clean}` : clean;
  const candidate = RESERVED.has(base) ? `${base}Id` : base;

  if (!taken.includes(candidate)) return candidate;
  for (let n = 2; n < 1000; n++) {
    const next = `${candidate}${n}`;
    if (!taken.includes(next)) return next;
  }
  return `${candidate}${Date.now()}`;
}

/** Todos los ids que ya usa la plantilla en cualquier bloque. */
export function usedIds(template: GameTemplate): string[] {
  return [
    ...template.stats.map((s) => s.id),
    ...template.slots.map((s) => s.id),
    ...template.sets.map((s) => s.id),
    ...template.derived.map((d) => d.id),
    ...template.objectives.map((o) => o.id),
    ...template.baseProfiles.map((p) => p.id),
  ];
}

/**
 * Vacia una cadena y la quita del objeto en vez de dejarla en `''`.
 *
 * Los campos opcionales de la plantilla se declaran como `opcional`, no como
 * vacio. Un `group: ''` se guarda, viaja en el paquete exportado y no significa
 * lo mismo que no tener grupo: significa tener uno sin nombre.
 */
export const trimmed = (value: string): string | undefined => {
  const t = value.trim();
  return t ? t : undefined;
};

/** Aplica un cambio de una lista por id, dejando el resto intacto. */
export function replaceById<T extends { id: string }>(list: readonly T[], id: string, next: T): T[] {
  return list.map((entry) => (entry.id === id ? next : entry));
}

/** Quita el elemento con ese id; si el id no esta, devuelve la misma lista. */
export const removeById = <T extends { id: string }>(list: readonly T[], id: string): T[] =>
  list.filter((entry) => entry.id !== id);

/**
 * Nombre visible con respaldo, para no pintar una fila sin nombre.
 *
 * Se usa el id como respaldo y no una cadena vacia: una fila en blanco no
 * distingue "sin nombre" de "no cargó", y el autor necesita ver cual es.
 */
export const nameOr = (name: string | undefined, id: string): string =>
  name && name.trim() ? name : id;
