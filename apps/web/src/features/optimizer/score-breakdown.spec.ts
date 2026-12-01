import { describe, expect, it } from 'vitest';

import type { BuildResult, GameTemplate } from '@zenith/shared-types';

import { formulaVariables, hasBreakdown, scoreBreakdown } from './score-breakdown';

/**
 * Desglose del puntaje
 * ====================
 * Lo que se fija: se leen las variables que la formula USA, se omiten los ceros,
 * y NO se inventan porcentajes de "cuanto aporta cada una" — una formula
 * multiplicativa no se reparte en sumandos.
 */

const tpl = (): GameTemplate =>
  ({
    gameId: 't',
    name: 'T',
    stats: [
      { id: 'atk', name: 'ATK', unit: 'flat' },
      { id: 'critRate_', name: 'Crit Rate', unit: 'percent' },
      { id: 'critDMG_', name: 'Crit DMG', unit: 'percent' },
    ],
    slots: [],
    sets: [],
    derived: [
      { id: 'totalAtk', name: 'Total ATK', formula: 'atk' },
      { id: 'critMult', name: 'Crit multiplier', formula: '1 + critDMG_/100' },
    ],
    objectives: [],
    constrainableStats: [],
    baseProfiles: [],
  }) as unknown as GameTemplate;

const build = (patch: Partial<BuildResult> = {}): BuildResult =>
  ({
    score: 100,
    itemIds: [],
    finalStats: { atk: 2000, critRate_: 50, critDMG_: 100 },
    derivedStats: { totalAtk: 2200, critMult: 2 },
    activeSets: [],
    ...patch,
  }) as BuildResult;

describe('formulaVariables', () => {
  it('saca las variables y descarta las funciones', () => {
    const v = formulaVariables('min(totalAtk, 3000) * critMult + if(atk > 0, 1, 2)');
    expect(v).toContain('totalAtk');
    expect(v).toContain('critMult');
    expect(v).toContain('atk');
    expect(v).not.toContain('min');
    expect(v).not.toContain('if');
  });

  it('no repite variables', () => {
    expect(formulaVariables('atk + atk * atk')).toEqual(['atk']);
  });

  it('ignora los numeros', () => {
    expect(formulaVariables('atk * 2 + 3.5')).toEqual(['atk']);
  });
});

describe('scoreBreakdown', () => {
  it('da el valor de cada variable que la formula usa', () => {
    const filas = scoreBreakdown(tpl(), 'totalAtk * critMult', build());
    const porId = new Map(filas.map((f) => [f.id, f.value]));
    expect(porId.get('totalAtk')).toBe(2200);
    expect(porId.get('critMult')).toBe(2);
  });

  it('usa el nombre visible de la estadistica', () => {
    const filas = scoreBreakdown(tpl(), 'atk', build());
    expect(filas[0].label).toBe('ATK');
  });

  it('usa el nombre de la derivada', () => {
    const filas = scoreBreakdown(tpl(), 'critMult', build());
    expect(filas[0].label).toBe('Crit multiplier');
  });

  it('omite lo que vale cero', () => {
    const b = build({ finalStats: { atk: 2000, critRate_: 0, critDMG_: 0 }, derivedStats: { critMult: 1 } });
    const filas = scoreBreakdown(tpl(), 'atk + critRate_ + critDMG_ + critMult', b);
    expect(filas.map((f) => f.id)).toEqual(['atk', 'critMult']);
  });

  it('omite lo que no conoce en vez de inventarlo', () => {
    // `fantasma` no esta ni en finalStats ni en derivedStats.
    const filas = scoreBreakdown(tpl(), 'atk + fantasma', build());
    expect(filas.map((f) => f.id)).toEqual(['atk']);
  });

  it('ordena por magnitud: lo que mas pesa, arriba', () => {
    const b = build({ finalStats: { atk: 10, critRate_: 500, critDMG_: 3 }, derivedStats: {} });
    const filas = scoreBreakdown(tpl(), 'atk + critRate_ + critDMG_', b);
    expect(filas[0].id).toBe('critRate_');
  });

  it('marca si viene de las estadisticas o de las derivadas', () => {
    const filas = scoreBreakdown(tpl(), 'atk + critMult', build());
    expect(filas.find((f) => f.id === 'atk')?.fromStats).toBe(true);
    expect(filas.find((f) => f.id === 'critMult')?.fromStats).toBe(false);
  });

  it('no inventa porcentajes de aporte', () => {
    // La forma no tiene campos de porcentaje: es a proposito.
    const filas = scoreBreakdown(tpl(), 'totalAtk * critMult', build());
    for (const fila of filas) {
      expect(Object.keys(fila).sort()).toEqual(['fromStats', 'id', 'label', 'value']);
    }
  });
});

describe('hasBreakdown', () => {
  it('una sola variable no necesita desglose', () => {
    expect(hasBreakdown([{ id: 'a', label: 'A', value: 1, fromStats: true }])).toBe(false);
  });

  it('dos o mas si', () => {
    expect(
      hasBreakdown([
        { id: 'a', label: 'A', value: 1, fromStats: true },
        { id: 'b', label: 'B', value: 2, fromStats: true },
      ]),
    ).toBe(true);
  });
});
