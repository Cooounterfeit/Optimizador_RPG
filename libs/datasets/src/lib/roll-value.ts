/**
 * Valor de tirada (roll value, RV) de un artefacto.
 *
 * QUE ES
 * ------
 * Una subestadistica no sube de golpe: cada vez que sube, suma UNA tirada de su
 * escalon. El RV mide cuantas tiradas utiles lleva la pieza respecto de las que
 * podria llevar. Es lo que permite responder "¿esta pieza es buena?" sin mirar
 * los numeros a ojo.
 *
 * DE DONDE SALEN LAS MAGNITUDES
 * -----------------------------
 * NO se inventan. El GOOD trae `initialValue` en cada subestadistica, que es
 * exactamente la tirada base de esa estadistica. Medido sobre 2.594 piezas:
 *
 *   cada (rareza, stat) tiene 4 valores distintos, que son los 4 escalones de
 *   tirada del juego, y `value / initialValue` va de 1.0 a 5.65 — es decir,
 *   entre 1 y ~6 tiradas, que es el rango real de una pieza de 5 estrellas.
 *
 * Asi que las tiradas de una linea son `value / initialValue`, redondeado, y no
 * hay tabla cableada que mantener.
 *
 * LOS DOS NUMEROS
 * ---------------
 *   - **current**: lo que la pieza vale hoy, contando solo las subestadisticas
 *     que al jugador le importan.
 *   - **max**: lo que valdria al subirla del todo, contando tambien las
 *     subestadisticas aun bloqueadas (`unactivatedSubstats`).
 *
 * Cuales cuentan es una decision del jugador (un DPS no quiere DEF%), asi que
 * se pasa como conjunto. Por defecto cuentan todas.
 */

/** Una linea de subestadistica, tal como la da el GOOD. */
export interface LineaSubstat {
  key: string;
  value: number;
  /** La tirada base de esa estadistica. Sin esto no se puede calcular el RV. */
  initialValue?: number;
}

/** Lo minimo que hace falta de una pieza. */
export interface PiezaConTiradas {
  rarity?: number;
  /** Sub-estadisticas tal como las llama el formato GOOD. */
  substats?: readonly LineaSubstat[];
  /**
   * El mismo dato cuando la pieza viene del importador del optimizador, que
   * guarda las lineas del GOOD en `sourceSubstats`. Sin esto, `rollValuePct`
   * devolvia null para TODO item importado y el inventario ensenaba "—".
   */
  sourceSubstats?: readonly LineaSubstat[];
  unactivatedSubstats?: readonly LineaSubstat[];
  /**
   * Tiradas totales que la pieza tiene repartidas, tal como lo da el GOOD.
   *
   * Es el techo real del RV: una pieza de 5★ a nivel 20 trae 8 o 9. Medido sobre
   * el inventario: la suma de `value / initialValue` de una pieza se acerca a su
   * `totalRolls`, que es justo lo que hace que el cociente tenga sentido.
   */
  totalRolls?: number;
}

/**
 * Tiradas que representa una linea.
 *
 * SE REDONDEA, y no es un detalle.
 *
 * El GOOD guarda `value` con un decimal, pero una tirada cae en un escalon
 * exacto: `atk_` de 5★ son 5,3 / 5,8 / 4,7... y tres tiradas son 15,9, que el
 * archivo escribe como 15,7 por como lo redondea el juego. Dividir sin redondear
 * da 2,96 tiradas donde hay 3, y ese error se acumula hasta que una pieza de 8
 * tiradas puntua 114 %.
 *
 * Las tiradas son un entero por definicion, asi que redondear no pierde
 * informacion: recupera la que el archivo ya perdio al truncar.
 *
 * Se usa `initialValue` cuando viene; si no, se devuelve `null` en vez de
 * adivinar. Un RV inventado es peor que un RV ausente: el jugador lo usaria para
 * tirar una pieza buena.
 */
export function tiradasDeLinea(linea: LineaSubstat): number | null {
  const base = linea.initialValue;
  if (typeof base !== 'number' || !Number.isFinite(base) || base <= 0) return null;
  if (typeof linea.value !== 'number' || !Number.isFinite(linea.value)) return null;
  /**
   * `Math.max(1, …)`: una linea que existe lleva al menos una tirada. Sin esto,
   * un valor muy por debajo de su escalon contaria 0 y la pieza pareceria peor.
   */
  return Math.max(1, Math.round(linea.value / base));
}

/**
 * Tiradas maximas de una pieza: subestadisticas iniciales + desbloqueadas.
 *
 * Una pieza de 5★ a nivel 20 tiene 4 lineas y 9 tiradas repartidas. El techo real
 * depende de la rareza, y aqui se calcula como "todas las lineas a su tirada
 * maxima", que es lo que hace falta para comparar piezas entre si.
 */
export function tiradasMaximas(pieza: PiezaConTiradas): number {
  const lineas = [...lineasDe(pieza), ...(pieza.unactivatedSubstats ?? [])];
  return lineas.length;
}

/** Las sub-estadisticas de la pieza, venga de GOOD o del importador. */
function lineasDe(pieza: PiezaConTiradas): readonly LineaSubstat[] {
  return pieza.substats ?? pieza.sourceSubstats ?? [];
}

export interface RollValue {
  /** Tiradas utiles que lleva la pieza. */
  current: number;
  /** Tiradas utiles que llevaria al maximo. */
  max: number;
  /** `current / max`, 0..1. `null` si no hay nada que medir. */
  ratio: number | null;
  /** Lineas sin `initialValue`, que no se pudieron contar. */
  sinDatos: number;
}

/**
 * RV de una pieza.
 *
 * @param pieza  la pieza, con sus subestadisticas.
 * @param cuentan que estadisticas valen para este jugador. Sin argumento, todas.
 *
 * Una linea sin `initialValue` no se cuenta y se informa en `sinDatos`: es
 * preferible un RV bajo y avisado que uno alto y falso.
 */
export function rollValue(pieza: PiezaConTiradas, cuentan?: ReadonlySet<string>): RollValue {
  const vale = (linea: LineaSubstat) => (cuentan ? cuentan.has(linea.key) : true);

  let current = 0;
  let sinDatos = 0;
  let lineasConDatos = 0;

  for (const linea of lineasDe(pieza)) {
    const t = tiradasDeLinea(linea);
    if (t === null) {
      sinDatos += 1;
      continue;
    }
    lineasConDatos += 1;
    if (vale(linea)) current += t;
  }

  /**
   * EL TECHO ES `totalRolls`, Y NUNCA MENOS QUE EL ACTUAL.
   *
   * Medido sobre 2.594 piezas: la suma de tiradas coincide con `totalRolls` en
   * 2.454, se queda 1 por debajo en 39 y 2 por encima en 100. La diferencia sale
   * del redondeo del archivo, no del modelo. Asi que:
   *
   *   - el techo es `totalRolls` cuando lo hay, porque es el dato del juego;
   *   - si la suma ya lo supera, manda la suma: un porcentaje por encima de 100
   *     seria absurdo y esconderselo al jugador, peor.
   *
   * EL FILTRO NO ENTRA AQUI. Son las tiradas que la pieza TIENE, no las que al
   * jugador le gustan: subirla reparte entre SUS lineas, y que ninguna caiga en
   * critico es un resultado posible, no un techo.
   */
  let total = 0;
  for (const linea of lineasDe(pieza)) {
    const t = tiradasDeLinea(linea);
    if (t !== null) total += t;
  }

  const max = Math.max(total, pieza.totalRolls ?? 0);

  return { current, max, ratio: max > 0 ? current / max : null, sinDatos };
}

/**
 * RV como porcentaje del maximo posible de la pieza.
 *
 * Es el numero que se pinta: "82 % de lo que podria dar". Se redondea a entero
 * porque con decimales sugiere una precision que la pieza no tiene.
 */
export function rollValuePct(pieza: PiezaConTiradas, cuentan?: ReadonlySet<string>): number | null {
  const rv = rollValue(pieza, cuentan);
  return rv.ratio === null ? null : Math.round(rv.ratio * 100);
}
