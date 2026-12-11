/**
 * Resolvedor de modificadores
 * ===========================
 * Convierte lo que el jugador ELIGIO (un encantamiento con su rango) en lo que
 * el motor sabe sumar (estadisticas). Es el unico puente entre la procedencia y
 * el calculo, y va ANTES del branch and bound: el solver nunca aprende que
 * existe un modificador, ve una pieza con `stats` ya resueltos.
 *
 * Por eso no hay que tocar cotas, dominancia ni `materializar`: todo sigue
 * entrando por el mismo canal (`Item.stats`) que una pieza normal.
 *
 * La resolucion es pura y no muta la entrada. Si la plantilla no declara
 * `extensions.modifiers`, no se hace nada y se devuelve la MISMA referencia: es
 * lo que garantiza que un juego sin modificadores calcule exactamente igual
 * que antes de que existiera este modulo.
 */

import {
  activeEffects,
  effectContributions,
  effectPointer,
  modifierPointer,
  withEffectContext,
  type Item,
  type ModifierPointer,
  type SolveRequest,
} from '@zenith/shared-types'

/**
 * Copias ya resueltas, por identidad.
 *
 * Resolver dos veces la misma pieza sumaria el bono dos veces. En vez de
 * escribir una marca dentro del item —que viajaria al exportar y ensuciaria el
 * contrato—, se recuerda el objeto resultante: `solve` llama a `prepareRequest`
 * una sola vez, pero un llamador puede resolver y luego pedir una busqueda.
 */
const resolved = new WeakSet<Item>()

/**
 * Aplica `Item.modifiers` sobre `Item.stats`.
 *
 * - `rank` se recorta a `[1, maxRank]`: una pieza importada con un rango de otra
 *   version del juego no puede aportar mas de lo que la plantilla declara.
 * - Un modificador que la plantilla no define se ignora (el validador ya lo
 *   delata). Ignorar, y no reventar, mantiene usable un inventario viejo.
 * - `modifiers` se conserva: es la procedencia, y la UI la muestra.
 */
export function resolveModifiers(items: Item[], pointer: ModifierPointer): Item[] {
  const defs = new Map(pointer.definitions.map((def) => [def.id, def]))
  let changed = false

  const out = items.map((item) => {
    if (resolved.has(item)) return item
    const applied = item.modifiers ?? []
    if (applied.length === 0) return item

    const bonus: Record<string, number> = {}
    for (const { id, rank } of applied) {
      const def = defs.get(id)
      if (!def) continue
      const r = Math.max(1, Math.min(Math.floor(rank), def.maxRank))
      for (const [stat, perRank] of Object.entries(def.effectsPerRank)) {
        bonus[stat] = (bonus[stat] ?? 0) + perRank * r
      }
    }
    if (Object.keys(bonus).length === 0) return item

    changed = true
    const stats = { ...item.stats }
    for (const [stat, value] of Object.entries(bonus)) {
      stats[stat] = (stats[stat] ?? 0) + value
    }
    const next: Item = { ...item, stats }
    resolved.add(next)
    return next
  })

  return changed ? out : items
}

/** Ranura y pieza sinteticas que llevan los efectos temporales. */
export const EFFECT_SLOT = '__effects'

/**
 * Aplica los efectos elegidos sobre la peticion.
 *
 * Los efectos NO son un concepto del motor: se convierten en lo que el motor ya
 * sabe leer, igual que las habilidades.
 *
 *  - Una fila `stat` suma en una pieza fija `__effects`, en una ranura extra que
 *    solo la admite a ella. Entra en las cotas, la dominancia y los requisitos
 *    sin tocar una linea del buscador.
 *  - Una fila `contextValue` escribe el valor en el contexto de la busqueda. Las
 *    claves que el efecto `declares` se fusionan en `template.context` para que
 *    las formulas puedan compilar `ctx_<id>`.
 *
 * Devuelve la MISMA peticion cuando no hay efectos ni `declares`: un juego sin
 * efectos calcula exactamente igual que antes.
 */
export function applyEffects(req: SolveRequest): SolveRequest {
  const pointer = effectPointer(req.template)
  if (!pointer) return req

  const declares = pointer.definitions.some((def) => (def.declares?.length ?? 0) > 0)
  const active = activeEffects(pointer, req.effects)
  if (active.length === 0 && !declares) return req

  const template = declares ? withEffectContext(req.template) : req.template
  const context: Record<string, number> = { ...(req.context ?? {}) }
  const stats: Record<string, number> = {}

  for (const { def, level } of active) {
    for (const row of effectContributions(def, level)) {
      if (row.stat !== undefined) {
        stats[row.stat] = (stats[row.stat] ?? 0) + row.value
      } else if (row.contextValue !== undefined) {
        // El efecto es una eleccion explicita del jugador y su razon de ser es
        // producir ese valor, asi que gana sobre un contexto fijado a mano.
        context[row.contextValue] = row.value
      }
    }
  }

  const hasStats = Object.keys(stats).length > 0
  if (!hasStats) return { ...req, template, context }

  const items: Item[] = [
    ...req.items,
    { id: EFFECT_SLOT, slot: EFFECT_SLOT, setId: null, name: 'Effects', stats },
  ]
  return {
    ...req,
    template: { ...template, slots: [...template.slots, { id: EFFECT_SLOT, name: 'Effects' }] },
    items,
    context,
  }
}

/**
 * Peticion lista para el solver: modificadores ya materializados en `stats` y
 * efectos convertidos en una pieza fija mas un contexto resuelto.
 *
 * Sin `extensions.modifiers` ni `extensions.effects` devuelve la MISMA peticion
 * (identidad), de modo que las plantillas existentes no cambian en nada.
 */
export function prepareRequest(req: SolveRequest): SolveRequest {
  const pointer = modifierPointer(req.template)
  const withModifiers = pointer ? withResolvedModifiers(req, pointer) : req
  return applyEffects(withModifiers)
}

/** Los modificadores ya sumados a `stats`, sin tocar efectos. */
function withResolvedModifiers(req: SolveRequest, pointer: ModifierPointer): SolveRequest {
  const items = resolveModifiers(req.items, pointer)
  return items === req.items ? req : { ...req, items }
}
