import { baseOf, contextVariables } from '@zenith/shared-types';
import type { GameTemplate } from '@zenith/shared-types';

/**
 * Nombres que una formula puede usar en esta plantilla
 * ===================================================
 * Es la unica fuente de verdad para responder "¿esta variable existe?", y la
 * usan el editor de objetivos y el de valores intermedios. Tenerla dos veces
 * garantizaba que un dia dijeran cosas distintas.
 *
 * Se construye a partir de lo que el motor expone de verdad
 * (`optimizer.ts:215-234`), no de lo que parece razonable:
 *
 *  - El id de cada estadistica es la variable de su total acumulado.
 *  - `base_<stat>` es su valor de partida.
 *  - Cada derivado es una variable por si mismo.
 *  - `base_<clave>` para toda clave del perfil que no sea estadistica: ahi
 *    viven el nivel, el tipo de arma y demas marcas que el autor declara.
 *  - `skill_<id>` por cada nodo de habilidad.
 *  - `ctx_<id>` y `cond_<id>` cuando la plantilla declara contexto.
 *
 * Las funciones del lenguaje (`min`, `max`, `clamp`…) no entran: `parseFormula`
 * ya las rechaza como variables con un mensaje propio.
 */
export function knownVariables(template: GameTemplate): Set<string> {
  const names = new Set<string>();

  for (const stat of template.stats) {
    names.add(stat.id);
    names.add(`base_${stat.id}`);
  }

  for (const derived of template.derived) names.add(derived.id);

  for (const profile of template.baseProfiles) {
    for (const key of Object.keys(baseOf(profile))) names.add(`base_${key}`);
  }

  for (const tree of template.skillTrees ?? []) {
    for (const node of tree.nodes) names.add(`skill_${node.id}`);
  }

  // Contexto: `ctx_<id>` y `cond_<id>`. Sale de la misma funcion que usa el
  // motor, para que el editor y el buscador no opinen distinto sobre que existe.
  for (const name of contextVariables(template.context)) names.add(name);

  return names;
}
