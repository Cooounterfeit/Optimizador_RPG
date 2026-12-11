import type { Ally, Equipment, GameTemplate, Item } from '@zenith/shared-types';

/**
 * Equipar a partir del GOOD
 * =========================
 * El GOOD trae `location` en cada pieza: el nombre del personaje que la lleva
 * puesta. Hasta ahora se guardaba y NADIE la leia, asi que al importar habia
 * que vestir a mano a todo el mundo aunque el archivo dijera quien lleva que.
 *
 * GO hace esto al importar. Aqui se calcula igual, y por eso el import deja a
 * los personajes ya equipados.
 *
 * Dos decisiones que importan:
 *
 *  - Solo se equipa a los perfiles que EXISTEN en la plantilla. El GOOD habla
 *    de todos los personajes del juego; la plantilla puede tener menos.
 *  - Una pieza sin `location` (o con la cadena vacia) no se equipa a nadie: es
 *    material suelto en el inventario.
 */

/** El nombre del personaje de una pieza, o `undefined` si no la lleva nadie. */
export const wearerOf = (item: Item): string | undefined => {
  const quien = item.location?.trim();
  return quien ? quien : undefined;
};

/**
 * ¿La pieza puede llevarla este perfil?
 *
 * `requires` es contrato (`{ wt_sword: 1 }`) y los flags viven en el `base` del perfil.
 * Si el perfil NO declara la clave, no se filtra por ella: un flag ausente es "no se
 * sabe", no un cero. Asi un perfil sin hidratar sigue viendo todo.
 */
export function itemFitsProfile(
  item: Pick<Item, 'requires'>,
  base: Record<string, number>,
): boolean {
  if (!item.requires) return true;
  return Object.entries(item.requires).every(
    ([clave, minimo]) => !(clave in base) || Number(base[clave]) >= Number(minimo),
  );
}

/**
 * Agrupa las piezas por personaje.
 *
 * La clave es el nombre visible del perfil, no el `key` del GOOD: los dos
 * deberian coincidir, pero si el archivo usa otro idioma el nombre es lo unico
 * que se puede cruzar.
 */
export function equipmentByWearer(items: readonly Item[]): Map<string, Item[]> {
  const porPersona = new Map<string, Item[]>();
  for (const item of items) {
    const quien = wearerOf(item);
    if (!quien) continue;
    const lista = porPersona.get(quien) ?? [];
    lista.push(item);
    porPersona.set(quien, lista);
  }
  return porPersona;
}

/**
 * La build de cada personaje, lista para guardar.
 *
 * Una pieza puede ir a mas de una ranura (`slots`), y el GOOD no dice cual uso:
 * se toma la primera compatible que siga libre. Si dos piezas pelean por la
 * misma ranura —lo que pasa con un anillo en dos ranuras— la segunda se salta y
 * queda como material suelto, que es mejor que equipar la misma pieza dos veces.
 */
export function buildFor(
  template: GameTemplate,
  piezas: readonly Item[],
): Equipment {
  const slots = template.slots ?? [];
  const used = new Set<string>();
  const build: Equipment = {};

  for (const item of piezas) {
    const compatibles = slots.filter(
      (s) => (item.slot === s.id || (item.slots ?? []).includes(s.id)) && !used.has(s.id),
    );
    const primero = compatibles[0];
    if (!primero) continue;
    build[primero.id] = item.id;
    used.add(primero.id);
  }

  return build;
}

/** Nombre visible del perfil, que es contra lo que se cruza `location`. */
const nombreVisible = (p: { name: string }): string => String(p.name).split('·')[0].trim();

/**
 * El plan completo: que se le pone a cada personaje de la plantilla.
 *
 * Devuelve tambien los que no se pudieron casar, para poder decirlo en vez de
 * perderlos en silencio: si el archivo trae "Hu Tao" y la plantilla llama al
 * perfil "HuTao", el jugador debe enterarse.
 */
export function equipPlan(
  template: GameTemplate,
  items: readonly Item[],
): {
  builds: Record<string, Equipment>;
  /** Personajes del GOOD que la plantilla no tiene. */
  desconocidos: string[];
  /** Piezas que no cupieron en ninguna ranura libre. */
  sinRanura: number;
} {
  const porPersona = equipmentByWearer(items);
  const perfiles = template.baseProfiles ?? [];

  /** Indice por nombre visible y por id, ambos en minusculas. */
  const indice = new Map<string, string>();
  for (const p of perfiles) {
    indice.set(nombreVisible(p).toLowerCase(), p.id);
    indice.set(String(p.id).toLowerCase(), p.id);
    if (p.assetKey) indice.set(p.assetKey.toLowerCase(), p.id);
  }

  const builds: Record<string, Equipment> = {};
  const desconocidos: string[] = [];
  let sinRanura = 0;

  for (const [quien, piezas] of porPersona) {
    const id = indice.get(quien.toLowerCase());
    if (!id) {
      desconocidos.push(quien);
      continue;
    }
    const build = buildFor(template, piezas);
    sinRanura += piezas.length - Object.keys(build).length;
    if (Object.keys(build).length > 0) builds[id] = build;
  }

  /**
   * `localeCompare` y no el `sort()` a secas: sin comparador, `Array.sort`
   * ordena por unidades UTF-16, no alfabeticamente. El mensaje se lee mejor y
   * el resultado no depende del acento ni de la mayuscula de cada nombre.
   */
  return {
    builds,
    desconocidos: desconocidos.sort((a, b) => a.localeCompare(b)),
    sinRanura,
  };
}

/** Solo los aliados: el personaje que se optimiza tiene su propia hoja. */
export const allyBuildsFrom = (
  template: GameTemplate,
  items: readonly Item[],
): Record<string, Equipment> => {
  const plan = equipPlan(template, items).builds;
  const aliados = new Set((template.allies ?? []).map((a: Ally) => a.profileId));
  return Object.fromEntries(
    Object.entries(plan).filter(([profileId]) => aliados.has(profileId)),
  );
};
