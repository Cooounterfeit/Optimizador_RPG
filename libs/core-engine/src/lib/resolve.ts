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

import { modifierPointer, type Item, type ModifierPointer, type SolveRequest } from '@zenith/shared-types'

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

/**
 * Peticion lista para el solver: modificadores ya materializados en `stats`.
 *
 * Sin `extensions.modifiers` devuelve la MISMA peticion (identidad), de modo que
 * las plantillas existentes no cambian en nada.
 *
 * El contexto se recibira aqui cuando FG4/FG5 introduzcan efectos condicionados;
 * hoy un modificador aporta numeros fijos y no depende de el.
 */
export function prepareRequest(req: SolveRequest): SolveRequest {
  const pointer = modifierPointer(req.template)
  if (!pointer) return req
  const items = resolveModifiers(req.items, pointer)
  return items === req.items ? req : { ...req, items }
}
