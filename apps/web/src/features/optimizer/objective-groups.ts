import type { ObjectiveDef } from '@zenith/shared-types';

import { idDeObjetivoDeGolpe } from './hit-objectives';
import { gameCopy } from '../game/copy';

/**
 * Agrupar los objetivos para que el selector sea legible.
 *
 * POR QUE EXISTE
 * --------------
 * Con los objetivos por golpe, un personaje tiene ~14 entradas ("1-Hit DMG",
 * "2-Hit DMG", "Burst DMG"...) mezcladas con los genericos ("Max HP", "DPS"). Un
 * `<select>` plano de 20 opciones no se lee: hay que recorrerlo entero cada vez.
 *
 * POR QUE POR `TalentVar.ability` Y NO POR EL ID
 * ----------------------------------------------
 * La habilidad de la que sale cada golpe YA es un dato (`TalentVar.ability`,
 * que declara `talentVars.abilities`), asi que no hay que adivinarla leyendo el
 * id. El id solo se usa cuando no hay variables a mano: entonces se busca
 * `_<habilidad>_` con las habilidades QUE LA PLANTILLA DECLARA, no con tres
 * nombres fijos. Un juego con `combo` y `ultimate` agrupa por `combo` y
 * `ultimate`; uno sin habilidades declaradas manda todo al grupo general.
 *
 * Los nombres de los grupos son texto (`gameCopy.cockpit.objectiveGroups`), con
 * el id crudo como respaldo: lo que no sepamos nombrar se ensena tal cual.
 */

/** Grupo de lo que no es un golpe de una habilidad declarada. */
export const GRUPO_GENERAL = 'general';

export interface OpcionesGrupos {
  /** Habilidades que declara la plantilla, en el orden en que se muestran. */
  abilities?: readonly string[];
  /**
   * Variables de talento del personaje. Son la fuente preferente del grupo:
   * dicen la habilidad REAL de cada golpe, ya resuelta por la plantilla.
   */
  talentVars?: readonly { id: string; ability: string }[] | null;
}

/** Nombre visible de un grupo: el que declare el copy o el id crudo. */
export function etiquetaDeGrupo(grupo: string): string {
  const { labels, general } = gameCopy.cockpit.objectiveGroups;
  if (grupo === GRUPO_GENERAL) return general;
  return labels[grupo] ?? grupo;
}

/**
 * Grupo de un objetivo: la habilidad que lo genera, o `general`.
 *
 * El id de un objetivo generado es `hit_<id de la variable>`
 * (`hitObjectivesOf`), asi que la variable se busca por ahi y no por parecido.
 */
export function grupoDe(
  objetivo: Pick<ObjectiveDef, 'id'>,
  opciones: OpcionesGrupos = {},
): string {
  const directa = opciones.talentVars?.find(
    (variable) => idDeObjetivoDeGolpe(variable) === objetivo.id,
  )?.ability;
  if (directa) return directa;

  /**
   * Sin variables a mano se mira el id. Se prueba de mas larga a mas corta para
   * que una habilidad llamada `normalAttack` no la gane otra llamada `normal`.
   */
  const declaradas = [...(opciones.abilities ?? [])].sort((a, b) => b.length - a.length);
  const enElId = declaradas.find((ability) => objetivo.id.includes(`_${ability}_`));
  return enElId ?? GRUPO_GENERAL;
}

/** Orden de los grupos: las habilidades declaradas, y el general al final. */
export function ordenDeGrupos(opciones: OpcionesGrupos = {}): string[] {
  const declaradas = opciones.talentVars?.length
    ? opciones.talentVars.map((variable) => variable.ability)
    : (opciones.abilities ?? []);
  const unicos = [...new Set(declaradas)].filter((grupo) => grupo !== GRUPO_GENERAL);
  return [...unicos, GRUPO_GENERAL];
}

export interface GrupoConObjetivos {
  grupo: string;
  etiqueta: string;
  objetivos: ObjectiveDef[];
}

/**
 * Agrupa conservando el orden de llegada dentro de cada grupo.
 *
 * El orden de los objetivos ya viene decidido (los generados primero, en el
 * orden de la habilidad). Reordenar aqui romperia "1-Hit, 2-Hit, 3-Hit".
 *
 * Los grupos vacios no se devuelven: un `optgroup` sin opciones se pinta como una
 * etiqueta suelta que no lleva a nada.
 */
export function agruparObjetivos(
  objetivos: readonly ObjectiveDef[],
  opciones: OpcionesGrupos = {},
): GrupoConObjetivos[] {
  const porGrupo = new Map<string, ObjectiveDef[]>();

  for (const o of objetivos) {
    const g = grupoDe(o, opciones);
    const lista = porGrupo.get(g);
    if (lista) lista.push(o);
    else porGrupo.set(g, [o]);
  }

  /**
   * Un grupo que aparece y no estaba declarado (una habilidad sin declarar en
   * `abilities`) se sigue mostrando: perder objetivos es peor que un grupo
   * fuera de orden. Va despues de los declarados y antes del general.
   */
  const declarados = ordenDeGrupos(opciones);
  const extras = [...porGrupo.keys()].filter((g) => !declarados.includes(g));
  const orden = [...declarados.filter((g) => g !== GRUPO_GENERAL), ...extras, GRUPO_GENERAL];

  return orden
    .filter((g) => porGrupo.has(g))
    .map((g) => ({
      grupo: g,
      etiqueta: etiquetaDeGrupo(g),
      objetivos: porGrupo.get(g) ?? [],
    }));
}
