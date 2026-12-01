import { z } from 'zod';

/**
 * Enemigos con nombre
 * ===================
 * Un Warden, un jugador con Netherite Proteccion IV, un Moon Lord. Cada uno es
 * un conjunto de valores de contexto con nombre, para que el jugador elija de un
 * desplegable en vez de recordar que defensa tiene un Warden.
 *
 * Es el mismo mecanismo que `baseProfiles`, pero para el mundo en vez de para el
 * personaje. Y por la misma razon: nadie deberia tener que teclear cinco numeros
 * para responder una pregunta que ya tiene nombre.
 *
 * `stats` mapea ids de `context.values`. Si un preset menciona un id que no
 * existe, se ignora al aplicarlo — no rompe la busqueda, que es la misma
 * decision que se tomo con el recorte de rango.
 */
export const EnemySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** Ids de `context.values` y su valor para este enemigo. */
  stats: z.record(z.string(), z.number()).default({}),
  /** Presentacion: para el icono, si el juego los declara. */
  assetKey: z.string().optional(),
});

export type Enemy = z.infer<typeof EnemySchema>;

export const EnemiesDefSchema = z.object({
  presets: z.array(EnemySchema).default([]),
  /**
   * Si el jugador puede editar los numeros del preset elegido. Por defecto si:
   * el preset es un atajo, no una jaula. El theorycrafter ajusta; el jugador
   * casual elige y sigue.
   */
  editable: z.boolean().optional(),
});

export type EnemiesDef = z.infer<typeof EnemiesDefSchema>;

/**
 * Aplica un preset al contexto que el usuario ya tenga.
 *
 * Devuelve un mapa nuevo: no muta. Los ids del preset que el contexto no
 * conoce se descartan en silencio, que es lo correcto aqui — un preset viejo
 * con un campo que ya no existe no debe impedir optimizar.
 */
export function applyEnemy(
  enemy: Enemy,
  contextValues: Record<string, { default: number; min?: number; max?: number }>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, raw] of Object.entries(enemy.stats)) {
    const def = contextValues[id];
    if (!def) continue;
    const min = def.min ?? Number.NEGATIVE_INFINITY;
    const max = def.max ?? Number.POSITIVE_INFINITY;
    out[id] = Math.min(Math.max(raw, min), max);
  }
  return out;
}
