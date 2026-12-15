import type { Equipment, Item } from '@zenith/shared-types';

/**
 * Que piezas entran en la busqueda
 * ================================
 * GO deja decidir de donde puede tirar el optimizador. ZO mandaba SIEMPRE el
 * inventario entero, incluidas las piezas que lleva puestas otro personaje, y
 * sin avisar. Eso no es un resultado incompleto: es un resultado INCORRECTO,
 * porque te propone una build que no puedes montar sin desnudar a alguien.
 *
 * Aqui viven las tres decisiones, separadas de la UI para poder probarlas:
 *
 *  - `useOtherCharacters`: tomar piezas que lleva puesto OTRO personaje.
 *  - `excludedIds`: piezas vetadas a mano.
 *  - `excludedSlots`: ranuras que no se buscan porque el jugador fija la pieza.
 *
 * Lo que lleva puesto el personaje que se optimiza NUNCA se excluye: su build
 * actual es el punto de partida y tambien el resultado a batir.
 */

/** Estado de las exclusiones, tal como lo guarda la pantalla. */
export interface InventoryFilter {
  /**
   * Si se pueden usar piezas equipadas en otros personajes.
   *
   * Por defecto `false`: es lo que el jugador espera al optimizar a alguien,
   * porque en el juego no puede llevar dos veces el mismo artefacto.
   */
  useOtherCharacters: boolean;
  /** Ids vetados a mano. */
  excludedIds: readonly string[];
  /**
   * Nivel minimo de pieza para entrar en la busqueda (como el filtro de nivel
   * de GO). `null` o ausente = todas. Una pieza sin nivel declarado no pasa si
   * hay minimo: no se puede demostrar que llegue.
   */
  minLevel?: number | null;
}

export const DEFAULT_INVENTORY_FILTER: InventoryFilter = {
  useOtherCharacters: false,
  excludedIds: [],
  minLevel: null,
};

/** Quien lleva cada pieza, indexado por id, a partir de las builds guardadas. */
export function ownersOf(
  builds: Record<string, Equipment>,
  /** El personaje que se optimiza: sus piezas no cuentan como "de otro". */
  ownProfileId: string | undefined,
): Map<string, string> {
  const duenio = new Map<string, string>();
  for (const [profileId, slots] of Object.entries(builds)) {
    if (profileId === ownProfileId) continue;
    for (const itemId of Object.values(slots)) {
      if (itemId) duenio.set(itemId, profileId);
    }
  }
  return duenio;
}

/**
 * Las piezas que la busqueda puede usar.
 *
 * Se devuelve siempre una lista NUEVA: colar el mismo array y mutarlo despues
 * es la clase de error que aparece semanas mas tarde.
 */
export function itemsForSearch(
  items: readonly Item[],
  filter: InventoryFilter,
  owners: Map<string, string>,
): Item[] {
  const vetados = new Set(filter.excludedIds);
  return items.filter((item) => {
    if (vetados.has(item.id)) return false;
    if (
      filter.minLevel != null &&
      (typeof item.level !== 'number' || item.level < filter.minLevel)
    ) {
      return false;
    }
    if (filter.useOtherCharacters) return true;
    return !owners.has(item.id);
  });
}

/**
 * Cola al pool las piezas que el jugador fijo a mano.
 *
 * Fijar un arma es una decision explicita —"construye alrededor de esta"— y
 * manda sobre el filtro. El filtro por defecto esconde lo que llevan otros
 * personajes; sin esta excepcion el selector ofrecia esa arma, el jugador la
 * fijaba, y la busqueda se quedaba con cero candidatas: la app decia "ninguna
 * combinacion cumple las restricciones" cuando lo que pasaba es que el filtro
 * habia quitado justo el arma pedida.
 */
export function withPinned(
  items: readonly Item[],
  permitidas: readonly Item[],
  pinnedIds: readonly string[],
): Item[] {
  if (pinnedIds.length === 0) return [...permitidas];
  const dentro = new Set(permitidas.map((item) => item.id));
  const fijadas = items.filter((item) => pinnedIds.includes(item.id) && !dentro.has(item.id));
  return fijadas.length === 0 ? [...permitidas] : [...permitidas, ...fijadas];
}

/**
 * Cuantas piezas deja fuera cada motivo.
 *
 * Se cuenta para poder DECIRLO. Un optimizador que calla que ha ignorado 400
 * piezas hace creer que el optimo es el mejor posible sobre todo el inventario,
 * y no lo es: es el mejor sobre lo que miro.
 */
export function exclusionSummary(
  items: readonly Item[],
  filter: InventoryFilter,
  owners: Map<string, string>,
): { equippedElsewhere: number; excluded: number; usable: number } {
  const vetados = new Set(filter.excludedIds);
  let equippedElsewhere = 0;
  let excluded = 0;
  let usable = 0;

  for (const item of items) {
    if (vetados.has(item.id)) {
      excluded += 1;
      continue;
    }
    if (
      filter.minLevel != null &&
      (typeof item.level !== 'number' || item.level < filter.minLevel)
    ) {
      excluded += 1;
      continue;
    }
    if (!filter.useOtherCharacters && owners.has(item.id)) {
      equippedElsewhere += 1;
      continue;
    }
    usable += 1;
  }

  return { equippedElsewhere, excluded, usable };
}

/** ¿Hay algo que el jugador haya decidido, o todo esta por defecto? */
export function hasInventoryFilter(filter: InventoryFilter): boolean {
  return (
    filter.useOtherCharacters ||
    filter.excludedIds.length > 0 ||
    (filter.minLevel ?? null) !== null
  );
}
