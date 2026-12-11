import type { GameTemplate } from '@zenith/shared-types';
import { z } from 'zod';

export const LevelRangeSchema = z.object({
  min: z.number(),
  max: z.number(),
});

export const InventoryLabelsSchema = z.object({
  entry: z.string().optional(),
  entries: z.string().optional(),
  sets: z.string().optional(),
  includeEntries: z.string().optional(),
});

export const MainStatCurveSchema = z.record(
  z.string(),
  z.array(z.tuple([z.number(), z.number()])),
);

/**
 * Reglas de inventario del juego. Todo lo que cambia entre juegos vive aqui:
 * ranuras, stats, rarezas, rangos de nivel, ascension y curvas de stat principal.
 */
export const InventoryRulesSchema = z.object({
  format: z.string().default('good'),
  weaponSlot: z.string().optional(),
  setIconSlot: z.string().optional(),
  slots: z.record(z.string(), z.string()).default({}),
  stats: z.record(z.string(), z.string()).default({}),
  rarities: z.array(z.number()),
  artifactLevelRange: LevelRangeSchema,
  itemLevelRange: LevelRangeSchema,
  ascensionLevels: z.array(z.number()).default([]),
  mainStats: z.record(z.string(), MainStatCurveSchema).default({}),
  labels: InventoryLabelsSchema.default({}),
  nameTemplate: z.string().optional(),
});

export type InventoryRules = z.infer<typeof InventoryRulesSchema>;

/**
 * Puntero al catalogo del juego.
 *
 * El catalogo se puede traer de dos maneras, y la diferencia importa cuando el
 * optimizador viaja:
 *
 *  - `catalogUrl`: una URL, relativa o absoluta. Es lo barato y lo que sirve
 *    cuando el catalogo lo publica quien hizo el juego. El problema es que un
 *    `.zenith.json` exportado se lleva la URL pero NO el archivo: en otra
 *    maquina, o pasados unos meses, esa ruta puede no existir y el archivo
 *    llega sin sus entradas.
 *  - `catalog`: el catalogo completo, dentro de la plantilla. El paquete se
 *    basta a si mismo: se puede abrir en cualquier equipo sin red y sin
 *    depender de que nadie mantenga una URL.
 *
 * Si vienen los dos, manda el embebido: es el que el autor eligio para que
 * viajara.
 */
export const InventoryPointerSchema = z
  .object({
    kind: z.literal('inventory'),
    catalogUrl: z.string().min(1).optional(),
    /**
     * Hash del catalogo publicado, `sha256` en hexadecimal.
     *
     * Opcional por compatibilidad con las plantillas que ya existen, pero
     * cualquier catalogo servido por URL deberia declararlo: sin el se descarga
     * y se valida la FORMA, no la procedencia, y la CSP se abre a un CDN de
     * terceros sin nada que garantice que el archivo es el que se publico.
     */
    catalogSha256: z.string().regex(/^[0-9a-f]{64}$/i, 'sha256 must be 64 hex characters').optional(),
    catalogVersion: z.string().optional(),
    catalog: z.any().optional(),
    rules: InventoryRulesSchema,
  })
  .refine((value) => Boolean(value.catalog) || Boolean(value.catalogUrl), {
    message: 'The inventory pointer needs a catalog or a catalog URL.',
  });

export type InventoryPointer = z.infer<typeof InventoryPointerSchema>;

/** Lee el puntero y las reglas desde `template.extensions.inventory`. */
export function inventoryPointer(template: GameTemplate): InventoryPointer | null {
  const parsed = InventoryPointerSchema.safeParse(template.extensions?.inventory);
  return parsed.success ? parsed.data : null;
}

/** Devuelve solo las reglas, o `null` si el juego no declara inventario. */
export function inventoryRules(template: GameTemplate): InventoryRules | null {
  return inventoryPointer(template)?.rules ?? null;
}

export function mapSlot(rules: InventoryRules, key: string): string {
  return rules.slots[key] ?? key;
}

export function mapStat(rules: InventoryRules, key: string): string {
  return rules.stats[key] ?? key;
}

/** Cantidad de cortes de ascension superados por el nivel. */
export function ascensionStep(level: number, thresholds: number[]): number {
  return thresholds.filter((threshold) => level > threshold).length;
}

/**
 * Valor de una estadistica principal para una rareza y nivel.
 *
 * Los puntos vienen del juego. Entre dos puntos se interpola en linea recta y
 * fuera del rango se queda en el extremo.
 */
export function mainStatValue(
  rules: InventoryRules,
  key: string,
  rarity: number,
  level: number,
): number {
  const points = rules.mainStats[key]?.[String(rarity)];
  if (!points || points.length === 0) return 0;

  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (level <= first[0]) return first[1];
  if (level >= last[0]) return last[1];

  for (let index = 1; index < sorted.length; index++) {
    const [x1, y1] = sorted[index - 1];
    const [x2, y2] = sorted[index];
    if (level <= x2) {
      const ratio = x2 === x1 ? 0 : (level - x1) / (x2 - x1);
      return y1 + (y2 - y1) * ratio;
    }
  }

  return last[1];
}
