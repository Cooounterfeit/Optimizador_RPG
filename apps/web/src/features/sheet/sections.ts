import type { Codex } from '@zenith/datasets';
import { constellationKeyOf, type GameTemplate } from '@zenith/shared-types';

import { RANK_KIND_LABELS, sheetCopy } from './copy';

/**
 * Pestañas de la ficha, derivadas de la plantilla
 * ================================================
 * Antes eran cuatro literales: todo juego veia "Niveles", "Talentos" y
 * "Constelaciones" aunque no tuviera esos conceptos, y la pestana vacia o el
 * panel con vocabulario de otro juego eran el sintoma mas visible de que la app
 * sabia de un juego concreto.
 *
 * Ahora la plantilla decide:
 *
 *   Equipo   siempre.
 *   Niveles  si declara `leveling` (hay una escala que subir).
 *   Talentos si declara `talentVars` (arbol de talentos) o `skillTrees`.
 *   Rangos   si declara rangos: alguna `declaradas.requires` con la clave de
 *            rango, o un dataset de ese tipo (el `codex` los lleva por entrada).
 *
 * Una plantilla que no declara nada de eso solo tiene Equipo; la ficha no pinta
 * un hueco vacio ni un "no definido".
 */
export type SheetSection = 'equipment' | 'levels' | 'talents' | 'ranks';

/**
 * Datasets que pueden llevar rangos.
 *
 * `codex` los lleva como entradas con `rank` (el texto largo del personaje) y
 * `constellations` es el dataset dedicado. Son `kind` de DATO, no de juego: el
 * registro de `@zenith/datasets` es quien decide que tipos existen.
 */
const RANK_DATASET_KINDS: readonly string[] = ['constellations', 'codex'];

/** Clave del perfil donde vive el rango: la declara `leveling.constellationKey`. */
export const rankKeyOf = (template: GameTemplate): string =>
  constellationKeyOf(template.leveling);

/** Cuantos rangos declara la plantilla en sus `declaradas` (0 si ninguno). */
export function declaredRanks(
  template: Pick<GameTemplate, 'declaradas'>,
  key = constellationKeyOf(undefined),
): number {
  let max = 0;
  for (const lista of Object.values(template.declaradas ?? {})) {
    for (const declarada of lista) {
      const valor = declarada.requires?.[key];
      if (typeof valor === 'number' && valor > max) max = valor;
    }
  }
  return max;
}

/** Cuantos rangos trae el dataset para un personaje (0 si no los trae). */
export function codexRanks(codex: Codex | undefined, profileKey: string | undefined): number {
  const entrada = profileKey ? codex?.profiles[profileKey] : undefined;
  let max = 0;
  for (const entry of entrada?.entries ?? []) {
    if (typeof entry.rank === 'number' && entry.rank > 0 && entry.rank > max) max = entry.rank;
  }
  return max;
}

/** Clase de rango que declara el dataset ("constellation", "stage"...), si la hay. */
function rankKindOf(codex: Codex | undefined, profileKey: string | undefined): string | undefined {
  const entrada = profileKey ? codex?.profiles[profileKey] : undefined;
  return (entrada?.entries ?? []).find(
    (entry) => typeof entry.rank === 'number' && entry.rank > 0 && Boolean(entry.kind),
  )?.kind;
}

export interface RankPlan {
  /** Clave del perfil donde se guarda el rango. */
  key: string;
  /** Rango maximo elegible. 0 = la plantilla no declara ningun rango. */
  max: number;
  /** Nombre del bloque: el que declara el dataset, o el texto de reserva. */
  label: string;
  /** Rotulo de cada boton (`C1`, `2`...). */
  prefix: string;
}

/**
 * Lo que hace falta para pintar los rangos de un personaje.
 *
 * El MAXIMO se toma de las dos fuentes y gana el mayor: la plantilla dice que
 * un efecto exige rango 6, el dataset puede traer mas entradas que las que
 * ningun efecto usa. Se queda el mayor porque el panel ensena tambien los
 * rangos que no se han pedido: saber que da el ultimo es parte de decidir.
 */
export function rankPlanOf(
  template: GameTemplate,
  codex?: Codex,
  profileKey?: string,
): RankPlan {
  const key = rankKeyOf(template);
  const max = Math.max(declaredRanks(template, key), codexRanks(codex, profileKey));
  const kind = rankKindOf(codex, profileKey);
  return {
    key,
    max,
    label: kind ? (RANK_KIND_LABELS[kind] ?? kind) : sheetCopy.ranks.label,
    prefix: sheetCopy.ranks.prefix,
  };
}

/** Si la plantilla declara rangos, por cualquiera de las dos vias. */
export function hasRanks(template: GameTemplate): boolean {
  if (declaredRanks(template, rankKeyOf(template)) > 0) return true;
  return Object.values(template.datasets ?? {}).some((ref) =>
    RANK_DATASET_KINDS.includes(ref.kind),
  );
}

/** Las pestanas de la ficha, en orden, para esta plantilla. */
export function sheetSectionsOf(template: GameTemplate): SheetSection[] {
  const sections: SheetSection[] = ['equipment'];
  if (template.leveling) sections.push('levels');
  if (template.talentVars || (template.skillTrees?.length ?? 0) > 0) sections.push('talents');
  if (hasRanks(template)) sections.push('ranks');
  return sections;
}
