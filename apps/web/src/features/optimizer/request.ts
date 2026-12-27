import { conBase, currentLevel, sanitizeSelection, withSkillBudget } from '@zenith/core-engine';
import { slotsWithGroups } from '@zenith/shared-types';
import type {
  Constraint,
  EffectSelection,
  GameTemplate,
  Item,
  SkillSelection,
  SolveRequest,
} from '@zenith/shared-types';

interface BuildSolveRequestInput {
  template: GameTemplate;
  profileId: string;
  /** Base efectiva del perfil (con los niveles subidos), no la de la plantilla. */
  profileBase: Record<string, number>;
  items: Item[];
  objectiveId: string;
  constraints: Constraint[];
  skills: SkillSelection;
  topN?: number;
  /**
   * Valores del contexto elegidos por el jugador: enemigo, modo de critico,
   * nivel de talento, interruptores. Las claves son ids sin prefijo.
   *
   * Se pasa tal cual y el motor aplica los valores por defecto de lo que falte:
   * aqui no se completa nada, porque hacerlo en dos sitios acabaria en dos
   * opiniones distintas sobre cual es el defecto.
   */
  context?: Record<string, number>;
  /**
   * Piezas permitidas en UNA ranura. Es como el jugador fija su arma, o elige
   * entre un puñado de ellas, sin tocar el inventario.
   *
   * Viaja como `slotRestriction`, el mismo mecanismo que usa el reparto entre
   * hilos: es exacto, ya esta probado, y no anade un concepto nuevo al motor.
   */
  slotRestriction?: { slotId: string; ids: string[] };
  /**
   * Principal fijado por ranura: `{ slotId: statId }`.
   *
   * Es lo que el jugador elige en el panel ("corona de critico") y lo que el
   * motor usa para descartar piezas antes de buscar. No toca el inventario: solo
   * limita lo que esta busqueda considera.
   */
  mainStatPin?: Record<string, string | string[]>;
  /**
   * Buffs del equipo ya resueltos, con prefijo (`ctx_party_all_*`...).
   *
   * Se calculan fuera, con `teamContext`, porque necesitan la build de cada
   * aliado y este modulo no sabe de inventarios. Llegan como constantes: el
   * motor no distingue un buff de equipo de un valor del contexto.
   */
  partyContext?: Record<string, number>;
  /**
   * Pociones, buffs y auras activos, con su nivel.
   *
   * Se pasa tal cual: el motor los resuelve a `stats`/`context` antes de buscar.
   * Lo que la plantilla no declare se ignora, igual que un contexto viejo.
   */
  effects?: EffectSelection[];
  /**
   * Valores del dataset del personaje, ya resueltos por ruta.
   *
   * Los objetivos que declaran `context.values[].from` los necesitan: sin esto
   * caen a su `default`, que es 0, y el objetivo de dano daria cero. La app los
   * arma con `talentsOf` a partir del dataset descargado.
   */
  talentValues?: Record<string, number[]>;
}

/**
 * Peticion al motor con el estado completo del jugador. La usan la busqueda, la
 * evaluacion de la build actual y la hoja de personaje: si cada pantalla armara
 * la suya, lo que se ve y lo que se calcula podrian separarse.
 */
export function buildSolveRequest({
  template,
  profileId,
  profileBase,
  items,
  objectiveId,
  constraints,
  skills,
  topN = 3,
  context,
  slotRestriction,
  mainStatPin,
  partyContext,
  effects,
  talentValues,
}: BuildSolveRequestInput): SolveRequest | null {
  const objective =
    template.objectives.find((entry) => entry.id === objectiveId) ?? template.objectives[0];
  if (!objective) return null;

  // Se guarda el nivel; los puntos del arbol se derivan aqui, con la base
  // efectiva del perfil. Asi la validacion y el motor ven el mismo presupuesto
  // que muestra la UI, y una plantilla sin campos derivados no cambia.
  const effectiveTemplate = conBase(template, profileId, profileBase);
  const profile = effectiveTemplate.baseProfiles.find((entry) => entry.id === profileId);
  const withBudget = withSkillBudget(
    effectiveTemplate,
    profile ? currentLevel(effectiveTemplate, profile) : null,
  );

  /**
   * Contexto del jugador + buffs del equipo.
   *
   * Los buffs se resuelven ANTES y llegan como constantes: el motor no sabe que
   * hay aliados, solo ve `ctx_party_*`. Eso mantiene la busqueda igual de rapida
   * y evita ciclos entre personajes.
   *
   * El jugador manda: si fijo a mano un valor de equipo, su eleccion gana sobre
   * el calculado. Es la misma regla que ya usa el contexto de la particion.
   */
  const merged = { ...(partyContext ?? {}), ...(context ?? {}) };
  /**
   * Ranuras efectivas: las fijas mas las de los slotGroups, tantas como diga el
   * contexto. Asi la busqueda nunca combina mas accesorios de los que la
   * dificultad permite.
   */
  const conRanuras = { ...withBudget, slots: slotsWithGroups(withBudget, merged) };

  return {
    template: conRanuras,
    items,
    profileId,
    objectiveId: objective.id,
    constraints,
    topN,
    skills: sanitizeSelection(withBudget, skills),
    ...(Object.keys(merged).length ? { context: merged } : {}),
    ...(effects && effects.length ? { effects } : {}),
    ...(slotRestriction && slotRestriction.ids.length ? { slotRestriction } : {}),
    ...(mainStatPin && Object.keys(mainStatPin).length ? { mainStatPin } : {}),
    ...(talentValues && Object.keys(talentValues).length ? { talentValues } : {}),
  };
}
