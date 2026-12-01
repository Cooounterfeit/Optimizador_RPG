import type { GameTemplate, Item } from '@zenith/shared-types';

/**
 * Importacion de tablas pegadas
 * =============================
 * La forma mas rapida de meter piezas en un juego nuevo no es un formulario:
 * es pegar la tabla de una wiki o de una planilla. Un juego sin export
 * estandar solo tiene esto.
 *
 * Es deliberadamente agnostico: no sabe de ningun juego, solo compara los
 * nombres de las columnas contra las estadisticas que declare la plantilla. La
 * logica de "que es un stat" y "que es una ranura" ya vive en el contrato, y
 * esto no la duplica.
 *
 * Portable tal cual desde el prototipo: el contrato no cambio.
 */

export type ColumnRole =
  | { kind: 'ignore' }
  | { kind: 'name' }
  | { kind: 'slot' }
  | { kind: 'set' }
  | { kind: 'rarity' }
  | { kind: 'level' }
  | { kind: 'stat'; statId: string };

export interface ParsedTable {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

/** Minusculas sin acentos ni puntuacion, para comparar cabeceras. */
const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Detecta el separador y parte el texto en cabecera y filas.
 *
 * Se elige el separador que produce MAS columnas de forma CONSISTENTE, no el
 * que aparece mas veces: una descripcion con comas dentro de una tabla separada
 * por tabuladores no debe ganar. El producto `columnas × consistencia` es una
 * heuristica, no una certeza, y por eso el resultado se muestra al usuario
 * antes de importar nada.
 */
export function parseTable(text: string): ParsedTable | null {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .filter((line) => line.trim().length > 0);
  if (lines.length < 2) return null;

  const candidates = ['\t', ';', ',', '|'];
  let delimiter = '\t';
  let bestScore = -1;
  for (const d of candidates) {
    const counts = lines.slice(0, 12).map((line) => line.split(d).length);
    const first = counts[0];
    if (first < 2) continue;
    const consistent = counts.filter((c) => c === first).length / counts.length;
    const score = first * consistent;
    if (score > bestScore) {
      bestScore = score;
      delimiter = d;
    }
  }
  if (bestScore < 0) return null;

  const split = (line: string) => line.split(delimiter).map((cell) => cell.trim());
  const headers = split(lines[0]);
  const rows = lines
    .slice(1)
    .map(split)
    .filter((row) => row.some((cell) => cell.length > 0));
  return { headers, rows, delimiter };
}

const NAME_WORDS = ['nombre', 'name', 'item', 'objeto', 'pieza', 'arma', 'equipo'];
const SLOT_WORDS = ['ranura', 'slot', 'tipo', 'type', 'parte', 'categoria', 'category'];
const SET_WORDS = ['conjunto', 'set', 'familia', 'family'];
const RARITY_WORDS = ['rareza', 'rarity', 'estrellas', 'stars', 'tier'];
const LEVEL_WORDS = ['nivel', 'level', 'lvl', 'nv'];

/**
 * Propone un rol para cada columna comparando su cabecera con la plantilla.
 *
 * El orden importa: una estadistica gana sobre una palabra clave, porque
 * "Attack" es una estadistica y no una columna de nombre. Y `name` se toma una
 * sola vez: una tabla con "Name" y "Nombre" tiene dos, y la segunda es
 * ignorada en vez de pisar la primera.
 */
export function guessRoles(headers: string[], template: GameTemplate): ColumnRole[] {
  const statByNorm = new Map<string, string>();
  for (const stat of template.stats) {
    statByNorm.set(norm(stat.id), stat.id);
    statByNorm.set(norm(stat.name), stat.id);
  }
  let nameTaken = false;
  return headers.map((header) => {
    const n = norm(header);
    if (!n) return { kind: 'ignore' } as ColumnRole;
    const stat = statByNorm.get(n);
    if (stat) return { kind: 'stat', statId: stat };
    if (!nameTaken && NAME_WORDS.some((word) => n.includes(word))) {
      nameTaken = true;
      return { kind: 'name' };
    }
    if (SLOT_WORDS.some((word) => n.includes(word))) return { kind: 'slot' };
    if (SET_WORDS.some((word) => n.includes(word))) return { kind: 'set' };
    if (RARITY_WORDS.some((word) => n.includes(word))) return { kind: 'rarity' };
    if (LEVEL_WORDS.some((word) => n.includes(word))) return { kind: 'level' };
    // Coincidencia parcial como ultimo recurso, solo con nombres de 4+ letras:
    // con menos, "nv" casaria con cualquier cosa.
    for (const [key, id] of statByNorm) {
      if (key.length > 3 && (n.includes(key) || key.includes(n))) return { kind: 'stat', statId: id };
    }
    return { kind: 'ignore' };
  });
}

export interface TableImportReport {
  items: Item[];
  skipped: number;
  problems: string[];
}

/**
 * Acepta "12", "12%", "+12", "1.234,5" y "1,234.5" y devuelve un numero.
 *
 * Las dos convenciones de separador son reales (una wiki en español y otra en
 * ingles) y adivinar mal convierte 1.234 en 1,234. La regla: si el patron es
 * exactamente de miles, el punto es separador de miles.
 */
function toNumber(raw: string): number | null {
  if (!raw) return null;
  let s = raw.replace(/[%+\s]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Convierte las filas en piezas del inventario.
 *
 * Lo que NO hace: adivinar. Una ranura que no coincide con ninguna declarada se
 * descarta y se cuenta, en vez de asignarse a la primera. Una pieza en la ranura
 * equivocada es peor que una pieza ausente, porque el optimizador la usaria.
 */
export function buildItems(
  table: ParsedTable,
  roles: ColumnRole[],
  template: GameTemplate,
  idPrefix = 'u',
): TableImportReport {
  const problems: string[] = [];
  const slotByNorm = new Map<string, string>();
  for (const slot of template.slots) {
    slotByNorm.set(norm(slot.id), slot.id);
    slotByNorm.set(norm(slot.name), slot.id);
  }
  const setByNorm = new Map<string, string>();
  for (const set of template.sets ?? []) {
    setByNorm.set(norm(set.id), set.id);
    setByNorm.set(norm(set.name), set.id);
  }

  const hasSlotColumn = roles.some((role) => role.kind === 'slot');
  const unknownSlots = new Set<string>();
  const unknownSets = new Set<string>();
  const items: Item[] = [];
  let skipped = 0;

  table.rows.forEach((row, index) => {
    const stats: Record<string, number> = {};
    let name = '';
    let slot: string | null = hasSlotColumn ? null : template.slots[0]?.id ?? null;
    let setId: string | null = null;
    let rarity: number | undefined;
    let level: number | undefined;

    roles.forEach((role, column) => {
      const raw = row[column] ?? '';
      switch (role.kind) {
        case 'name':
          name = raw;
          break;
        case 'slot': {
          const found = slotByNorm.get(norm(raw));
          if (found) slot = found;
          else if (raw) unknownSlots.add(raw);
          break;
        }
        case 'set': {
          const found = setByNorm.get(norm(raw));
          if (found) setId = found;
          else if (raw) unknownSets.add(raw);
          break;
        }
        case 'rarity': {
          const n = toNumber(raw);
          if (n !== null) rarity = n;
          break;
        }
        case 'level': {
          const n = toNumber(raw);
          if (n !== null) level = n;
          break;
        }
        case 'stat': {
          const n = toNumber(raw);
          if (n !== null && n !== 0) stats[role.statId] = n;
          break;
        }
        default:
          break;
      }
    });

    if (!slot) {
      skipped++;
      return;
    }
    items.push({
      id: `${idPrefix}${index}`,
      slot,
      setId,
      name: name || `Pieza ${index + 1}`,
      ...(rarity === undefined ? {} : { rarity }),
      ...(level === undefined ? {} : { level }),
      stats,
    });
  });

  if (unknownSlots.size > 0) {
    problems.push(
      `Ranuras no reconocidas (esas filas se descartaron): ${[...unknownSlots].slice(0, 6).join(', ')}`,
    );
  }
  if (unknownSets.size > 0) {
    problems.push(
      `Conjuntos no reconocidos (quedan sin bono): ${[...unknownSets].slice(0, 6).join(', ')}`,
    );
  }
  if (!roles.some((role) => role.kind === 'stat')) {
    problems.push('Ninguna columna esta mapeada a una estadistica: los objetos no aportarian nada.');
  }
  if (items.length === 0 && table.rows.length > 0) {
    problems.push('Ninguna fila produjo una pieza utilizable.');
  }

  return { items, skipped, problems };
}

/* ------------------------------------------------------------------ deteccion */

/**
 * Que trae el archivo que el usuario acaba de soltar.
 *
 * Sin esto, todos los casos terminan en el mismo muro de "falta el campo
 * obligatorio gameId", que no le dice a nadie que hizo mal. Reconocer el archivo
 * permite responder lo unico util: que es lo que trajo y que se puede hacer.
 */
export type Detected =
  | { kind: 'package'; template: GameTemplate; items: Item[] }
  | { kind: 'template'; template: GameTemplate }
  | { kind: 'items'; items: Item[] }
  | { kind: 'good'; artifacts: number; weapons: number; characters: number }
  | { kind: 'unknown'; reason: string };

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

const looksLikeTemplate = (x: unknown): x is GameTemplate =>
  isObj(x) && Array.isArray(x.stats) && Array.isArray(x.slots) && Array.isArray(x.objectives);

const looksLikeItems = (x: unknown): x is Item[] =>
  Array.isArray(x) &&
  x.length > 0 &&
  x.every((entry) => isObj(entry) && typeof entry.slot === 'string' && isObj(entry.stats));

export function detectJsonFile(data: unknown): Detected {
  if (isObj(data) && looksLikeTemplate(data.template)) {
    return {
      kind: 'package',
      template: data.template,
      items: looksLikeItems(data.items) ? data.items : [],
    };
  }
  if (looksLikeTemplate(data)) return { kind: 'template', template: data };

  if (isObj(data) && (data.format === 'GOOD' || Array.isArray(data.artifacts))) {
    return {
      kind: 'good',
      artifacts: Array.isArray(data.artifacts) ? data.artifacts.length : 0,
      weapons: Array.isArray(data.weapons) ? data.weapons.length : 0,
      characters: Array.isArray(data.characters) ? data.characters.length : 0,
    };
  }

  if (looksLikeItems(data)) return { kind: 'items', items: data };

  if (isObj(data)) {
    const keys = Object.keys(data).slice(0, 6).join(', ');
    return {
      kind: 'unknown',
      reason: `Es un objeto JSON con las claves [${keys}], pero no es una plantilla (le faltan stats, slots u objectives) ni un export GOOD.`,
    };
  }
  if (Array.isArray(data)) {
    return {
      kind: 'unknown',
      reason: 'Es una lista, pero sus elementos no parecen piezas de inventario (necesitan al menos "slot" y "stats").',
    };
  }
  return { kind: 'unknown', reason: 'El contenido no es un objeto ni una lista JSON.' };
}
