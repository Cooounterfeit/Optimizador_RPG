/**
 * Equipos guardados
 * =================
 * Hasta ahora la seleccion de aliados era un `useState` en `OptimizerPage`: se
 * marcaba el equipo, se cerraba la pestaña y se perdia. Un jugador que usa el
 * mismo equipo en diez busquedas lo volvia a montar diez veces.
 *
 * El modelo es pequeno a proposito. Un equipo NO guarda las builds de sus
 * aliados: esas viven en `equipment` y son del personaje, no del equipo. Si se
 * copiaran aqui, vestir a un aliado en un equipo no lo vestiria en otro y el
 * jugador tendria dos verdades sobre que lleva puesto.
 *
 * Por eso `allyIds` es solo QUIEN esta en el equipo. El valor de su buff sale de
 * su build actual, que es la unica que existe.
 */
export interface Team {
  /** Id estable, generado al guardar. */
  id: string;
  gameId: string;
  /** El personaje que se optimiza. Un equipo pertenece a un lider. */
  profileId: string;
  name: string;
  /**
   * Los aliados ELEGIDOS, por id de perfil.
   *
   * Estar en el juego no es estar en el equipo: un aliado con build pero sin
   * marcar no aporta. Se guardan solo los marcados.
   */
  allyIds: string[];
  createdAt: number;
  updatedAt: number;
}

/** Lo que hace falta para crear uno; el id y las fechas los pone el repositorio. */
export type NewTeam = Omit<Team, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * Nombre libre para un equipo nuevo.
 *
 * Se numera en vez de repetir "Team": dos tarjetas llamadas "Team" en la misma
 * lista no se distinguen. Se compara sin distinguir mayusculas porque "team 2" y
 * "Team 2" son el mismo nombre para el jugador.
 */
export function nextTeamName(existing: readonly Team[]): string {
  const usados = new Set(existing.map((t) => t.name.trim().toLocaleLowerCase()));
  for (let n = 1; ; n += 1) {
    const nombre = `Team ${n}`;
    if (!usados.has(nombre.toLocaleLowerCase())) return nombre;
  }
}

/**
 * Valida lo minimo antes de guardar. Devuelve el problema o `null`.
 *
 * `allyIds` VACIO es valido: un equipo con solo el lider existe y sirve (es el
 * estado por defecto de cualquier personaje). Lo que no vale es un equipo sin
 * lider o sin nombre.
 */
export function teamProblem(team: NewTeam): string | null {
  if (!team.profileId) return 'A team needs a character.';
  if (!team.name.trim()) return 'A team needs a name.';
  if (team.allyIds.some((id) => !id)) return 'A team cannot contain an empty ally.';
  return null;
}

/**
 * Quita repetidos conservando el orden.
 *
 * El limite de aliados lo decide la plantilla (`team.maxSize`) y se aplica al
 * marcar en la interfaz; aqui solo se garantiza que no haya dos veces el mismo
 * id, que es un error de datos, no una decision del jugador.
 */
export function uniqueAllies(ids: readonly string[]): string[] {
  return [...new Set(ids.filter(Boolean))];
}
