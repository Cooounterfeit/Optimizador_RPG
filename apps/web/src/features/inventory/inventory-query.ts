import { rollValuePct } from '@zenith/datasets';
import type { GameTemplate, Item } from '@zenith/shared-types';

/**
 * Filtrar y ordenar el inventario
 * ===============================
 * GO deja acotar por once criterios y ordenar por cinco. ZO tenia ranura, set y
 * busqueda de texto, y el repositorio devolvia siempre por nombre: con 2600
 * piezas no hay forma de encontrar nada.
 *
 * Lo que se anade aqui, en el orden en que se usa al mirar el inventario:
 *
 *   1. buscar por nombre Y nombre del set (lo que ya habia);
 *   2. acotar por rareza, nivel y stat principal;
 *   3. ordenar por lo que importa en ese momento.
 *
 * Se deja fuera el FILTRO por RV: acotar la lista a "RV > 70" esconde piezas que
 * el jugador quiza quiera revisar. El ORDEN por RV si esta, que es lo que hace
 * falta para encontrar lo bueno sin descartar nada.
 */

export type SortKey = 'name' | 'level' | 'rarity' | 'set' | 'mainStat' | 'rollValue';

export interface InventoryQuery {
  /** Texto libre contra nombre y set. */
  text: string;
  slot: string;
  set: string;
  /** Rarezas permitidas. Vacio = todas. */
  rarities: readonly number[];
  minLevel: number | null;
  maxLevel: number | null;
  /** Roll value minimo (0-100). `null` = no filtrar. */
  minRollValue: number | null;
  /** Stats principales permitidos. Vacio = todos. */
  mainStats: readonly string[];
  /**
   * Subestadisticas que debe tener la pieza (todas las marcadas). Vacio = no
   * filtrar. Se ignora la principal: una pieza con HP% de principal no cuenta
   * como "tiene HP% de sub".
   */
  substats?: readonly string[];
  sort: SortKey;
  ascending: boolean;
}

export const EMPTY_QUERY: InventoryQuery = {
  text: '',
  slot: '',
  set: '',
  rarities: [],
  minLevel: null,
  maxLevel: null,
  minRollValue: null,
  mainStats: [],
  sort: 'name',
  ascending: true,
};

const nivelDe = (item: Item): number => (typeof item.level === 'number' ? item.level : 0);

/** El nombre del conjunto, para poder buscar por el. */
const nombreSet = (template: GameTemplate, setId: string | null): string => {
  if (!setId) return '';
  return (template.sets ?? []).find((s) => s.id === setId)?.name ?? setId;
};

/** ¿Pasa esta pieza los filtros? El orden no se decide aqui. */
export function matchesQuery(
  template: GameTemplate,
  item: Item,
  query: InventoryQuery,
): boolean {
  if (query.slot && item.slot !== query.slot) return false;
  if (query.set && item.setId !== query.set) return false;

  if (query.rarities.length) {
    if (item.rarity === undefined || !query.rarities.includes(item.rarity)) return false;
  }

  /**
   * El nivel solo se compara si el jugador lo ha tocado. Un `null` es "no me
   * importa", no "nivel 0": con `0` por defecto se ocultarian las armas de
   * nivel 1.
   */
  if (query.minLevel !== null && nivelDe(item) < query.minLevel) return false;
  if (query.maxLevel !== null && nivelDe(item) > query.maxLevel) return false;

  /**
   * RV minimo. Una pieza sin datos de tirada no pasa el filtro: no se puede
   * demostrar que llegue, y mostrarla haria dudar de por que esta ahi.
   */
  if (query.minRollValue !== null) {
    const rv = rollValuePct(item);
    if (rv === null || rv < query.minRollValue) return false;
  }

  if (query.mainStats.length) {
    const principal = item.mainStatKey;
    if (!principal || !query.mainStats.includes(principal)) return false;
  }

  const subs = query.substats ?? [];
  if (subs.length) {
    for (const statId of subs) {
      if (statId === item.mainStatKey || !(statId in item.stats)) return false;
    }
  }

  const needle = query.text.trim().toLocaleLowerCase();
  if (!needle) return true;
  return `${item.name} ${nombreSet(template, item.setId)}`
    .toLocaleLowerCase()
    .includes(needle);
}

const comparador =
  (key: SortKey, template: GameTemplate) =>
  (a: Item, b: Item): number => {
    switch (key) {
      case 'level':
        return nivelDe(a) - nivelDe(b);
      case 'rarity':
        return (a.rarity ?? 0) - (b.rarity ?? 0);
      case 'set':
        return nombreSet(template, a.setId).localeCompare(nombreSet(template, b.setId));
      case 'mainStat': {
        const de = (i: Item) => i.mainStatKey ?? '';
        return de(a).localeCompare(de(b));
      }
      /**
       * Sin filtro de estadisticas: aqui se ordena por el RV con TODAS contando.
       * Cuales valen depende del personaje, y el inventario no esta mirando a uno
       * concreto, asi que se ofrece la medida neutra.
       */
      case 'rollValue':
        return (rollValuePct(a) ?? -1) - (rollValuePct(b) ?? -1);
      case 'name':
      default:
        return a.name.localeCompare(b.name);
    }
  };

/**
 * Aplica filtros y orden.
 *
 * El desempate final es SIEMPRE el nombre. Sin el, dos piezas con el mismo nivel
 * cambian de sitio entre render, y una lista que se reordena sola mientras la
 * miras no se puede usar.
 */
export function queryInventory(
  template: GameTemplate,
  items: readonly Item[],
  query: InventoryQuery,
): Item[] {
  const filtradas = items.filter((item) => matchesQuery(template, item, query));
  const cmp = comparador(query.sort, template);
  const porNombre = (a: Item, b: Item) => a.name.localeCompare(b.name);

  filtradas.sort((a, b) => {
    const r = cmp(a, b);
    if (r !== 0) return query.ascending ? r : -r;
    return porNombre(a, b);
  });

  return filtradas;
}

/**
 * Las opciones que de verdad existen en este inventario.
 *
 * Un filtro de rarezas con "3★" que no tiene ninguna pieza es ruido: el jugador
 * lo marca y la lista se vacia. Se ofrecen solo las que hay.
 */
export function availableFacets(
  template: GameTemplate,
  items: readonly Item[],
): { rarities: number[]; mainStats: string[] } {
  const rarities = new Set<number>();
  const mainStats = new Set<string>();
  for (const item of items) {
    if (item.rarity !== undefined) rarities.add(item.rarity);
    if (item.mainStatKey) mainStats.add(item.mainStatKey);
  }
  return {
    rarities: [...rarities].sort((a, b) => b - a),
    mainStats: [...mainStats].sort((a, b) => {
      const na = template.stats.find((s) => s.id === a)?.name ?? a;
      const nb = template.stats.find((s) => s.id === b)?.name ?? b;
      return na.localeCompare(nb);
    }),
  };
}
