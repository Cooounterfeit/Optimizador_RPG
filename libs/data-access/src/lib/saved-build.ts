import type { EffectSelection, Equipment, SkillSelection } from '@zenith/shared-types';

/**
 * Builds guardadas
 * ================
 * Hasta ahora habia UNA build por personaje: la fila `equipment` con clave
 * `[gameId, profileId]`. Optimizar otra cosa borraba la anterior, y no habia
 * forma de comparar dos builds entre sesiones.
 *
 * GO separa tres cosas y aqui se copia la separacion, porque el modelo de datos
 * es lo que decide que se puede hacer despues:
 *
 *  - lo EQUIPADO es el estado del personaje (tabla `equipment`, ya existente);
 *  - una BUILD guardada es una FOTO con nombre: no cambia hasta que se equipa;
 *  - el resultado de una busqueda no es una build hasta que se guarda.
 *
 * Una build guarda las ranuras por id de pieza, no las piezas: si el jugador
 * edita un artefacto, la build ve la version nueva. Guardar copias convertiria
 * el inventario en dos verdades.
 */

export interface SavedBuild {
  /** Id estable, generado al guardar. */
  id: string;
  gameId: string;
  /** Personaje al que pertenece. */
  profileId: string;
  name: string;
  /** Para que sirve, opcional. */
  description: string;
  /** Ranura -> id de pieza. */
  slots: Equipment;
  /**
   * Objetivo y contexto con los que se genero, si vino de una busqueda.
   *
   * Se guardan para poder decir "esta build daba 49.741 con este enemigo" sin
   * recalcular a ciegas con el contexto actual, que puede haber cambiado.
   */
  objectiveId?: string;
  context?: Record<string, number>;
  /** Talentos, que cambian el numero igual que un artefacto. */
  skills?: SkillSelection;
  /**
   * Efectos activos con los que se calculo (pociones, buffs).
   *
   * Se guardan igual que `context`: la build tiene que volver a dar el mismo
   * numero aunque el jugador cambie de pocion despues.
   */
  effects?: EffectSelection[];
  /** Valor del objetivo cuando se guardo. */
  score?: number;
  createdAt: number;
  updatedAt: number;
}

/** Lo que hace falta para crear una; el id y las fechas los pone el repositorio. */
export type NewSavedBuild = Omit<SavedBuild, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * Nombre libre para una build nueva.
 *
 * Se numera en vez de repetir "Build": dos tarjetas llamadas "Build" en la misma
 * lista no se distinguen, y renombrar es opcional. Se compara sin distinguir
 * mayusculas porque "build 2" y "Build 2" son el mismo nombre para el jugador.
 */
export function nextBuildName(existing: readonly SavedBuild[]): string {
  const usados = new Set(existing.map((b) => b.name.trim().toLocaleLowerCase()));
  for (let n = 1; ; n += 1) {
    const nombre = `Build ${n}`;
    if (!usados.has(nombre.toLocaleLowerCase())) return nombre;
  }
}

/** Valida lo minimo antes de guardar. Devuelve el problema o `null`. */
export function buildProblem(build: NewSavedBuild): string | null {
  if (!build.profileId) return 'A build needs a character.';
  if (!build.name.trim()) return 'A build needs a name.';
  if (Object.keys(build.slots).length === 0) return 'A build needs at least one item.';
  return null;
}

/**
 * ¿Se puede equipar esta build tal cual?
 *
 * Con piezas que ya no existen, equipar dejaria ranuras apuntando a la nada. Se
 * devuelve la build LIMPIA en vez de rechazarla: es mejor equipar las cuatro
 * piezas que sobreviven que no equipar nada.
 */
export function equipable(
  build: SavedBuild,
  known: ReadonlySet<string>,
): { slots: Equipment; missing: number } {
  const slots: Equipment = {};
  let missing = 0;
  for (const [slotId, itemId] of Object.entries(build.slots)) {
    if (!itemId) continue;
    if (known.has(itemId)) slots[slotId] = itemId;
    else missing += 1;
  }
  return { slots, missing };
}
