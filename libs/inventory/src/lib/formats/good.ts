/**
 * Formato GOOD
 * ------------
 * GOOD es un formato de archivo, no un genero. Este modulo solo sabe leer su
 * forma (`artifacts`, `weapons`, `mainStatKey`, `substats`, `characters`); las
 * reglas del juego llegan en la plantilla y las entradas en el catalogo.
 *
 * Va en las DOS direcciones. Importar sin poder exportar convierte a la app en
 * un sumidero: el usuario entra con su inventario y no puede sacarlo. Y el
 * export no es "lo que el motor necesita", es "lo que entro": los campos que
 * Zenith no usa —candado, tiradas, campos propios de cada scanner— viajan en
 * `Item.extra` para que el archivo de vuelta sea equivalente.
 */

import type { GameTemplate, Item } from '@zenith/shared-types';

import type { InventoryCatalog } from '../catalog.js';
import { buscarEntrada, entryItem } from '../entries.js';
import {
  mainStatValue,
  mapSlot,
  mapStat,
  inventoryRules,
  type InventoryRules,
} from '../rules.js';

export interface GoodSubstat {
  key: string;
  value: number;
  initialValue?: number;
}

export interface GoodArtifact {
  setKey: string;
  rarity: number;
  level: number;
  slotKey: string;
  mainStatKey: string;
  substats: GoodSubstat[];
  id?: string;
  location?: string;
  lock?: boolean;
  totalRolls?: number;
  unactivatedSubstats?: GoodSubstat[];
}

export interface GoodWeapon {
  key: string;
  level?: number;
  ascension?: number;
  refinement?: number;
  location?: string;
  lock?: boolean;
  id?: string;
}

/**
 * Personaje tal como lo escribe GOOD.
 *
 * Es lo que hace posible calcular dano por golpe sin teclear nada: el nivel de
 * talento y la constelacion vienen del save del jugador, no de un formulario.
 */
export interface GoodCharacter {
  key: string;
  level?: number;
  ascension?: number;
  constellation?: number;
  talent?: { auto?: number; skill?: number; burst?: number };
  id?: string;
}

export interface GoodFile {
  format?: string;
  source?: string;
  version?: number;
  dbVersion?: number;
  artifacts?: GoodArtifact[];
  weapons?: GoodWeapon[];
  characters?: GoodCharacter[];
}

export interface ImportOptions {
  /** Descarta artefactos por debajo de este nivel. */
  minLevel?: number;
  /** Descarta artefactos y entradas por debajo de esta rareza. */
  minRarity?: number;
  /** Importar tambien las entradas del catalogo. */
  includeEntries?: boolean;
  /** Ranura destino de las entradas; si falta, se usa la de la entrada. */
  entrySlot?: string;
  /**
   * Efectos leidos del TEXTO del dataset para una entrada y un refinamiento.
   *
   * La app los resuelve (dataset de armas + mapa de la plantilla); la libreria solo los aplica.
   * Sin esto, el catalogo es la unica fuente y las armas cuyo texto trae bonos que el catalogo
   * resume mal se quedan cortas.
   */
  weaponEffects?: (key: string, refinement: number) => { statId: string; value: number }[];
  /** Contexto con el numero de cargas del arma, para las pasivas `porCarga`. */
  weaponStacksCond?: string;
}

export interface ImportResult {
  items: Item[];
  /** Personajes del archivo, ya separados de las piezas. */
  characters: GoodCharacter[];
  skipped: number;
  total: number;
  artifacts: number;
  entries: number;
}

/**
 * De quien se acepta el `id` de una pieza.
 *
 * Solo de quien lo reescribe con un espacio de nombres ESTABLE: GOOD de un
 * optimizador de referencia, o SALIDA DE ZENITH MISMO (que firma
 * `<juego> (Zenith Optimizer)`). De un scanner ajeno NO.
 *
 * Por que importa: el `id` es la clave con la que se reconoce una pieza ya
 * importada. Un scanner ajeno genera ids en otro espacio de nombres —a veces
 * aleatorios, a veces reutilizados entre archivos—, y conservarlos hace que el
 * segundo import DUPLIQUE el inventario en vez de actualizarlo.
 *
 * Ojo con la tentacion de mirar el nombre del juego: nuestra propia salida NO
 * dice ese nombre, dice `<juego> (Zenith Optimizer)`, asi que una lista de
 * nombres aceptados descartaria los ids de nuestros PROPIOS exports y el
 * ida y vuelta dejaria de ser fiel.
 *
 * Sin `source` se acepta: es lo probable en un GOOD escrito a mano, y
 * descartarlo rompe el ida y vuelta de un archivo propio que no lo rellena.
 */
function idPropio(source: string | undefined, id: string | undefined, fallback: string): string {
  if (id === undefined) return fallback
  if (source === undefined) return id
  // Un espacio de nombres estable es el de un optimizador, no el de un scanner.
  const estable = /optimizer|zenith/i.test(source)
  return estable ? id : fallback
}

/**
 * Campos de GOOD que este contrato ya nombra. Lo que no este aqui va a
 * `Item.extra`, para devolverlo intacto al exportar.
 */
const ARTIFACT_KNOWN = new Set([
  'setKey',
  'rarity',
  'level',
  'slotKey',
  'mainStatKey',
  'substats',
  'id',
  'location',
  'lock',
  'totalRolls',
  'unactivatedSubstats',
]);

const WEAPON_KNOWN = new Set([
  'key',
  'level',
  'ascension',
  'refinement',
  'location',
  'lock',
  'id',
]);

/** Lo que el contrato no conoce, para no perderlo al exportar. */
function extraOf(
  obj: Record<string, unknown>,
  known: Set<string>,
): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!known.has(key) && value !== undefined) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Nombre visible de una pieza.
 *
 * El patron lo escribe el Maestro en `rules.nameTemplate`, y sus tokens son los
 * de esta lista. Los dos ultimos se anadieron despues y sin ellos el nombre
 * salia crudo: una plantilla con `{set} · {slot}` mostraba literalmente
 * "{set} · Flor" en las 2594 piezas, porque `{set}` no se sustituia y nadie lo
 * notaba hasta abrir un selector.
 *
 * Un token desconocido se DEJA tal cual a proposito: es la senal de que la
 * plantilla pide algo que el importador no sabe, y prefiero que se vea en la
 * pantalla a que desaparezca en silencio.
 */
const nameOf = (
  rules: InventoryRules,
  template: GameTemplate,
  slotId: string,
  level: number,
  statId: string,
  originalSlot: string,
  originalStat: string,
  setId?: string | null,
): string => {
  const slotName = template.slots.find((slot) => slot.id === slotId)?.name ?? slotId;
  const statName = template.stats.find((stat) => stat.id === statId)?.name ?? statId;
  /**
   * El conjunto se busca por id en la plantilla y, si la plantilla no lo
   * declara, se usa el id del GOOD: `CrimsonWitchOfFlames` antes que "{set}".
   */
  const setName =
    (setId ? template.sets.find((set) => set.id === setId)?.name : undefined) ?? setId ?? '';
  const pattern = rules.nameTemplate ?? '{slot} +{level} · {stat}';

  return pattern
    .replaceAll('{set}', setName)
    .replaceAll('{slot}', slotName)
    .replaceAll('{level}', String(level))
    .replaceAll('{stat}', statName)
    .replaceAll('{statKey}', originalStat)
    .replaceAll('{slotKey}', originalSlot);
};

export function importGood(
  raw: unknown,
  template: GameTemplate,
  catalog: InventoryCatalog,
  options: ImportOptions = {},
): ImportResult {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('The GOOD file is not a JSON object.');
  }

  const rules = inventoryRules(template);
  if (!rules) {
    throw new Error('The game does not declare inventory rules.');
  }

  const file = raw as GoodFile;
  const artifacts = Array.isArray(file.artifacts) ? file.artifacts : [];
  const minLevel = options.minLevel ?? 0;
  const minRarity = options.minRarity ?? 0;

  const items: Item[] = [];
  let skipped = 0;

  artifacts.forEach((artifact, index) => {
    if (!artifact?.slotKey || !artifact.mainStatKey) {
      skipped++;
      return;
    }
    if ((artifact.level ?? 0) < minLevel || (artifact.rarity ?? 0) < minRarity) {
      skipped++;
      return;
    }

    const slot = mapSlot(rules, artifact.slotKey);
    const mainStat = mapStat(rules, artifact.mainStatKey);
    const level = artifact.level ?? 0;
    const rarity = artifact.rarity ?? 5;
    const stats: Record<string, number> = {};

    const mainValue = mainStatValue(rules, artifact.mainStatKey, rarity, level);
    if (mainValue) {
      stats[mainStat] = (stats[mainStat] ?? 0) + mainValue;
    }

    /**
     * `initialValue` se conserva porque es la tirada base de la linea, y el roll
     * value se calcula con ella (`value / initialValue`). Sin guardarla aqui,
     * la pieza entra sin forma de puntuarse hasta reimportar el archivo entero.
     */
    const substats: { key: string; value: number; initialValue?: number }[] = [];
    for (const substat of artifact.substats ?? []) {
      if (!substat?.key || !substat.value) continue;
      const stat = mapStat(rules, substat.key);
      stats[stat] = (stats[stat] ?? 0) + substat.value;
      substats.push({
        key: substat.key,
        value: substat.value,
        ...(typeof substat.initialValue === 'number' ? { initialValue: substat.initialValue } : {}),
      });
    }

    const extra = extraOf(artifact as unknown as Record<string, unknown>, ARTIFACT_KNOWN);

    items.push({
      id: idPropio(file.source, artifact.id, `art_${index}`),
      slot,
      setId: artifact.setKey ?? null,
      name: nameOf(
        rules,
        template,
        slot,
        level,
        mainStat,
        artifact.slotKey,
        artifact.mainStatKey,
        artifact.setKey,
      ),
      ...(artifact.rarity === undefined ? {} : { rarity: artifact.rarity }),
      ...(artifact.level === undefined ? {} : { level: artifact.level }),
      stats,
      /**
       * La procedencia se guarda para poder EXPORTAR la pieza tal como entro.
       * `stats` es plano y no distingue el stat principal de las subestadisticas
       * que lo alimentan, asi que sin `mainStatKey` un ida y vuelta cambiaria
       * el archivo.
       */
      mainStatKey: artifact.mainStatKey,
      ...(substats.length ? { sourceSubstats: substats } : {}),
      ...(artifact.lock === undefined ? {} : { lock: artifact.lock }),
      ...(artifact.location === undefined ? {} : { location: artifact.location }),
      ...(artifact.totalRolls === undefined ? {} : { totalRolls: artifact.totalRolls }),
      ...(artifact.unactivatedSubstats === undefined
        ? {}
        : { unactivatedSubstats: artifact.unactivatedSubstats }),
      ...(extra ? { extra } : {}),
    });
  });

  const entrySlot = options.entrySlot ?? rules.weaponSlot;
  const entries =
    options.includeEntries === false ? [] : Array.isArray(file.weapons) ? file.weapons : [];
  let importedEntries = 0;

  entries.forEach((source, index) => {
    const entry = buscarEntrada(catalog, source.key);
    if (!entry) {
      skipped++;
      return;
    }
    if ((entry.rarity ?? 0) < minRarity) {
      skipped++;
      return;
    }

    const level = source.level ?? 1;
    /**
     * El refinamiento se pasa al crear la pieza: es lo que decide que valor de
     * la pasiva se aplica. Sin el, todas las armas quedarian en R1 y una
     * Perdicion del Dragon R5 valdria como si fuera R1.
     */
    const item = entryItem(
      catalog,
      rules,
      entry.key,
      level,
      entrySlot,
      source.ascension,
      source.refinement,
      options.weaponEffects?.(entry.key, source.refinement ?? 1) ?? [],
      options.weaponStacksCond,
    );
    if (!item) {
      skipped++;
      return;
    }

    const extra = extraOf(source as unknown as Record<string, unknown>, WEAPON_KNOWN);

    items.push({
      ...item,
      id: idPropio(file.source, source.id, `entry_${index}`),
      ...(source.refinement === undefined ? {} : { refinement: source.refinement }),
      ...(source.lock === undefined ? {} : { lock: source.lock }),
      ...(source.location === undefined ? {} : { location: source.location }),
      ...(extra ? { extra } : {}),
    });
    importedEntries++;
  });

  return {
    items,
    characters: Array.isArray(file.characters) ? file.characters : [],
    skipped,
    total: artifacts.length + entries.length,
    artifacts: items.length - importedEntries,
    entries: importedEntries,
  };
}

/* ------------------------------------------------------------------- export */

export interface ExportOptions {
  /** Con que se abre el archivo. Por defecto el nombre de la plantilla. */
  source?: string;
}

export interface ExportResult {
  file: GoodFile;
  artifacts: number;
  weapons: number;
  characters: number;
}

/**
 * Revierte una pieza al formato GOOD.
 *
 * Usa los campos de procedencia cuando existen, y cae a una reconstruccion
 * cuando no: una pieza creada a mano en Zenith no tiene `mainStatKey`. La
 * reconstruccion es una aproximacion declarada —se elige como principal el stat
 * de mayor valor— porque es lo unico que se puede deducir de un `stats` plano.
 */
function artifactFromItem(item: Item, rules: InventoryRules): GoodArtifact {
  const reverse = (map: Record<string, string>, value: string): string => {
    for (const [original, mapped] of Object.entries(map)) {
      if (mapped === value) return original;
    }
    return value;
  };

  const mainKey =
    item.mainStatKey ??
    Object.entries(item.stats).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]?.[0];

  const substats: GoodSubstat[] =
    /**
     * Se devuelve `initialValue` si la pieza lo trae: es la tirada base, y sin
     * ella el archivo de vuelta pierde la informacion con la que se calcula el
     * roll value. Se omite cuando falta para no inventar un 0.
     */
    item.sourceSubstats?.map((sub) => ({
      key: sub.key,
      value: sub.value,
      ...(typeof sub.initialValue === 'number' ? { initialValue: sub.initialValue } : {}),
    })) ??
    Object.entries(item.stats)
      .filter(([key]) => key !== mainKey)
      .map(([key, value]) => ({ key: reverse(rules.stats, key), value }));

  return {
    setKey: item.setId ?? '',
    slotKey: reverse(rules.slots, item.slot),
    rarity: item.rarity ?? 5,
    level: item.level ?? 0,
    mainStatKey: mainKey ? reverse(rules.stats, mainKey) : '',
    substats,
    ...(item.id ? { id: item.id } : {}),
    ...(item.location === undefined ? {} : { location: item.location }),
    ...(item.lock === undefined ? {} : { lock: item.lock }),
    ...(item.totalRolls === undefined ? {} : { totalRolls: item.totalRolls }),
    ...(item.unactivatedSubstats === undefined
      ? {}
      : { unactivatedSubstats: item.unactivatedSubstats }),
    ...(item.extra ?? {}),
  };
}

/**
 * Convierte el inventario local en un archivo GOOD.
 *
 * `weapons` se decide por la ranura: las piezas de `rules.weaponSlot` salen
 * como armas y el resto como artefactos. Es la simetria exacta del importador,
 * y evita que un arma vuelva convertida en artefacto.
 */
export function exportGood(
  items: readonly Item[],
  template: GameTemplate,
  characters: readonly GoodCharacter[] = [],
  options: ExportOptions = {},
): ExportResult {
  const rules = inventoryRules(template) ?? {
    format: 'good',
    slots: {},
    stats: {},
    rarities: [],
    artifactLevelRange: { min: 0, max: 20 },
    itemLevelRange: { min: 1, max: 90 },
    ascensionLevels: [],
    mainStats: {},
    labels: {},
  };

  const weaponSlot = rules.weaponSlot;
  const artifacts: GoodArtifact[] = [];
  const weapons: GoodWeapon[] = [];

  for (const item of items) {
    if (weaponSlot && item.slot === weaponSlot) {
      /**
       * La clave GOOD de un arma sale de `extra.key` si el archivo la traia
       * —asi un ida y vuelta no la degrada— y si no se reconstruye del nombre.
       * El nombre que pone el catalogo es "Nombre · Lv. N", con lo que hay que
       * quitar ese sufijo antes de derivarla.
       */
      const base = item.name.split(' · ')[0];
      weapons.push({
        key: item.extra?.['key'] ? String(item.extra['key']) : goodKey(base),
        level: item.level ?? 1,
        ...(item.refinement === undefined ? {} : { refinement: item.refinement }),
        ...(item.location === undefined ? {} : { location: item.location }),
        ...(item.lock === undefined ? {} : { lock: item.lock }),
        ...(item.id ? { id: item.id } : {}),
        ...(item.extra ?? {}),
      });
      continue;
    }
    artifacts.push(artifactFromItem(item, rules));
  }

  return {
    file: {
      format: 'GOOD',
      source: options.source ?? `${template.name} (Zenith Optimizer)`,
      version: 3,
      artifacts,
      weapons,
      characters: characters.map((entry) => {
        const talent = entry.talent ?? {};
        return {
          key: entry.key,
          level: entry.level ?? 1,
          ascension: entry.ascension ?? 0,
          constellation: entry.constellation ?? 0,
          talent: {
            auto: talent.auto ?? 1,
            skill: talent.skill ?? 1,
            burst: talent.burst ?? 1,
          },
          ...(entry.id ? { id: entry.id } : {}),
        };
      }),
    },
    artifacts: artifacts.length,
    weapons: weapons.length,
    characters: characters.length,
  };
}

/** Clave GOOD a partir de un nombre: "Wolf's Gravestone" -> "WolfsGravestone". */
export function goodKey(name: string): string {
  return name
    .replace(/['’]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
}

/**
 * Tope de talento segun la ascension.
 *
 * Vive aqui y no en el motor porque es conocimiento de un juego concreto, no
 * del algoritmo. Se usa para recortar un talento importado que supere lo que su
 * ascension permite: un save puede venir de una version distinta de la tabla.
 */
export const TALENT_LIMITS: readonly number[] = [1, 1, 2, 4, 6, 8, 10, 10];

export function clampTalent(level: number, ascension: number): number {
  const max = TALENT_LIMITS[Math.max(0, Math.min(ascension, TALENT_LIMITS.length - 1))] ?? 10;
  return Math.max(1, Math.min(Math.round(level), max));
}
