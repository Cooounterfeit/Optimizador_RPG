import type { GameTemplate, Item } from '@zenith/shared-types';

/**
 * Elegir entre que armas buscar
 * =============================
 * Dos preguntas distintas que son la misma mecanica:
 *
 *  - "busca con ESTA arma": fijarla y optimizar los artefactos alrededor.
 *  - "busca entre ESTAS cuatro": comparar un puñado en vez de las 449.
 *
 * Las dos se resuelven con `slotRestriction`, que el motor ya usa para repartir
 * entre hilos: limita que piezas puede llevar una ranura. Reutilizarlo es lo
 * correcto — es exacto, ya esta probado, y no anade un concepto nuevo al motor.
 *
 * Por que importa el ahorro: el arma es la ranura mas barata de la busqueda
 * (la dominancia deja 1 candidata de 30), asi que fijarla NO acelera mucho el
 * arbol. Lo que ahorra es otra cosa: sin filtro, el usuario no controla con que
 * arma se queda, y un resultado con un arma que no tiene o no quiere es un
 * resultado inutil aunque sea optimo.
 */

/** Rango de refinamiento: 1 a 5. Solo los juegos que lo declaran lo tienen. */
export interface WeaponChoice {
  /** Ids de las piezas de la ranura que se permiten. Vacio = todas. */
  ids: string[];
}

/**
 * La ranura que hace de arma, si el juego declara una.
 *
 * Se lee de las reglas de inventario y no de un id fijo: el producto no sabe
 * que existe un juego con armas, solo que este juego declaro cual es su ranura
 * de entrada.
 */
export function weaponSlotOf(template: GameTemplate): string | undefined {
  const inventory = template.extensions?.inventory as
    | { rules?: { weaponSlot?: string } }
    | undefined;
  return inventory?.rules?.weaponSlot;
}

/** Piezas que pueden ocupar esa ranura. */
export function weaponsIn(items: readonly Item[], slotId: string): Item[] {
  return items.filter((it) => it.slot === slotId || (it.slots ?? []).includes(slotId));
}

/**
 * Construye la restriccion para el motor.
 *
 * `elegidas` vacio significa "todas": se devuelve `undefined` para no tocar la
 * peticion. Es importante no devolver una lista vacia, que el motor leeria como
 * "ninguna pieza vale" y dejaria la busqueda sin soluciones.
 */
export function weaponRestriction(
  slotId: string | undefined,
  elegidas: readonly string[],
): { slotId: string; ids: string[] } | undefined {
  if (!slotId || elegidas.length === 0) return undefined;
  return { slotId, ids: [...new Set(elegidas)] };
}

/**
 * Agrupa las armas para poder elegir de un vistazo.
 *
 * Se agrupa por rareza porque es como el jugador las piensa —"las de cuatro
 * estrellas", "las de cinco"— y no por nombre, que con cuarenta armas no ayuda
 * a decidir nada.
 */
export function groupByRarity(items: readonly Item[]): { rarity: number; items: Item[] }[] {
  const porRareza = new Map<number, Item[]>();
  for (const item of items) {
    const r = item.rarity ?? 0;
    const lista = porRareza.get(r) ?? [];
    lista.push(item);
    porRareza.set(r, lista);
  }
  return [...porRareza.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([rarity, lista]) => ({
      rarity,
      items: [...lista].sort((a, b) => a.name.localeCompare(b.name)),
    }));
}
