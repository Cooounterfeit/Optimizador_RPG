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

/** Devuelve la misma pieza si no hay nada que recalcular. */
export function refreshItemStats(
  item: Item,
  catalog: InventoryCatalog,
  rules: InventoryRules,
): Item {
  const entrada = buscarEntrada(catalog, item.key ?? item.name);
  if (!entrada) return item;

  /** La ascension no vive en la pieza: se deriva del nivel con las reglas. */
  const stats = entryStats(entrada, catalog.curves, item.level ?? 1, undefined, rules);
  return { ...item, stats };
}
