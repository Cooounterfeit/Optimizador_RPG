import { goodKey } from '@zenith/inventory';
import type { BaseProfile, GameAssets, Item, SkillNode } from '@zenith/shared-types';

/**
 * Unico punto de resolucion de iconos. Ningun componente arma URLs por su
 * cuenta: las fuentes y las rutas viven en la plantilla del juego.
 */
const trimEnd = (value: string): string => value.replace(/\/+$/, '');
const trimStart = (value: string): string => value.replace(/^\/+/, '');

/** Combina cada fuente con la ruta relativa, en orden de intento. */
export function assetUrls(assets: GameAssets | undefined, path: string | null | undefined): string[] {
  if (!path) return [];
  return (assets?.sources ?? []).map((source) => `${trimEnd(source)}/${trimStart(path)}`);
}

/**
 * Icono de un arma o pieza de catalogo.
 *
 * `assets.weapons` se indexa por la CLAVE del juego ("AmosBow", "DullBlade").
 * Se acepta la clave directamente o el nombre visible de la pieza
 * ("AmosBow · Lv. 90"), que es lo que trae el importador.
 *
 * Con la clave se acierta siempre; con el nombre solo mientras el nombre
 * coincida con la clave, y ese nombre esta previsto traducirlo. Por eso las
 * piezas guardan `key` y el llamador debe pasarla cuando la tenga: el nombre
 * se queda como respaldo para inventarios antiguos o creados a mano.
 *
 * Las variantes normalizadas probaban a reconstruir la clave desde el nombre
 * (`goodKey("Amos")` da "amos", que no existe); hoy sobra, pero no estorba
 * para un nombre con espacio ("amos bow" -> "amosbow").
 */
export function entryIconUrls(
  assets: GameAssets | undefined,
  nameOrKey: string,
  key?: string,
): string[] {
  const armas = assets?.weapons;
  if (!armas) return [];
  if (key && armas[key]) return assetUrls(assets, armas[key]);

  const base = nameOrKey.split('·')[0].trim();
  const path =
    armas[base] ??
    armas[goodKey(base)] ??
    // Un nombre con espacio ("amos bow") busca su forma compacta ("amosbow").
    armas[base.replace(/[^A-Za-z0-9]/g, '')];
  return assetUrls(assets, path);
}

export function characterIconUrls(assets: GameAssets | undefined, profile: BaseProfile): string[] {
  const key = profile.assetKey ?? profile.id;
  return assetUrls(assets, assets?.characters?.[key]);
}

/**
 * Icono de un conjunto.
 *
 * `rules.setIconSlot` dice que ranura representa al set. Cuando no esta
 * declarada NO se puede caer en `template.slots[0]`: en un juego con armas esa
 * es la ranura del arma, y un set no tiene icono de arma — el resultado era
 * que los 44 sets salian con monograma aunque sus cinco iconos existian.
 *
 * Si no hay ranura declarada, se prueba la primera que el set TENGA. Es lo que
 * el autor quiso decir y no obliga a tocar la plantilla.
 */
export function setIconUrls(
  assets: GameAssets | undefined,
  setId: string,
  slot: string | undefined,
): string[] {
  const porRanura = assets?.artifacts?.[setId];
  if (!porRanura) return [];
  if (slot && porRanura[slot]) return assetUrls(assets, porRanura[slot]);
  const primera = Object.values(porRanura)[0];
  return assetUrls(assets, primera);
}

/** Icono de una pieza: primero por conjunto y ranura; si no, por la clave del catalogo. */
export function itemIconUrls(assets: GameAssets | undefined, item: Item): string[] {
  if (item.setId) {
    const artifact = setIconUrls(assets, item.setId, item.slot);
    if (artifact.length > 0) return artifact;
  }
  return entryIconUrls(assets, item.name, item.key);
}

export function skillIconUrls(assets: GameAssets | undefined, node: SkillNode): string[] {
  return assetUrls(assets, assets?.skills?.[node.assetKey ?? node.id]);
}

export function effectIconUrls(assets: GameAssets | undefined, effectId: string): string[] {
  return assetUrls(assets, assets?.effects?.[effectId]);
}

export function characterRarityOf(
  assets: GameAssets | undefined,
  profile: BaseProfile,
): number | undefined {
  return assets?.rarity?.characters?.[profile.assetKey ?? profile.id];
}

export function entryRarityOf(assets: GameAssets | undefined, key: string): number | undefined {
  return assets?.rarity?.weapons?.[key];
}
