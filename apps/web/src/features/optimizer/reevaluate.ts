import { evaluar, solve } from '@zenith/core-engine';
import type {
  BuildResult,
  Equipment,
  GameTemplate,
  Item,
  SolveRequest,
} from '@zenith/shared-types';

/** Igualdad de contexto por claves presentes en cualquiera de los dos. */
export function sameContext(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined,
): boolean {
  const aa = a ?? {};
  const bb = b ?? {};
  const keys = new Set([...Object.keys(aa), ...Object.keys(bb)]);
  for (const key of keys) {
    if (Math.abs((aa[key] ?? 0) - (bb[key] ?? 0)) > 1e-9) return false;
  }
  return true;
}

function equipmentOf(template: GameTemplate, build: BuildResult): Equipment {
  const eq: Equipment = {};
  template.slots.forEach((slot, index) => {
    eq[slot.id] = build.itemIds[index] ?? '';
  });
  return eq;
}

/**
 * Valor de TODOS los objetivos de la plantilla para una build concreta, con el
 * contexto actual. Es lo que alimenta el panel de dano por golpe de la ficha.
 */
export function evaluateObjectives(
  request: SolveRequest,
  context: Record<string, number> | undefined,
  build: BuildResult,
): Record<string, number> {
  const t = request.template;
  const eq = equipmentOf(t, build);

  /**
   * `evaluar` corre un solve por CADA objetivo de la plantilla. En Genshin son
   * ~100 y al abrir una ficha se congelaba varios segundos. Solo se piden los
   * objetivos que pintan los reportes de la interfaz, y solo con las piezas de
   * la build (el resto del inventario no participa).
   */
  const wanted = new Set((t.ui?.reports ?? []).flatMap((report) => report.objectives));
  const tpl: GameTemplate =
    wanted.size === 0 || wanted.size === t.objectives.length
      ? t
      : { ...t, objectives: t.objectives.filter((objective) => wanted.has(objective.id)) };
  const usedIds = new Set(Object.values(eq));
  const items = request.items.filter((item) => usedIds.has(item.id));

  const r = evaluar(tpl, items, eq, request.profileId, request.skills ?? {}, {
    ...(request.talentValues ? { talentValues: request.talentValues } : {}),
    ...(context ? { context } : {}),
    ...(request.effects && request.effects.length > 0 ? { effects: request.effects } : {}),
  });
  return typeof r === 'string' ? {} : r.objetivos;
}

/**
 * Reevalua las builds ensenadas con OTRO contexto, sin repetir la busqueda.
 *
 * Es lo que permite ver cuanto daria la misma build con critico, sin critico o
 * con critico promedio: el motor vuelve a calcular la puntuacion y las stats de
 * cada build fija con el contexto nuevo. No cambia que builds hay ni su orden
 * —eso es el resultado de la busqueda— solo sus numeros.
 *
 * La evaluacion es la misma que hace `evaluar`: se clona cada pieza con un id
 * unico por ranura y se quitan requisitos y presupuestos, porque aqui no se
 * busca nada, se puntua una composicion ya decidida.
 */
export function reevaluateBuilds(
  request: SolveRequest,
  context: Record<string, number> | undefined,
  builds: readonly BuildResult[],
): BuildResult[] {
  const t = request.template;
  const byId = new Map(request.items.map((item) => [item.id, item]));

  return builds.map((build) => {
    const eq = equipmentOf(t, build);
    const tpl: GameTemplate = {
      ...t,
      budgets: [],
      slots: t.slots.map((slot) => ({ ...slot, optional: !byId.get(eq[slot.id] ?? '') })),
    };
    const pieces: Item[] = [];
    for (const slot of t.slots) {
      const it = byId.get(eq[slot.id] ?? '');
      if (it) {
        pieces.push({
          ...it,
          id: `${it.id}@${slot.id}`,
          slot: slot.id,
          slots: undefined,
          exclusiveGroup: undefined,
          requires: undefined,
        });
      }
    }
    if (pieces.length === 0) return build;

    const r = solve(
      {
        template: tpl,
        items: pieces,
        profileId: request.profileId,
        objectiveId: request.objectiveId,
        constraints: [],
        topN: 1,
        ...(request.skills ? { skills: request.skills } : {}),
        ...(context ? { context } : {}),
        ...(request.talentValues ? { talentValues: request.talentValues } : {}),
        ...(request.effects && request.effects.length > 0 ? { effects: request.effects } : {}),
      },
      { deadlineMs: 2000 },
    );
    const next = r.builds[0];
    if (!next) return build;

    return {
      ...build,
      score: next.score,
      finalStats: next.finalStats,
      derivedStats: next.derivedStats,
      activeSets: next.activeSets,
    };
  });
}
