import { describe, expect, it } from 'vitest';

import {
  applyWeaponCurveStats,
  extractWeaponCurves,
  weaponStatValue,
  type ExtraccionArmas,
} from './weapon-curves.js';

/** Fuente reducida con la forma real: `expCurve` y `data`. */
const fuente = () => ({
  expCurve: {
    CRECIMIENTO_A: [0, 1, 2, 3, 5],
    CRECIMIENTO_B: [0, 1.5, 3, 4.5, 6],
  },
  data: {
    EspadaUno: {
      mainStat: { type: 'atk', base: 10, curve: 'CRECIMIENTO_A' },
      subStat: { type: 'hp_', base: 0.05, curve: 'CRECIMIENTO_B' },
      ascensionBonus: { atk: [0, 20, 40, 0, 0, 0] },
    },
    EspadaDos: {
      mainStat: { type: 'atk', base: 5, curve: 'CRECIMIENTO_A' },
    },
    SinCurva: {
      mainStat: { type: 'atk', base: 5, curve: 'NO_EXISTE' },
    },
  },
});

describe('weaponStatValue', () => {
  it('escala con el nivel', () => {
    const stat = { base: 10, curve: 'A' };
    const curva = [0, 1, 2, 3, 5];
    expect(weaponStatValue(stat, curva, 1, [])).toBe(10);
    expect(weaponStatValue(stat, curva, 3, [])).toBe(30);
  });

  /**
   * El error real: las curvas se publicaron transpuestas, el multiplicador caia
   * a 1 y TODAS las armas valian lo mismo. ATK 198 a nivel 90 en vez de 509,6.
   * Esta comprobacion es la que delata la transposicion.
   */
  it('delata una tabla transpuesta: nivel 1 y 90 no pueden coincidir', () => {
    const stat = { base: 42.4, curve: 'A' };
    const curva = [0, 1, 1.2, 1.4, 2, 2.4, 3, 3.6, 4.2, 5, 6];
    const nivel1 = weaponStatValue(stat, curva, 1, []);
    const nivel9 = weaponStatValue(stat, curva, 9, []);
    expect(nivel9).toBeGreaterThan(nivel1);
  });

  it('aplica el bono de ascension segun los cortes superados', () => {
    const stat = { base: 10, curve: 'A', ascension: [0, 20, 40] };
    const curva = [0, 1, 1, 1, 1, 1];
    expect(weaponStatValue(stat, curva, 1, [20, 40])).toBe(10);
    expect(weaponStatValue(stat, curva, 4, [20, 40])).toBe(10);
  });

  it('suma el escalon de ascension al superar el corte', () => {
    const stat = { base: 10, curve: 'A', ascension: [0, 20, 40] };
    const curva = Array.from({ length: 61 }, () => 1);
    expect(weaponStatValue(stat, curva, 21, [20, 40])).toBe(30);
    expect(weaponStatValue(stat, curva, 41, [20, 40])).toBe(50);
  });

  it('multiplica por 100 los stats porcentuales', () => {
    const stat = { base: 0.09, curve: 'A', percent: true };
    expect(weaponStatValue(stat, [0, 1], 1, [])).toBe(9);
  });

  it('devuelve 0 si la curva no existe', () => {
    expect(weaponStatValue({ base: 10, curve: 'X' }, undefined, 1, [])).toBe(0);
  });
});

describe('extractWeaponCurves', () => {
  it('extrae los stats de cada arma', () => {
    const { datos, report } = extractWeaponCurves(fuente(), { levels: 3 });
    expect(report.armas).toBe(2);
    expect(datos.weapons.EspadaUno.stats.atk).toEqual({
      base: 10,
      curve: 'CRECIMIENTO_A',
      ascension: [0, 20, 40, 0, 0, 0],
    });
  });

  it('renombra el stat antes de decidir si es porcentual', () => {
    const { datos } = extractWeaponCurves(fuente(), { levels: 3, renames: { atk: 'weaponAtk' } });
    expect(datos.weapons.EspadaUno.stats.weaponAtk).toBeDefined();
    expect(datos.weapons.EspadaUno.stats.atk).toBeUndefined();
    expect(datos.units.percent).toEqual(['hp_']);
  });

  it('marca como porcentual solo lo que termina en guion bajo', () => {
    const { datos } = extractWeaponCurves(fuente(), { levels: 3 });
    expect(datos.weapons.EspadaUno.stats.hp_.percent).toBe(true);
    expect(datos.weapons.EspadaUno.stats.atk.percent).toBeUndefined();
  });

  it('descarta stats con curva desconocida y los cuenta', () => {
    const { datos, report } = extractWeaponCurves(fuente(), { levels: 3 });
    expect(datos.weapons.SinCurva).toBeUndefined();
    expect(report.ignoradasPorCurvaDesconocida).toBe(1);
  });

  it('omite el bono de ascension cuando es todo ceros', () => {
    const { datos } = extractWeaponCurves(
      {
        expCurve: { A: [0, 1] },
        data: { X: { mainStat: { type: 'atk', base: 1, curve: 'A' }, ascensionBonus: { atk: [0, 0] } } },
      },
      { levels: 1 },
    );
    expect(datos.weapons.X.stats.atk.ascension).toBeUndefined();
  });

  it('publica una muestra con nivel 1 y nivel 90 para la comprobacion', () => {
    const { report } = extractWeaponCurves(fuente(), { levels: 4 });
    expect(report.muestra?.clave).toBe('EspadaUno');
    expect(report.muestra?.nivel90).toBeGreaterThan(report.muestra?.nivel1 ?? 0);
  });
});

describe('applyWeaponCurveStats', () => {
  const datos: ExtraccionArmas = {
    levels: 3,
    units: { percent: ['hp_'] },
    curves: { CRECIMIENTO_A: [0, 1, 2, 3] },
    weapons: {
      EspadaUno: { stats: { weaponAtk: { base: 10, curve: 'CRECIMIENTO_A' } } },
    },
  };

  const plantilla = () => ({
    extensions: {
      inventory: {
        catalog: {
          entries: [
            { key: 'EspadaUno', type: 'weapon', stats: { hp: { value: 1 } } },
            { key: 'Desconocida', type: 'weapon', stats: {} },
          ] as any[],
        },
      },
    },
  });

  /**
   * El motor busca `curves[nivel][curva]`. Publicarlas sin transponer hacia que
   * `curves["40"]` fuese `undefined` y todas las armas valieran lo mismo.
   */
  it('transpone las curvas a nivel -> curva', () => {
    const { template } = applyWeaponCurveStats(plantilla(), datos);
    const catalog = template.extensions!.inventory!.catalog!;
    expect(catalog.curves).toEqual({
      '1': { CRECIMIENTO_A: 1 },
      '2': { CRECIMIENTO_A: 2 },
      '3': { CRECIMIENTO_A: 3 },
    });
  });

  it('no escribe el nivel 0', () => {
    const { template } = applyWeaponCurveStats(plantilla(), datos);
    expect((template.extensions!.inventory!.catalog!.curves as Record<string, unknown>)['0']).toBeUndefined();
  });

  it('conserva los stats que la fuente no trae', () => {
    const { template } = applyWeaponCurveStats(plantilla(), datos);
    const entrada = template.extensions!.inventory!.catalog!.entries[0];
    expect(entrada.stats.hp).toEqual({ value: 1 });
    expect(entrada.stats.weaponAtk).toBeDefined();
  });

  it('cuenta las armas sin datos y las deja intactas', () => {
    const { report } = applyWeaponCurveStats(plantilla(), datos);
    expect(report.armasSinDatos).toBe(1);
    expect(report.armasReescritas).toBe(1);
  });

  it('reporta las armas que siguen con valor fijo', () => {
    const { report } = applyWeaponCurveStats(plantilla(), datos);
    expect(report.conValorFijo).toEqual(['EspadaUno']);
  });

  it('falla si no hay catalogo', () => {
    expect(() => applyWeaponCurveStats({}, datos)).toThrow(/catalogo/);
  });
});
