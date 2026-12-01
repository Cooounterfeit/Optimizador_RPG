import type { GameTemplate, ObjectiveDef } from '@zenith/shared-types';

/**
 * Objetivos que puede usar un personaje.
 *
 * Un objetivo sin `scope` es global: lo ven todos. Uno con `scope` solo aparece
 * para los perfiles que lista. Sin `scope.profiles` el objetivo esta limitado
 * pero no dice a quien, asi que no se ofrece a nadie (una lista vacia es un
 * objetivo mal declarado, no un comodin).
 *
 * La funcion devuelve SIEMPRE al menos un objetivo si la plantilla declara
 * alguno: el motor necesita uno para calcular, y un desplegable vacio deja la
 * pantalla sin nada que elegir. Si el filtro no deja ninguno, se usa la lista
 * global de la plantilla tal cual.
 *
 * Es pura a proposito: la usan la barra, la hoja de setup y la pagina, y tres
 * copias de esta regla acabarian divergiendo.
 */
export function objectivesFor(
  template: Pick<GameTemplate, 'objectives'>,
  profileId: string | undefined,
): ObjectiveDef[] {
  const todos = template.objectives ?? [];
  const disponibles = todos.filter((objective) => {
    const perfiles = objective.scope?.profiles;
    if (!perfiles) return true;
    if (!profileId) return false;
    return perfiles.includes(profileId);
  });

  return disponibles.length > 0 ? disponibles : todos;
}

/**
 * Objetivo efectivo para la interfaz.
 *
 * Si el elegido sigue disponible se respeta; si dejo de estarlo (se cambio de
 * personaje), se cae al primero de la lista filtrada. Devolver uno de otra
 * lista seria calcular con un objetivo que la pantalla no muestra.
 */
export function resolveObjective(
  template: Pick<GameTemplate, 'objectives'>,
  profileId: string | undefined,
  chosenId: string,
): ObjectiveDef | undefined {
  const lista = objectivesFor(template, profileId);
  return lista.find((objective) => objective.id === chosenId) ?? lista[0];
}
