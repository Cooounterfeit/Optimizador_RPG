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

/**
 * Un efecto de una pasiva o constelacion.
 *
 * DOS CLASES, Y NO SON LO MISMO
 * -----------------------------
 * `stat`: suma o multiplica una estadistica. Acaba en `finalStats` y recibe el
 * critico como todo lo demas. Es el caso de "ATK +20 %".
 *
 * `flatDamage`: un valor que se SUMA al dano del golpe antes del critico, colgando
 * de una estadistica. Es el caso de la A4 de Zhongli: 1,39 % del HP maximo sumado al
 * dano normal. No es una estadistica: si se tratara como tal, se acumularia y
 * ademas se aplicaria a golpes que no le tocan.
 */
export interface Efecto {
  /** `stat` (por defecto), `flatDamage` o `resShred`. */
  kind?: 'stat' | 'flatDamage' | 'resShred';
  /** Id de la estadistica (`normal_dmg_`, `atk_`, `critRate_`...). Solo `stat`. */
  statId?: string;
  /** Valor en las unidades de esa estadistica (porcentaje, no fraccion). */
  value?: number;
  /**
   * Solo `flatDamage`: fraccion del HP maximo que se suma al golpe.
   *
   * 0.0139 = 1,39 %, la A4 de Zhongli.
   */
  hpScalePct?: number;
  /**
   * Solo `resShred`: cuanto baja la resistencia enemiga, en puntos de porcentaje.
   *
   * 20 = el escudo de Zhongli. Se resta a `enemy_res` ANTES de la formula de
   * resistencia, porque con RES negativa el multiplicador cambia de forma.
   */
  resShredPct?: number;
  /** Solo `flatDamage`: a que golpes aplica. Sin esto, a todos. */
  abilities?: string[];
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
        /**
         * Los efectos que NO son stats se validan aparte.
         *
         * Es facil olvidar una rama aqui: `resShred` caia en la de stat y el auditor lo
         * reportaba como `statId: undefined`, que parece un id mal escrito pero es un
         * tipo de efecto nuevo. Se listan los tres explicitamente.
         */
        if (e.kind === 'flatDamage') {
          if (!Number.isFinite(e.hpScalePct)) {
            avisos.push(`${perfil}.${h.id}: efecto plano sin \`hpScalePct\``);
          }
          continue;
        }
        if (e.kind === 'resShred') {
          if (!Number.isFinite(e.resShredPct)) {
            avisos.push(`${perfil}.${h.id}: efecto resShred sin \`resShredPct\``);
          }
          continue;
        }
        if (!e.statId || !statsValidas.has(e.statId)) {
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
 * Formulas que una declaracion produce como STATS.
 *
 * Una pasiva con condicional y otra sin el se escriben distinto: la primera solo
 * suma cuando `cond_<x>` vale 1, la segunda siempre. Convertirlo en formula aqui
 * evita que cada consumidor reinvente esa regla.
 *
 * Los efectos `flatDamage` NO salen por aqui: no son stats, se suman al golpe antes
 * del critico. Para esos esta `terminosPlanosDe`.
 */
export function formulasDe(h: HabilidadDeclarada): { statId: string; formula: string }[] {
  return (h.effects ?? [])
    .filter((e) => (e.kind ?? 'stat') === 'stat')
    .map((e) => ({
      statId: e.statId as string,
      formula: e.conditional ? `cond_${e.conditional} * ${e.value}` : String(e.value ?? 0),
    }));
}

/**
 * El RES shred que un personaje impone al enemigo, sumando sus efectos.
 *
 * Se aplica como valor de contexto (`char_res_shred`), que `enemyResMult` resta a
 * `enemy_res` ANTES de calcular el multiplicador. Ese orden importa: el juego lleva
 * la resistencia a -10 % y el multiplicador de negativo es distinto (1 - res/200 en
 * vez de 1 - res/100).
 *
 * Devuelve 0 si el personaje no tiene ninguno, para no declarar contexto que no se
 * usa.
 */
export function resShredDe(declaradas: HabilidadDeclarada[] | undefined): number {
  let total = 0;
  for (const d of declaradas ?? []) {
    for (const e of d.effects ?? []) {
      if (e.kind === 'resShred' && Number.isFinite(e.resShredPct)) total += e.resShredPct as number;
    }
  }
  return total;
}

/**
 * Los terminos de DANO PLANO de una declaracion, como trozos de formula.
 *
 * QUE SON
 * -------
 * Un valor que se suma al dano del golpe ANTES del critico, proporcional a un stat.
 * El caso medido es la A4 de Zhongli: 1,39 % del HP maximo sumado al ataque normal,
 * cargado y descendente.
 *
 * POR QUE DEVUELVE FORMULA Y NO UN NUMERO
 * ---------------------------------------
 * El valor depende del stat final de la build (`totalHp` cambia con cada pieza), asi
 * que no se puede precalcular aqui. Se devuelve `0.0139 * totalHp` y el motor lo
 * evalua en su contexto.
 *
 * `stat` dice de que estadistica cuelga. Hoy solo hace falta `hp`, pero el campo se
 * llama `hpScalePct` por el caso real; si aparece otro stat se anade un `stat` al
 * esquema en vez de interpretar el nombre.
 */
export function terminosPlanosDe(
  h: HabilidadDeclarada,
): { formula: string; abilities?: string[] }[] {
  return (h.effects ?? [])
    .filter((e) => e.kind === 'flatDamage' && typeof e.hpScalePct === 'number')
    .map((e) => ({
      formula: `${e.conditional ? `cond_${e.conditional} * ` : ''}${e.hpScalePct} * totalHp`,
      ...(e.abilities?.length ? { abilities: e.abilities } : {}),
    }));
}
