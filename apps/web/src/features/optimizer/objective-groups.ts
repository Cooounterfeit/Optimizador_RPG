import type { ObjectiveDef } from '@zenith/shared-types';

/**
 * Agrupar los objetivos para que el selector sea legible.
 *
 * POR QUE EXISTE
 * --------------
 * Con los objetivos por golpe, un personaje tiene ~14 entradas ("1-Hit DMG",
 * "2-Hit DMG", "Burst DMG"...) mezcladas con los genericos ("Max HP", "DPS"). Un
 * `<select>` plano de 20 opciones no se lee: hay que recorrerlo entero cada vez.
 *
 * En GO el selector esta agrupado por habilidad. Aqui se hace lo mismo, pero a
 * partir del `id`, que es lo unico que llevan los objetivos generados:
 *
 *   `hit_t_normal_param1`  -> grupo Normal
 *   `hit_t_burst_param1`   -> grupo Burst
 *   `maxHp`                -> grupo Generales
 *
 * POR QUE POR EL ID Y NO POR UN CAMPO NUEVO
 * -----------------------------------------
 * El `id` ya lleva la habilidad (`t_<habilidad>_`), y anadir un campo obligaria a
 * cambiar el esquema por algo que solo usa la UI. Si un dia la agrupacion necesita
 * mas informacion que el id, se anade el campo entonces.
 */

/** Grupo al que pertenece un objetivo, en el orden en que se muestran. */
export type GrupoObjetivo = 'normal' | 'skill' | 'burst' | 'generales';

/** Orden de los grupos: primero lo que se usa para pegar, luego el resto. */
export const ORDEN_GRUPOS: GrupoObjetivo[] = ['normal', 'skill', 'burst', 'generales'];

/** Etiquetas en el idioma de la UI, que hoy es ingles. */
export const ETIQUETA_GRUPO: Record<GrupoObjetivo, string> = {
  normal: 'Normal attacks',
  skill: 'Elemental skill',
  burst: 'Elemental burst',
  generales: 'General',
};

/**
 * Grupo de un objetivo.
 *
 * Los generados llevan `t_<habilidad>_` en el id; el resto son generales. Se
 * mira el id completo y no el principio porque el prefijo lo decide la plantilla
 * (`talentVars.prefix`) y podria no ser `t`.
 */
export function grupoDe(objetivo: Pick<ObjectiveDef, 'id'>): GrupoObjetivo {
  const id = objetivo.id;
  if (/_normal_/.test(id)) return 'normal';
  if (/_skill_/.test(id)) return 'skill';
  if (/_burst_/.test(id)) return 'burst';
  return 'generales';
}

export interface GrupoConObjetivos {
  grupo: GrupoObjetivo;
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
export function agruparObjetivos(objetivos: readonly ObjectiveDef[]): GrupoConObjetivos[] {
  const porGrupo = new Map<GrupoObjetivo, ObjectiveDef[]>();

  for (const o of objetivos) {
    const g = grupoDe(o);
    const lista = porGrupo.get(g);
    if (lista) lista.push(o);
    else porGrupo.set(g, [o]);
  }

  return ORDEN_GRUPOS.filter((g) => porGrupo.has(g)).map((g) => ({
    grupo: g,
    etiqueta: ETIQUETA_GRUPO[g],
    objetivos: porGrupo.get(g)!,
  }));
}
