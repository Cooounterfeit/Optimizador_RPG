import { describe, expect, it } from 'vitest';

import { rollValue, rollValuePct, tiradasDeLinea } from './roll-value.js';

/**
 * Roll value de un artefacto.
 *
 * Las magnitudes de los tests NO son inventadas: salen de medir el GOOD real,
 * donde cada (rareza, stat) tiene cuatro escalones de tirada y `value /
 * initialValue` va de 1.0 a 5.65.
 */

/** Una linea con la forma real del GOOD. */
const linea = (key: string, value: number, initialValue?: number) =>
  ({ key, value, ...(initialValue === undefined ? {} : { initialValue }) });

/** Una pieza de 5★ a nivel 20, con cuatro lineas y 8 tiradas repartidas. */
const pieza = (
  substats: ReturnType<typeof linea>[],
  unactivated: ReturnType<typeof linea>[] = [],
  totalRolls = 8,
) => ({
  rarity: 5,
  substats,
  unactivatedSubstats: unactivated,
  totalRolls,
});

describe('tiradasDeLinea', () => {
  it('una linea sin subir es una tirada', () => {
    expect(tiradasDeLinea(linea('critRate_', 3.1, 3.1))).toBeCloseTo(1, 6);
  });

  /** 3.9 es el escalon alto de critRate; 3.1 el bajo. Dos tiradas bajas = 6.2. */
  it('cuenta varias tiradas', () => {
    expect(tiradasDeLinea(linea('critRate_', 6.2, 3.1))).toBeCloseTo(2, 6);
  });

  /**
   * Sin `initialValue` NO se adivina: un RV inventado hace tirar una pieza buena.
   * Se devuelve `null` y el consumidor lo informa.
   */
  it('sin initialValue devuelve null, no un numero', () => {
    expect(tiradasDeLinea(linea('critRate_', 3.9))).toBeNull();
  });

  it('un initialValue de cero o negativo no rompe', () => {
    expect(tiradasDeLinea(linea('critRate_', 3.9, 0))).toBeNull();
    expect(tiradasDeLinea(linea('critRate_', 3.9, -1))).toBeNull();
  });
});

describe('rollValue', () => {
  /** Cuatro lineas a una tirada cada una, sobre 4 tiradas totales. */
  it('sin filtro cuenta todas las lineas', () => {
    const p = pieza(
      [
        linea('critRate_', 3.1, 3.1),
        linea('critDMG_', 6.2, 6.2),
        linea('atk_', 4.7, 4.7),
        linea('hp_', 4.7, 4.7),
      ],
      [],
      4,
    );
    const rv = rollValue(p);
    expect(rv.current).toBeCloseTo(4, 6);
    expect(rv.max).toBeCloseTo(4, 6);
    expect(rv.ratio).toBeCloseTo(1, 6);
  });

  /**
   * EL CASO QUE IMPORTA: un DPS no quiere DEF% ni HP%.
   *
   * Con filtro, lo que no cuenta no suma al `current`, pero SI al `max`: las
   * tiradas que la pieza tiene las tiene, y dos de ellas cayeron donde no valen.
   */
  it('con filtro, lo que no cuenta baja el porcentaje', () => {
    const p = pieza(
      [
        linea('critRate_', 3.1, 3.1),
        linea('critDMG_', 6.2, 6.2),
        linea('def_', 7.3, 7.3),
        linea('hp_', 5.8, 5.8),
      ],
      [],
      4,
    );
    const soloCritico = new Set(['critRate_', 'critDMG_']);
    const rv = rollValue(p, soloCritico);
    expect(rv.current).toBeCloseTo(2, 6);
    expect(rv.max).toBeCloseTo(4, 6);
    expect(rv.ratio).toBeCloseTo(0.5, 6);
  });

  /**
   * EL MAXIMO NO DEPENDE DEL FILTRO.
   *
   * Si contara solo las lineas que pasan, una pieza con DEF% no llegaria nunca
   * al 100 % ni subiendo, que es falso: subir reparte entre SUS lineas.
   */
  it('una pieza con DEF puede llegar al 100 aunque el filtro no la cuente', () => {
    const p = pieza([linea('def_', 7.3, 7.3)], [], 1);
    expect(rollValue(p, new Set(['critRate_'])).ratio).toBe(0);
    expect(rollValue(p).ratio).toBe(1);
  });

  /**
   * `totalRolls` es el techo real: medido sobre el inventario, cuadra con la
   * suma de tiradas en 2454 de 2594 piezas.
   */
  it('usa totalRolls como techo', () => {
    const p = pieza([linea('critRate_', 3.1, 3.1)], [], 8);
    expect(rollValue(p).max).toBe(8);
    expect(rollValue(p).ratio).toBeCloseTo(1 / 8, 6);
  });

  /**
   * Si la suma de tiradas supera `totalRolls`, manda la suma: un porcentaje por
   * encima de 100 seria absurdo. Pasa en 100 piezas del inventario por redondeo.
   */
  it('nunca da mas de 100 %', () => {
    const p = pieza([linea('critRate_', 9.3, 3.1)], [], 2);
    const rv = rollValue(p);
    expect(rv.ratio).toBe(1);
    expect(rv.max).toBe(3);
  });

  /** Sin `totalRolls`, el techo es la suma de tiradas de la propia pieza. */
  it('sin totalRolls usa la suma de tiradas', () => {
    const p = { rarity: 5, substats: [linea('critRate_', 6.2, 3.1), linea('atk_', 4.7, 4.7)] };
    expect(rollValue(p).max).toBe(3);
  });

  /**
   * Una linea BLOQUEADA no aporta al `current`: aun no esta activa, el juego la
   * muestra atenuada. Su valor si cuenta en la suma de tiradas, que es lo que
   * hace que `current / max` no llegue a 1 hasta subirla.
   */
  it('una linea bloqueada no suma al current, pero si ocupa su tirada', () => {
    const p = pieza(
      [linea('critRate_', 3.1, 3.1), linea('atk_', 4.7, 4.7), linea('hp_', 4.7, 4.7)],
      [linea('critDMG_', 6.2, 6.2)],
      4,
    );
    const rv = rollValue(p);
    expect(rv.current).toBeCloseTo(3, 6);
    expect(rv.max).toBeCloseTo(4, 6);
  });

  /** Una linea sin datos se informa en vez de contarse como cero en silencio. */
  it('avisa de las lineas que no pudo contar', () => {
    const p = pieza([linea('critRate_', 3.1, 3.1), linea('atk_', 4.7)]);
    const rv = rollValue(p);
    expect(rv.sinDatos).toBe(1);
    expect(rv.current).toBeCloseTo(1, 6);
  });

  it('una pieza sin subestadisticas da ratio null, no cero', () => {
    const rv = rollValue({ rarity: 5, substats: [], totalRolls: 0 });
    expect(rv.ratio).toBeNull();
    expect(rv.current).toBe(0);
  });

  /** Con filtro que no deja pasar nada, el current es 0 pero el techo sigue. */
  it('si nada cuenta, el current es 0 y el ratio tambien', () => {
    const rv = rollValue(pieza([linea('def_', 7.3, 7.3)], [], 1), new Set(['critRate_']));
    expect(rv.current).toBe(0);
    expect(rv.ratio).toBe(0);
  });
});

describe('rollValuePct', () => {
  /** El numero que se pinta: entero, sin decimales que sugieran precision falsa. */
  it('devuelve un porcentaje entero', () => {
    const p = pieza(
      [
        linea('critRate_', 3.1, 3.1),
        linea('critDMG_', 6.2, 6.2),
        linea('def_', 7.3, 7.3),
        linea('hp_', 5.8, 5.8),
      ],
      [],
      4,
    );
    expect(rollValuePct(p, new Set(['critRate_', 'critDMG_']))).toBe(50);
  });

  it('una pieza perfecta da 100', () => {
    const p = pieza([linea('critRate_', 3.1, 3.1), linea('critDMG_', 6.2, 6.2)], [], 2);
    expect(rollValuePct(p)).toBe(100);
  });

  it('sin datos da null, no 0', () => {
    expect(rollValuePct({ rarity: 5, substats: [], totalRolls: 0 })).toBeNull();
  });
});
