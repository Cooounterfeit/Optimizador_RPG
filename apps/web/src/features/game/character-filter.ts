import { baseOf, type BaseProfile, type GameTemplate } from '@zenith/shared-types';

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
const RANURA_ELEMENTO = 'sel_';
const RANURA_ARMA = 'wt_';

/**
 * Etiqueta visible de un flag, derivada del propio nombre.
 *
 * `<prefijo>relampago` -> `Relampago`. Antes habia dos tablas con los nombres
 * concretos de un juego escrito aqui; se derivan para que el codigo no sepa que
 * elementos ni que armas existen, que es la regla de la capa generica. El autor
 * de la plantilla decide los flags y, con ellos, el texto del filtro.
 */
const labelOf = (flag: string, prefijo: string): string => {
  const resto = flag.slice(prefijo.length).replace(/[_-]+/g, ' ').trim();
  if (!resto) return flag;
  return resto.charAt(0).toUpperCase() + resto.slice(1);
};

/** Que flags `sel_*` / `wt_*` estan a 1 en este perfil. */
export const flagsOf = (profile: BaseProfile, prefijo: 'sel_' | 'wt_'): string[] =>
  Object.entries(baseOf(profile))
    .filter(([clave, valor]) => clave.startsWith(prefijo) && valor >= 1)
    .map(([clave]) => clave);

/**
 * Todas las facetas que los perfiles declaran con ese prefijo.
 *
 * Se recorre `baseProfiles` en vez de una lista fija: un juego que declara
 * `class_mage` obtiene el filtro "Mage" sin tocar este archivo. El orden es el
 * de aparicion en la declaracion, que es la unica "presentacion" que el codigo
 * puede conocer sin saber que juego es.
 */
const declaredFacets = (
  perfiles: BaseProfile[],
  prefijo: string,
): { flag: string; label: string }[] => {
  const declaradas: string[] = [];
  for (const perfil of perfiles) {
    for (const [clave, valor] of Object.entries(baseOf(perfil))) {
      if (!clave.startsWith(prefijo) || valor < 1) continue;
      if (!declaradas.includes(clave)) declaradas.push(clave);
    }
  }
  return declaradas.map((flag) => ({ flag, label: labelOf(flag, prefijo) }));
};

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
      .filter((e) => perfiles.some((p) => (baseOf(p)[e.flag] ?? 0) >= 1))
      .map((e) => ({ id: e.flag, label: e.label }));

  const rarities = template.assets?.rarity?.characters ?? {};
  const valores = [...new Set(Object.values(rarities))].sort((a, b) => b - a);

  return {
    elements: presentes(declaredFacets(perfiles, RANURA_ELEMENTO)),
    weapons: presentes(declaredFacets(perfiles, RANURA_ARMA)),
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
 * grupo con O (uno u otro). Es la convencion de cualquier catalogo, y la que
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
