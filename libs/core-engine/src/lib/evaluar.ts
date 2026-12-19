/**
 * Evalua un equipo concreto con el motor (solve + explainBuild), para la hoja
 * de personaje y la evolucion por nivel. Mismos numeros que el optimizador.
 */
import type { EffectSelection, GameTemplate, Item, SkillSelection } from '@zenith/shared-types'
import { baseOf } from './base.js'
import { explainBuild, solve } from './optimizer.js'
import type { Equipment } from '@zenith/shared-types'

export interface Evaluacion {
  /** Estadisticas finales (base + equipo + conjuntos + habilidades). */
  finalStats: Record<string, number>
  /** Todas las variables: estadisticas, base_*, derivados, skill_*. */
  vars: Map<string, number>
  /** Valor de cada objetivo. */
  objetivos: Record<string, number>
  conjuntos: { name: string; pieces: number; tiers: string[] }[]
}

/** Evalua un equipo concreto con el motor. Cada ranura lleva su pieza o va vacia. */
export function evaluar(
  t: GameTemplate,
  items: Item[],
  eq: Equipment,
  profileId: string,
  skills: SkillSelection,
  /**
   * Talentos, contexto y efectos con los que se esta mirando la build.
   *
   * Los talentos HACEN FALTA: un objetivo que declara `context.values[].from`
   * resuelve su multiplicador con `talentValues`; sin ellos cae a su `default`,
   * que es 0, y el golpe sale 0 sin ningun error. El contexto y los efectos
   * comparten el motivo: "Mi build" tiene que dar el mismo numero que la
   * busqueda, que es la unica forma de comparar dos builds. Sin nada de esto se
   * evalua exactamente como antes.
   */
  extra: {
    talentValues?: Record<string, number[]>;
    context?: Record<string, number>;
    effects?: EffectSelection[];
    /**
     * Objetivos a puntuar. Sin esto se puntuan TODOS y `evaluar` corre un solve
     * por cada uno: en Genshin son ~100 y bloquear el hilo varios segundos. La
     * pagina del optimizador solo necesita el objetivo de la corrida.
     */
    objectiveIds?: string[];
  } = {},
): Evaluacion | string {
  const byId = new Map(items.map((i) => [i.id, i]))
  // Cada pieza solo puede ir en la ranura donde el jugador la puso; las ranuras sin
  // pieza se vuelven opcionales. Sin presupuestos ni requisitos: la hoja muestra lo
  // que hay puesto (los requisitos se avisan aparte).
  const tpl: GameTemplate = { ...t, budgets: [], slots: t.slots.map((s) => ({ ...s, optional: !byId.get(eq[s.id] ?? '') })) }
  const piezas: Item[] = []
  for (const s of t.slots) {
    const it = byId.get(eq[s.id] ?? '')
    if (it) piezas.push({ ...it, id: `${it.id}@${s.id}`, slot: s.id, slots: undefined, exclusiveGroup: undefined, requires: undefined })
  }
  try {
    const objetivos: Record<string, number> = {}
    let primera: ReturnType<typeof solve>['builds'][number] | undefined
    const pedidos = extra.objectiveIds
      ? t.objectives.filter((o) => extra.objectiveIds!.includes(o.id))
      : []
    const lista = pedidos.length > 0 ? pedidos : t.objectives
    for (const o of lista) {
      const r = solve(
        {
          template: tpl,
          items: piezas,
          profileId,
          objectiveId: o.id,
          constraints: [],
          topN: 1,
          skills,
          ...(extra.context ? { context: extra.context } : {}),
          ...(extra.talentValues ? { talentValues: extra.talentValues } : {}),
          ...(extra.effects && extra.effects.length > 0 ? { effects: extra.effects } : {}),
        },
        { deadlineMs: 2000 },
      )
      const b = r.builds[0]
      if (!b) continue
      objetivos[o.id] = b.score
      primera ??= b
    }
    if (!primera) return 'No se pudo evaluar este equipo.'
    /**
     * EL CONTEXTO VIAJA HASTA `explainBuild`, NO SOLO HASTA `solve`.
     *
     * `solve` lo recibia y el objetivo salia bien, pero las `vars` se calculaban sin
     * el: `totalAtk` valia 1417,16 (sin el 4-piece de Tenacity) mientras el golpe de
     * al lado ya llevaba el +20 %. La hoja de personaje ensenaba un ATK y el dano se
     * habia hecho con otro.
     *
     * Medido con Zhongli: cond_tenacityBuff daba 0 con `tenacityBuff: 1` pasado.
     */
    const vars = explainBuild(
      tpl,
      profileId,
      lista[0].id,
      primera.finalStats,
      skills,
      extra.context,
      extra.talentValues,
      extra.effects,
    )
    return { finalStats: primera.finalStats, vars, objetivos, conjuntos: primera.activeSets }
  } catch (e) {
    return (e as Error).message
  }
}

export const conDelta = (t: GameTemplate, profileId: string, delta: Record<string, number>): GameTemplate => ({
  ...t,
  baseProfiles: t.baseProfiles.map((p) => (p.id !== profileId ? p : {
    ...p, base: Object.fromEntries(Object.entries(baseOf(p)).map(([k, v]) => [k, v + (delta[k] ?? 0)])),
  })),
})

/** La plantilla con los valores base de un perfil reemplazados (perfil proyectado o historico). */
export const conBase = (t: GameTemplate, profileId: string, base: Record<string, number>): GameTemplate => ({
  ...t,
  baseProfiles: t.baseProfiles.map((p) => (p.id !== profileId ? p : { ...p, base: { ...base } })),
})

/**
 * Puntaje de un objetivo con el equipo puesto, en funcion de los valores base
 * del perfil. Para repartir puntos de nivel: el equipo se resuelve una vez y
 * despues solo se recalculan las formulas con cada reparto candidato.
 */
export function scorer(
  t: GameTemplate, items: Item[], eq: Equipment, profileId: string, skills: SkillSelection, objectiveId: string,
  extra: {
    talentValues?: Record<string, number[]>;
    context?: Record<string, number>;
    effects?: EffectSelection[];
  } = {},
): ((base: Record<string, number>) => number) | null {
  const e = evaluar(t, items, eq, profileId, skills, extra)
  if (typeof e === 'string') return null
  const p0 = t.baseProfiles.find((p) => p.id === profileId)
  if (!p0) return null
  const statIds = new Set(t.stats.map((s) => s.id))
  return (base) => {
    // Si un atributo es tambien una estadistica, su valor final se mueve con la base.
    const fin = { ...e.finalStats }
    for (const k of Object.keys(base)) if (statIds.has(k)) fin[k] = (fin[k] ?? 0) + (base[k] - (baseOf(p0)[k] ?? 0))
    const v = explainBuild(
      conBase(t, profileId, base),
      profileId,
      objectiveId,
      fin,
      skills,
      extra.context,
      extra.talentValues,
      extra.effects,
    ).get(objectiveId)
    return v === undefined || !Number.isFinite(v) ? -Infinity : v
  }
}
