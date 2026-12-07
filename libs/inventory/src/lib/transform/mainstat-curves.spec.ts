import { describe, expect, it } from 'vitest';

import {
  applyMainStatCurves,
  esPorcentual,
  estaEnFraccion,
  normalizeMainStatCurves,
  type CurvasMainStat,
} from './mainstat-curves.js';

describe('esPorcentual', () => {
  it('reconoce la convencion del guion bajo', () => {
    expect(esPorcentual('hp_')).toBe(true);
    expect(esPorcentual('hp')).toBe(false);
    expect(esPorcentual('critRate_')).toBe(true);
  });
});

describe('estaEnFraccion', () => {
  it('detecta fraccion cuando el maximo esta por debajo de 1', () => {
    expect(estaEnFraccion([0.07, 0.14, 0.466])).toBe(true);
  });

  it('no confunde un porcentaje real con fraccion', () => {
    expect(estaEnFraccion([7, 14, 46.6])).toBe(false);
  });

  /**
   * El error real: el criterio era GLOBAL y los stats planos (HP 4780) dominaban
   * el maximo, tapando que los porcentuales venian como 0.07. Quince stats se
   * escribieron sin multiplicar y las builds salian con un 1 % del bono.
   */
  it('decide por stat: un valor plano grande no arrastra al porcentual', () => {
    const plano = [4780, 269, 508];
    const porcentual = [0.07, 0.14, 0.466];
    expect(estaEnFraccion(plano)).toBe(false);
    expect(estaEnFraccion(porcentual)).toBe(true);
  });

  it('ignora valores no numericos', () => {
    expect(estaEnFraccion(['x', null, 0.5])).toBe(true);
  });

  it('trata un cero como no-fraccion', () => {
    expect(estaEnFraccion([0, 0, 0])).toBe(false);
  });
});

describe('normalizeMainStatCurves', () => {
  it('convierte el indice en nivel y escala los porcentuales en fraccion', () => {
    const { curvas, report } = normalizeMainStatCurves({
      '5': { hp_: [0.07, 0.1, 0.466], hp: [717, 1000, 4780] },
    });

    expect(curvas.levels['5'].hp_).toEqual([
      [0, 7],
      [1, 10],
      [2, 46.6],
    ]);
    expect(curvas.levels['5'].hp).toEqual([
      [0, 717],
      [1, 1000],
      [2, 4780],
    ]);
    expect(report.corregidasDeFraccion).toEqual(['hp_']);
  });

  it('separa porcentuales de planos en `unit`', () => {
    const { curvas } = normalizeMainStatCurves({
      '5': { hp_: [7, 46.6], hp: [717, 4780] },
    });
    expect(curvas.unit.percent).toEqual(['hp_']);
    expect(curvas.unit.flat).toEqual(['hp']);
  });

  it('no escala un porcentual que ya viene en porcentaje', () => {
    const { curvas, report } = normalizeMainStatCurves({ '5': { hp_: [7, 46.6] } });
    expect(curvas.levels['5'].hp_[1]).toEqual([1, 46.6]);
    expect(report.corregidasDeFraccion).toEqual([]);
  });
});

describe('applyMainStatCurves', () => {
  const curvas: CurvasMainStat = {
    unit: { percent: ['hp_'], flat: ['hp'] },
    levels: {
      '5': { hp_: [[0, 7], [4, 11.9], [20, 46.6]] },
      '1': { hp_: [[0, 1.2], [4, 2.4]] },
    },
  };

  const plantilla = () => ({
    extensions: { inventory: { rules: { mainStats: { hp_: {} } as Record<string, unknown> } } },
  });

  it('escribe las curvas en las stats que la plantilla declara', () => {
    const { template } = applyMainStatCurves(plantilla(), curvas);
    const rules = template.extensions!.inventory!.rules as any;
    expect(rules.mainStats.hp_['5']).toEqual([[0, 7], [4, 11.9], [20, 46.6]]);
  });

  it('ignora stats que la plantilla no declara', () => {
    const p = plantilla();
    const conExtra: CurvasMainStat = {
      ...curvas,
      levels: { '5': { ...curvas.levels['5'], atk_: [[0, 1], [4, 2], [20, 3]] } },
    };
    const { report } = applyMainStatCurves(p, conExtra);
    expect(report.sinStatDeclarada).toEqual(['atk_']);
  });

  /**
   * `artifactLevelRange` es un rango unico para todas las rarezas, y eso no es
   * cierto: una pieza de 5 estrellas llega a 20 y una de 1 a 4.
   */
  it('publica el nivel maximo por rareza, tomado de los datos', () => {
    const { report } = applyMainStatCurves(plantilla(), curvas);
    expect(report.maxPorRareza).toEqual({ '5': 20, '1': 4 });
  });

  it('no escribe una curva con menos de 3 puntos', () => {
    const p = plantilla();
    const corta: CurvasMainStat = {
      unit: { percent: ['hp_'], flat: [] },
      levels: { '5': { hp_: [[0, 7], [20, 46.6]] } },
    };
    const { report } = applyMainStatCurves(p, corta);
    expect(report.escritas).toBe(0);
    expect(report.conMenosDeTresPuntos).toEqual(['hp_@5']);
  });

  it('avisa de valores sospechosos de fraccion sin corregirlos', () => {
    const p = plantilla();
    const fraccion: CurvasMainStat = {
      unit: { percent: ['hp_'], flat: [] },
      levels: { '5': { hp_: [[0, 0.07], [4, 0.1], [20, 0.466]] } },
    };
    const { report } = applyMainStatCurves(p, fraccion);
    expect(report.sospechosasDeFraccion).toEqual(['hp_@5']);
  });

  it('falla si la plantilla no declara reglas', () => {
    expect(() => applyMainStatCurves({}, curvas)).toThrow(/reglas de inventario/);
  });
});
