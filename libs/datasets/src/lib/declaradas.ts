/**
 * Pasivas y constelaciones declaradas, con sus numeros.
 *
 * POR QUE EXISTE ESTE FICHERO
 * ---------------------------
 * El dataset trae las pasivas SOLO como prosa: 370 entradas con `name` y
 * `description`, y cero en `talents.json`. Medido: 277 de esas 370 mencionan un
 * porcentaje, pero no todos sirven para el optimizador:
 *
 *   "30% increased DMG for 6s"          -> si (dano)
 *   "12% chance to obtain double"       -> no (cocina)
 *   "20% chance to refund materials"    -> no (alquimia)
 *
 * Un numero inventado es peor que un hueco, asi que esto NO se extrae del texto:
 * se declara. Es el mismo patron que `weapon-passives.json`, que resolvio este
 * problema para las armas.
 *
 * COBERTURA INCREMENTAL
 * ---------------------
 * El fichero empieza con las pasivas inequivocas y crece. El auditor cuenta
 * cuantos perfiles tienen algo declarado, para que la cifra sea visible en vez de
 * una promesa.
 */

/** Que exige tener para que la pasiva aplique. */
export interface Requisito {
  /** Nivel de ascension (1-6). */
  ascension?: number;
  /** Constelacion (1-6). */
  constellation?: number;
}

/** Un efecto sobre una estadistica del motor. */
export interface Efecto {
  /** Id de la estadistica (`normal_dmg_`, `atk_`, `critRate_`...). */
  statId: string;
  /** Valor en las unidades de esa estadistica (porcentaje, no fraccion). */
  value: number;
  /**
   * Condicional que lo activa, si lo tiene.
   *
   * Debe existir en `context.conditionals` de la plantilla. Una pasiva que se
   * aplica siempre no lleva condicional.
   */
  conditional?: string;
  /** Nota para el autor, no entra en el calculo. */
  note?: string;
}

/** Una pasiva o constelacion declarada. */
export interface HabilidadDeclarada {
  /** `a1`..`a4` para pasivas de ascension, `c1`..`c6` para constelaciones. */
  id: string;
  name: string;
  /** De donde sale, para poder revisarlo. */
  source?: string;
  requires?: Requisito;
  effects: Efecto[];
}

/** Lo declarado por perfil. */
export type DeclaradasConfig = Record<string, HabilidadDeclarada[]>;

/**
 * Marca de que hoy no hay nada declarado.
 *
 * Se deja vacio a proposito: rellenarlo bien exige revisar cada pasiva contra el
 * juego, y eso no se hace por volumen. El mecanismo ya funciona; el contenido es
 * curacion incremental.
 */
export const DECLARADAS: DeclaradasConfig = {};

/** Lo que se puede comprobar de una configuracion declarada. */
export function revisarDeclaradas(
  config: DeclaradasConfig,
  perfiles: ReadonlySet<string>,
  statsValidas: ReadonlySet<string>,
  condicionales: ReadonlySet<string>,
): string[] {
  const avisos: string[] = [];

  for (const [perfil, lista] of Object.entries(config)) {
    if (!perfiles.has(perfil)) {
      avisos.push(`${perfil}: no existe en la plantilla`);
      continue;
    }
    for (const h of lista) {
      if (!h.effects?.length) {
        avisos.push(`${perfil}.${h.id}: no declara ningun efecto`);
      }
      for (const e of h.effects ?? []) {
        if (!statsValidas.has(e.statId)) {
          avisos.push(`${perfil}.${h.id}: "${e.statId}" no es una estadistica de la plantilla`);
        }
        if (!Number.isFinite(e.value)) {
          avisos.push(`${perfil}.${h.id}: "${e.statId}" tiene un valor que no es numero`);
        }
        if (e.conditional && !condicionales.has(e.conditional)) {
          avisos.push(`${perfil}.${h.id}: el condicional "${e.conditional}" no existe en la plantilla`);
        }
      }
      if (h.requires?.constellation !== undefined && (h.requires.constellation < 1 || h.requires.constellation > 6)) {
        avisos.push(`${perfil}.${h.id}: constelacion fuera de 1-6`);
      }
      if (h.requires?.ascension !== undefined && (h.requires.ascension < 1 || h.requires.ascension > 6)) {
        avisos.push(`${perfil}.${h.id}: ascension fuera de 1-6`);
      }
    }
  }
  return avisos;
}

/**
 * Formulas que una declaracion produce.
 *
 * Una pasiva con condicional y otra sin el se escriben distinto: la primera solo
 * suma cuando `cond_<x>` vale 1, la segunda siempre. Convertirlo en formula aqui
 * evita que cada consumidor reinvente esa regla.
 */
export function formulasDe(h: HabilidadDeclarada): { statId: string; formula: string }[] {
  return (h.effects ?? []).map((e) => ({
    statId: e.statId,
    formula: e.conditional ? `cond_${e.conditional} * ${e.value}` : String(e.value),
  }));
}
