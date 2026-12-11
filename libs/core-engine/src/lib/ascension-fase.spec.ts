import { describe, expect, it } from 'vitest';

import type { BaseProfile, LevelingDef } from '@zenith/shared-types';

import { statFromTable } from './leveling.js';

/**
 * LA FASE DE ASCENSION NO SE DERIVA DEL NIVEL.
 *
 * POR QUE
 * -------
 * Un personaje puede estar a nivel 80 **y ya ascendido a 90** (fase 6). El nivel no
 * dice en que fase esta: el dato real esta en `base.ascension`, y lo trae el GOOD.
 *
 * Medido contra GO con Eula a nivel 80:
 *
 *   ascension 6 (el dato real)  -> Char. ATK 317.98   <- GO
 *   derivado del nivel (fase 5) -> Char. ATK 301.76
 *
 * 16,22 de ATK base. Con los multiplicadores del equipo, un 48 % de error en el ATK
 * total. La primera version derivaba la fase del nivel y el numero salia plausible.
 */
describe('la fase de ascension sale del perfil, no del nivel', () => {
  /**
   * Tabla con las dos fases separadas para que el error se vea: la fase 5 vale
   * 3.497329 y la 6 vale 4.106541.
   */
  const lv: LevelingDef = {
    levelKey: 'level',
    min: 1,
    max: 90,
    growth: {},
    ascensionLevels: [20, 40, 50, 60, 70, 80, 90],
    ascension: { CURVA_A: [0, 0.747, 1.278, 1.986, 2.516, 3.497, 4.107] },
    curves: { CURVA_A: { minLevel: 1, values: [1, 1.083, 1.166, 1.25, 1.333, 1.417, 1.5, 1.584, 1.668, 1.751, 1.835, 1.919] } },
  };

  /** Un perfil de nivel 80 con la curva declarada y la fase que se quiera probar. */
  const perfil = (ascension: number | undefined): BaseProfile => ({
    id: 'p',
    name: 'P',
    base: {
      hp: 100,
      curve_hp: 11.845476107,
      curveType_hp: 'CURVA_A' as unknown as number,
      level: 80,
      ...(ascension === undefined ? {} : { ascension }),
    },
  });

  it('usa la ascension declarada, aunque el nivel diga otra cosa', () => {
    /**
     * Nivel 80 derivaria fase 5. Con `ascension: 6` manda el perfil.
     * `values[11]` = 1.919 (nivel 12) porque la tabla es corta a proposito.
     */
    const conFicha = statFromTable(lv, 'hp', perfil(6), 12);
    const sinFicha = statFromTable(lv, 'hp', perfil(undefined), 12);
    expect(conFicha, 'con ascension 6').toBeCloseTo(100 * (1.919 + 4.107), 6);
    expect(sinFicha, 'sin ascension, deriva del nivel 12 -> fase 0').toBeCloseTo(100 * 1.919, 6);
  });

  it('sin ascension declarada deriva del nivel, que es el respaldo', () => {
    /** Un perfil sin el dato no puede quedarse sin fase: se aproxima. */
    const v = statFromTable(lv, 'hp', perfil(undefined), 80);
    expect(v, 'nivel 80 -> fase 5').toBeCloseTo(100 * (1.919 + 3.497), 6);
  });

  it('la ascension 0 es un valor, no un hueco', () => {
    /** `0` es falsy: el codigo no puede tratarlo como "sin dato". */
    const v = statFromTable(lv, 'hp', perfil(0), 12);
    expect(v, 'fase 0 explicita').toBeCloseTo(100 * 1.919, 6);
  });
});
