/**
 * Recalcular una pieza guardada desde el catalogo.
 *
 * POR QUE EXISTE
 * --------------
 * Un `Item` guarda sus `stats` ya calculados en el momento de importarse. Si despues
 * mejora el catalogo —aparece el substat de un arma, se corrige una curva—, la pieza
 * guardada se queda con el calculo viejo y el personaje sale corto. Pedirle al jugador
 * que reimporte 3.000 objetos no es una opcion.
 *
 * QUE HACE Y QUE NO
 * -----------------
 * Solo recalcula `stats`, que es lo que depende del catalogo y del nivel. Conserva el
 * resto tal cual: `id`, `location`, `lock`, `extra`, `refinement`, `passives`...
 * Las pasivas no se tocan aqui: se resuelven al crear la pieza y mezclarlas con el
 * texto del dataset es otro paso (`entryItem`).
 *
 * Una pieza que el catalogo no conoce (demo, tabla pegada) se devuelve **igual**.
 */
import type { Item } from '@zenith/shared-types';

import type { InventoryCatalog } from './catalog.js';
import { buscarEntrada, entryStats } from './entries.js';
import type { InventoryRules } from './rules.js';

/** El nombre sin el sufijo que pone el catalogo ("Nombre · Lv. 90"). */
const nombreBase = (item: Item): string =>
  String(item.name ?? '')
    .split(' · ')[0]
    .trim();

/** Devuelve la misma pieza si no hay nada que recalcular. */
export function refreshItemStats(
  item: Item,
  catalog: InventoryCatalog,
  rules: InventoryRules,
): Item {
  /**
   * A PRUEBA DE FALLOS, de punta a punta.
   *
   * Esto no puede tumbar la CARGA del inventario: si el catalogo trae una entrada
   * rara (o la busqueda falla), la pieza se queda como estaba y el resto sigue.
   * Antes, una excepcion aqui dejaba la lista sin publicar y la ficha ensenaba los
   * numeros base con el equipo puesto.
   */
  try {
    /**
     * SOLO ARMAS.
     *
     * Un artefacto guarda sus substats en la PIEZA; el catalogo solo tiene la
     * principal. Recalcularlo las borraria. Y su `key` es el nombre del set, que
     * puede casar con una entrada de set sin `stats`: la pieza se quedaba con
     * aporte CERO y la ficha enseñaba los numeros del personaje. Ese fue el fallo.
     *
     * SIN `weaponSlot` NO SE TOCA NADA. Antes la guarda era
     * `rules.weaponSlot && item.slot !== rules.weaponSlot`: con una plantilla que no
     * declara la ranura de arma la condicion es falsa, y entonces se recalculaban
     * TODAS las piezas —artefactos y tablas pegadas incluidas— desde el catalogo,
     * que solo trae la estadistica principal. Sin saber cual es la ranura de arma no
     * se puede distinguir una pieza de otra: se devuelve intacta.
     */
    if (!rules.weaponSlot) return item;
    if (item.slot !== rules.weaponSlot) return item;

    /**
     * `key` si existe; si no, el nombre SIN el sufijo de nivel.
     *
     * Un import viejo puede no traer `key`, y el nombre guardado es
     * "Thrilling Tales of Dragon Slayers · Lv. 90". Comparado entero, no casa con
     * ninguna entrada del catalogo y la pieza no se refrescaba nunca.
     */
    const entrada =
      buscarEntrada(catalog, item.key ?? '') ?? buscarEntrada(catalog, nombreBase(item));
    if (!entrada) return item;

    /** La ascension no vive en la pieza: se deriva del nivel con las reglas. */
    const stats = entryStats(entrada, catalog.curves, item.level ?? 1, undefined, rules);
    return { ...item, stats };
  } catch {
    return item;
  }
}
