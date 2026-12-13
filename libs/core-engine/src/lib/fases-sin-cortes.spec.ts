import { describe, expect, it } from 'vitest';

import type { BaseProfile, LevelingDef } from '@zenith/shared-types';

import { checkLeveling, statFromTable } from './leveling.js';

/**
 * LA FASE NO SE INVENTA: SIN CORTES DECLARADOS, ES 0.
 *
 * POR QUE
 * -------
 * `leveling.ts` traia `[20, 40, 50, 60, 70, 80, 90]` como defecto. Eso es el
 * esqueleto de UN juego dentro del motor, y su sintoma es el peor: una plantilla
 * que declara su tabla de fases y no declara los cortes calculaba un bono de fase
 * que nunca pidio, sin ningun aviso.
 *
 * Ahora los cortes los declara la plantilla (`phaseLevels`, o su nombre viejo
 * `ascensionLevels`) y si no los declara la fase es 0. Declarar la tabla sin los
 * cortes es un ERROR de validacion, no un silencio.
 */
const tabla = (extra: Record<string, unknown>): LevelingDef =>
  ({
    levelKey: 'nivel',
    min: 1,
    max: 90,
    growth: {},
    curves: {
      CURVA_A: { minLevel: 1, values: [1, 1.083, 1.166, 1.25, 1.333, 1.417, 1.5, 1.584, 1.668, 1.751, 1.835, 1.919] },
    },
    ...extra,
  }) as unknown as LevelingDef;

const perfil = (extra: Record<string, number>): BaseProfile =>
  ({
    id: 'p',
    name: 'P',
    base: { hp: 100, curve_hp: 11.845476107, curveType_hp: 'CURVA_A', nivel: 80, ...extra },
  }) as unknown as BaseProfile;

describe('sin cortes de fase, la fase es 0', () => {
  it('una tabla de fases sin cortes no aplica ningun bono', () => {
    /**
     * Nivel 80 CON los cortes de siempre daria fase 5 (3.497). Sin cortes la fase
     * es 0, asi que el valor es solo `base * curva` y no un 3,5 de mas.
     */
    const lv = tabla({ phaseFactors: { CURVA_A: [0, 0.747, 1.278, 1.986, 2.516, 3.497, 4.107] } });
    expect(statFromTable(lv, 'hp', perfil({}), 80)).toBeCloseTo(100 * 1.919, 6);
  });

  it('con los cortes declarados, la fase se sigue derivando del nivel', () => {
    const lv = tabla({
      phaseLevels: [20, 40, 50, 60, 70, 80, 90],
      phaseFactors: { CURVA_A: [0, 0.747, 1.278, 1.986, 2.516, 3.497, 4.107] },
    });
    expect(statFromTable(lv, 'hp', perfil({}), 80)).toBeCloseTo(100 * (1.919 + 3.497), 6);
  });

  it('la clave de la fase sigue saliendo del perfil', () => {
    const lv = tabla({
      phaseKey: 'etapa',
      phaseLevels: [20, 40, 50, 60, 70, 80, 90],
      phaseFactors: { CURVA_A: [0, 0.747, 1.278, 1.986, 2.516, 3.497, 4.107] },
    });
    expect(statFromTable(lv, 'hp', perfil({ etapa: 6 }), 12)).toBeCloseTo(100 * (1.919 + 4.107), 6);
  });
});

describe('la validacion avisa de una tabla de fases sin cortes', () => {
  const conf = (extra: Record<string, unknown>) =>
    checkLeveling({
      leveling: tabla({ growth: { hp: '1' }, ...extra }),
      baseProfiles: [perfil({})],
    });

  it('es un ERROR, no un aviso: el bono nunca se aplicaria', () => {
    const r = conf({ phaseFactors: { CURVA_A: [0, 1, 2] } });
    expect(r.errors.some((e) => e.includes('phaseLevels')), r.errors.join(' | ')).toBe(true);
  });

  it('con los cortes declarados no hay error', () => {
    const r = conf({ phaseLevels: [20, 40], phaseFactors: { CURVA_A: [0, 1, 2] } });
    expect(r.errors.some((e) => e.includes('phaseLevels'))).toBe(false);
  });

  it('sin tabla de fases no hay error: un juego sin fases es valido', () => {
    expect(conf({}).errors.some((e) => e.includes('phaseLevels'))).toBe(false);
  });
});
