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

/**
 * Que exige tener para que la pasiva aplique.
 *
 * MAPA LIBRE: clave del perfil -> minimo. Antes eran dos campos fijos
 * (`ascension`, `constellation`) con tope 6, que es el numero de rangos de UN
 * juego. Un juego con otra progresion escribe su propia clave (`{ rango: 3 }`)
 * sin tocar el esquema, y el motor la resuelve igual (`requisitosCumplidos`).
 */
export type Requisito = Record<string, number>;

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
  /**
   * `stat` (por defecto), `flatDamage`, `resShred` o `dmgBonus`.
   *
   * `dmgBonus` es un bono de dano en puntos de porcentaje que escala con una estadistica y
   * admite tope. La A2 de Alhaitham: "cada punto de EM aumenta el dano de las Projection
   * Attacks y de la Burst un 0,1 %, hasta un maximo de 100 %".
   */
  kind?: 'stat' | 'flatDamage' | 'resShred' | 'dmgBonus';
  /** Id de la estadistica (`normal_dmg_`, `atk_`, `critRate_`...). Solo `stat`. */
  statId?: string;
  /** Valor en las unidades de esa estadistica (porcentaje, no fraccion). */
  value?: number;
  /**
   * Solo `flatDamage`: fraccion del HP maximo que se suma al golpe.
   *
   * 0.0139 = 1,39 %, la A4 de Zhongli.
   *
   * @deprecated Usa `scaleStat` + `scalePct`. Se sigue leyendo y se normaliza a
   * `{ scaleStat: 'totalHp', scalePct }` en `escalaPlanaDe`.
   */
  hpScalePct?: number;
  /**
   * Solo `flatDamage`: cuanto del stat declarado se suma al golpe.
   *
   * Va con `scaleStat`. La A4 de Zhongli: `{ scaleStat: 'totalHp', scalePct: 0.0139 }`
   * produce `0.0139 * totalHp`, el mismo termino que antes escribia el modulo a mano.
   */
  scalePct?: number;
  /**
   * Solo `resShred`: cuanto baja la resistencia enemiga, en puntos de porcentaje.
   *
   * 20 = el escudo de Zhongli. Se resta a `enemy_res` ANTES de la formula de
   * resistencia, porque con RES negativa el multiplicador cambia de forma.
   */
  resShredPct?: number;
  /**
   * El stat del que cuelga el efecto: `dmgBonus` (obligatorio) y `flatDamage`
   * (obligatorio salvo por el nombre viejo `hpScalePct`).
   *
   * Se nombra la estadistica BASE, no el total derivado: el termino que se escribe es
   * `min(0.1 * eleMas, 100)` y `eleMas` ya incluye lo que aporta el equipo.
   */
  scaleStat?: string;
  /** Solo para `dmgBonus`: puntos de porcentaje por cada punto del stat. */
  perPoint?: number;
  /** Solo para `dmgBonus`: tope del bono, en puntos de porcentaje. Sin tope, no se recorta. */
  cap?: number;
  /**
   * A que golpes aplica. Sin esto, a todos.
   *
   * Acepta `"skill"` (toda la habilidad) o `"skill:projection"` (solo los golpes de `skill`
   * cuyo nombre contenga "projection"). Ver `aplicaA` en `hit-objectives.ts`.
   */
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

/**
 * El stat del que cuelga un `flatDamage` cuando la declaracion usa el nombre viejo
 * `hpScalePct`.
 *
 * ES UN DEFECTO, NO UNA REGLA: `totalHp` es el derivado de las plantillas ya
 * publicadas. La forma nueva dice el stat a proposito (`scaleStat` + `scalePct`) y
 * no pasa por aqui.
 */
export const SCALE_STAT_POR_DEFECTO = 'totalHp';

/** El par `{ scaleStat, scalePct }` de un efecto plano, con doble lectura. */
export interface EscalaPlana {
  /** Stat o derivado de la plantilla del que cuelga el dano. */
  scaleStat: string;
  /** Cuanto se suma, en las unidades de ese stat (fraccion). */
  scalePct: number;
}

/**
 * La escala de un `flatDamage`, leyendo las DOS formas.
 *
 * POR QUE HACE FALTA
 * ------------------
 * Un solo efecto plano se puede escribir de dos maneras:
 *
 *   { kind: 'flatDamage', hpScalePct: 0.0139 }                        <- vieja
 *   { kind: 'flatDamage', scaleStat: 'totalHp', scalePct: 0.0139 }    <- nueva
 *
 * La vieja sigue valiendo (es lo que traen las plantillas publicadas) y se
 * normaliza a la nueva con `totalHp`, que es el stat que el modulo escribia a mano
 * antes. Asi el mismo efecto produce EXACTAMENTE la misma formula por los dos
 * caminos, y ninguna plantilla guardada se queda sin su dano plano.
 *
 * Devuelve `null` si el efecto no es plano o si no declara ninguna de las dos
 * formas: eso es un error de la declaracion y lo dice `revisarDeclaradas`.
 */
export function escalaPlanaDe(e: Efecto): EscalaPlana | null {
  if (e.kind !== 'flatDamage') return null;
  if (e.scaleStat && Number.isFinite(e.scalePct)) {
    return { scaleStat: e.scaleStat, scalePct: e.scalePct as number };
  }
  if (Number.isFinite(e.hpScalePct)) {
    return { scaleStat: SCALE_STAT_POR_DEFECTO, scalePct: e.hpScalePct as number };
  }
  return null;
}

/** Lo que se puede comprobar de una configuracion declarada. */
export function revisarDeclaradas(
  config: DeclaradasConfig,
  perfiles: ReadonlySet<string>,
  statsValidas: ReadonlySet<string>,
  condicionales: ReadonlySet<string>,
  /**
   * Nombres de los DERIVADOS de la plantilla (`emTotal`, `totalHp`...).
   *
   * `dmgBonus.scaleStat` puede apuntar a un derivado y no solo a un stat: la A2 de
   * Alhaitham escala con el EM TOTAL (base + equipo), que es `emTotal`, no `eleMas`.
   * Sin este conjunto, el validador la rechazaba como "id inexistente" aunque fuera
   * correcta. Va al final y con valor por defecto para no romper a quien ya la llama.
   */
  derivadosValidos: ReadonlySet<string> = new Set(),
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
          /**
           * El stat del que cuelga el dano plano tiene que EXISTIR.
           *
           * Sin esta comprobacion, un `flatDamage` que nombra un derivado
           * inexistente (`totalHp` en una plantilla cuyo derivado se llama `hpMax`)
           * pasaba el validador y emitia una formula rota: el fallo aparecia al
           * calcular, con un "variable desconocida" que parece un error del motor.
           */
          const escala = escalaPlanaDe(e);
          if (!escala) {
            avisos.push(
              `${perfil}.${h.id}: efecto plano sin \`scalePct\` (ni el nombre viejo \`hpScalePct\`)`,
            );
          } else if (!statsValidas.has(escala.scaleStat) && !derivadosValidos.has(escala.scaleStat)) {
            avisos.push(
              `${perfil}.${h.id}: \`scaleStat\` "${escala.scaleStat}" no es un stat ni un derivado de la plantilla`,
            );
          }
          continue;
        }
        if (e.kind === 'resShred') {
          if (!Number.isFinite(e.resShredPct)) {
            avisos.push(`${perfil}.${h.id}: efecto resShred sin \`resShredPct\``);
          }
          continue;
        }
        /**
         * `dmgBonus` se valida aparte por el mismo motivo que los otros dos: no tiene
         * `statId` ni `value`, asi que sin esta rama caeria en la validacion de stats y el
         * auditor lo reportaria como un id mal escrito (error 83 otra vez).
         */
        if (e.kind === 'dmgBonus') {
          /** Vale tanto un stat como un derivado (`emTotal` es un derivado). */
          if (!e.scaleStat || (!statsValidas.has(e.scaleStat) && !derivadosValidos.has(e.scaleStat))) {
            avisos.push(`${perfil}.${h.id}: \`scaleStat\` "${e.scaleStat}" no es un stat ni un derivado de la plantilla`);
          }
          if (!Number.isFinite(e.perPoint)) {
            avisos.push(`${perfil}.${h.id}: efecto dmgBonus sin \`perPoint\``);
          }
          if (e.cap !== undefined && !Number.isFinite(e.cap)) {
            avisos.push(`${perfil}.${h.id}: \`cap\` de dmgBonus no es numero`);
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
      /**
       * `requires` es un mapa libre, asi que lo unico que se puede comprobar es
       * que la clave tenga nombre y que el minimo sea un numero con sentido.
       *
       * NO HAY TOPE. El 6 de antes era el numero de rangos de un juego concreto:
       * lo unico que conseguia era rechazar plantillas validas de otros juegos, y
       * no protegia de nada (un 9 se cumple igual que un 6).
       */
      for (const [clave, minimo] of Object.entries(h.requires ?? {})) {
        if (!clave.trim()) {
          avisos.push(`${perfil}.${h.id}: un requisito sin nombre de clave`);
          continue;
        }
        if (!Number.isFinite(minimo) || minimo < 0) {
          avisos.push(`${perfil}.${h.id}: el requisito "${clave}" tiene que ser un numero finito mayor o igual que 0`);
        }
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
 * EL STAT LO DECLARA EL EFECTO (`scaleStat`), NO ESTE MODULO
 * ---------------------------------------------------------
 * Antes el termino se escribia a mano con `totalHp` dentro: una plantilla cuyo
 * derivado se llamara de otra forma (`hpMax`) emitia `0.0139 * totalHp`, una formula
 * que no compila. Ahora sale de lo declarado, y el nombre viejo `hpScalePct` se
 * normaliza a `{ scaleStat: 'totalHp', scalePct }` (ver `escalaPlanaDe`), asi que la
 * formula de las plantillas publicadas es exactamente la de siempre.
 */
export function terminosPlanosDe(
  h: HabilidadDeclarada,
): { formula: string; abilities?: string[] }[] {
  const out: { formula: string; abilities?: string[] }[] = [];
  for (const e of h.effects ?? []) {
    const escala = escalaPlanaDe(e);
    if (!escala) continue;
    out.push({
      formula: `${e.conditional ? `cond_${e.conditional} * ` : ''}${escala.scalePct} * ${escala.scaleStat}`,
      ...(e.abilities?.length ? { abilities: e.abilities } : {}),
    });
  }
  return out;
}

/**
 * Los BONOS DE DANO que escalan con una estadistica, como trozos de formula.
 *
 * QUE SON
 * -------
 * Un bono en puntos de porcentaje que sube con una estadistica del personaje y, casi
 * siempre, tiene tope. La A2 de Alhaitham es el caso medido: 0,1 % de dano por punto de EM,
 * con un maximo de 100 % (o sea, deja de subir a partir de EM 1000).
 *
 * POR QUE SE EMITEN APARTE DE `terminosPlanosDe`
 * ---------------------------------------------
 * `flatDamage` se suma al golpe ANTES del critico, dentro del parentesis. Un `dmgBonus` es
 * un bono de dano: entra donde entra `dmg_normal_`, o sea, en el factor `(1 + bono/100)`.
 * Confundirlos daria un numero plausible y muy distinto.
 *
 * LA FORMULA QUE PRODUCE
 * ----------------------
 *   min(perPoint * <stat>, cap)     con tope
 *   perPoint * <stat>               sin tope
 *
 * El tope se aplica CON `min` y no recortando despues porque la formula se evalua dentro del
 * motor: un valor ya recortado fuera seria un numero fijo, y el EM cambia con cada pieza.
 */
export function bonosDeDanoDe(
  h: HabilidadDeclarada,
): { formula: string; abilities?: string[] }[] {
  return (h.effects ?? [])
    .filter((e) => e.kind === 'dmgBonus' && typeof e.perPoint === 'number' && e.scaleStat)
    .map((e) => {
      const base = `${e.conditional ? `cond_${e.conditional} * ` : ''}${e.perPoint} * ${e.scaleStat}`;
      const conTope = typeof e.cap === 'number' ? `min(${base}, ${e.cap})` : base;
      return {
        formula: conTope,
        ...(e.abilities?.length ? { abilities: e.abilities } : {}),
      };
    });
}
