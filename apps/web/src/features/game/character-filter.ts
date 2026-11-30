import type { BaseProfile, GameTemplate } from '@zenith/shared-types';

/**
 * Filtros del selector de personaje
 * =================================
 * GO deja acotar por elemento, tipo de arma y estrellas. Aqui se deriva todo de
 * la propia plantilla, sin saber que juego es:
 *
 *  - el ELEMENTO y el TIPO DE ARMA son los flags `sel_*` / `wt_*` que la base
 *    del perfil ya trae a 1 (los mismos que el motor usa para decidir que
 *    pieza puede llevar);
 *  - las ESTRELLAS vienen de `assets.rarity.characters`, que declara el autor.
 *
 * Si el juego no declara esos flags o esa rareza, el filtro NO aparece. Es
 * deliberado: inventar "elemento" para un juego que no tiene elementos daria
 * un filtro que no filtra nada.
 */

export interface Facet {
  /** Valor estable para comparar; tambien la clave del mapa de etiquetas. */
  id: string;
  /** Nombre visible. */
  label: string;
}

/** Prefijo de los flags que ya usa el motor, en orden de presentacion. */
const ELEMENTOS: { flag: string; label: string }[] = [
  { flag: 'sel_pyro', label: 'Pyro' },
  { flag: 'sel_hydro', label: 'Hydro' },
  { flag: 'sel_electro', label: 'Electro' },
  { flag: 'sel_cryo', label: 'Cryo' },
  { flag: 'sel_anemo', label: 'Anemo' },
  { flag: 'sel_geo', label: 'Geo' },
  { flag: 'sel_dendro', label: 'Dendro' },
  { flag: 'sel_physical', label: 'Physical' },
];

const ARMAS: { flag: string; label: string }[] = [
  { flag: 'wt_sword', label: 'Sword' },
  { flag: 'wt_claymore', label: 'Claymore' },
  { flag: 'wt_polearm', label: 'Polearm' },
  { flag: 'wt_bow', label: 'Bow' },
  { flag: 'wt_catalyst', label: 'Catalyst' },
];

/** Que flags `sel_*` / `wt_*` estan a 1 en este perfil. */
export const flagsOf = (profile: BaseProfile, prefijo: 'sel_' | 'wt_'): string[] =>
  Object.entries(profile.base)
    .filter(([clave, valor]) => clave.startsWith(prefijo) && valor >= 1)
    .map(([clave]) => clave);

/**
 * Las facetas que la plantilla PUEDE filtrar.
 *
 * Solo se ofrecen las que al menos un personaje tiene: un juego con un solo
 * tipo de arma no necesita un filtro de armas.
 */
export function facetsOf(template: GameTemplate): {
  elements: Facet[];
  weapons: Facet[];
  rarities: Facet[];
} {
  const perfiles = template.baseProfiles ?? [];

  const presentes = (catalogo: { flag: string; label: string }[]) =>
    catalogo
      .filter((e) => perfiles.some((p) => (p.base[e.flag] ?? 0) >= 1))
      .map((e) => ({ id: e.flag, label: e.label }));

  const rarities = template.assets?.rarity?.characters ?? {};
  const valores = [...new Set(Object.values(rarities))].sort((a, b) => b - a);

  return {
    elements: presentes(ELEMENTOS),
    weapons: presentes(ARMAS),
    rarities: valores.map((n) => ({ id: String(n), label: `${n}★` })),
  };
}

export interface CharacterFilter {
  query: string;
  /** Ids de faceta marcados. Vacio = no filtra. */
  elements: readonly string[];
  weapons: readonly string[];
  rarities: readonly string[];
}

export const EMPTY_FILTER: CharacterFilter = { query: '', elements: [], weapons: [], rarities: [] };

/**
 * ¿Pasa este perfil los filtros?
 *
 * Los grupos se combinan con Y (elemento Y arma Y estrellas) y dentro de un
 * grupo con O (Pyro o Cryo). Es la convencion de cualquier catalogo, y la que
 * el jugador espera: marcar dos elementos no deberia dejar la lista vacia.
 */
export function matchesFilter(
  template: GameTemplate,
  profile: BaseProfile,
  filter: CharacterFilter,
): boolean {
  const needle = filter.query.trim().toLocaleLowerCase();
  if (needle && !profile.name.toLocaleLowerCase().includes(needle)) return false;

  if (filter.elements.length) {
    const suyos = flagsOf(profile, 'sel_');
    if (!filter.elements.some((id) => suyos.includes(id))) return false;
  }

  if (filter.weapons.length) {
    const suyos = flagsOf(profile, 'wt_');
    if (!filter.weapons.some((id) => suyos.includes(id))) return false;
  }

  if (filter.rarities.length) {
    const clave = profile.assetKey ?? profile.id;
    const estrellas = template.assets?.rarity?.characters?.[clave];
    if (estrellas === undefined) return false;
    if (!filter.rarities.includes(String(estrellas))) return false;
  }

  return true;
}
