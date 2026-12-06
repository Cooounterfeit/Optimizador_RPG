import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * LOS EFECTOS DE STAT DE `declaradas` SE APLICAN.
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * `declaradas` tenia esquema, validacion y hasta auditoria, pero **ningun consumidor**:
 * nadie leia `template.declaradas` en el motor. Declarar una pasiva "ATK +20 %" no
 * cambiaba ningun numero, y el silencio era completo.
 *
 * El primer consumidor que escribi tampoco servia: aplicaba el bono a la BASE antes de
 * que `evaluateFull` la reescribiera con `totals` en cada hoja, asi que se perdia en la
 * primera evaluacion. Esta prueba existe porque el codigo "compilaba" en las dos
 * versiones rotas.
 *
 * QUE SE COMPRUEBA, Y POR QUE NO ES LO OBVIO
 * ------------------------------------------
 * No basta con que el numero suba: tiene que subir COMO SUMA. `atk_` es un stat
 * acumulativo cuyo valor es un porcentaje, asi que dos bonos se suman entre ellos:
 *
 *   20 % + 20 %  ->  x1,40 sobre la base     (suma)
 *   (1,20 * 1,20) ->  x1,44                   (producto, MAL)
 *
 * La diferencia es pequena en un caso y crece con cada pasiva, que es exactamente el
 * tipo de error que no se nota hasta que hay veinte declaradas.
 */
describe('declaradas: los efectos de stat llegan al motor', () => {
  /** Plantilla minima: un stat porcentual y un objetivo que lo expone. */
  const plantilla = (declaradas?: GameTemplate['declaradas']): GameTemplate =>
    ({
      schemaVersion: '0.1',
      gameId: 'g',
      name: 'G',
      description: '',
      stats: [{ id: 'atk_', name: 'ATK%', unit: 'percent', aggregate: 'sum', group: 'offense' }],
      slots: [],
      sets: [],
      derived: [],
      objectives: [
        { id: 'bonus', name: 'Bonus', kind: 'linear', monotonic: true, decimals: 2, formula: 'atk_' },
      ],
      baseProfiles: [{ id: 'p', name: 'P', base: { atk_: 0, level: 90, ascension: 6, constellation: 0 } }],
      constrainableStats: [],
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      context: { values: {}, conditionals: { activo: { label: 'Activo', default: 0 } } },
      ...(declaradas ? { declaradas } : {}),
    }) as unknown as GameTemplate;

  const valor = (t: GameTemplate, objetivo = 'bonus', context?: Record<string, number>): number => {
    const r = solve({
      template: t,
      items: [],
      profileId: 'p',
      objectiveId: objetivo,
      constraints: [],
      topN: 1,
      skills: {},
      ...(context ? { context } : {}),
    });
    return r.builds?.[0]?.score ?? NaN;
  };

  const pasiva = (efectos: unknown[], requires?: Record<string, number>) => ({
    p: [{ id: 'x', name: 'X', ...(requires ? { requires } : {}), effects: efectos }],
  });

  it('sin declaradas no cambia nada', () => {
    expect(valor(plantilla())).toBe(0);
  });

  it('una pasiva de +20 % ATK se aplica', () => {
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }]) as never);
    expect(valor(t), 'atk_ con +20').toBeCloseTo(20, 6);
  });

  it('dos pasivas se SUMAN, no se multiplican', () => {
    /**
     * 20 + 20 = 40, no 1,2 * 1,2. Si se multiplicaran, el resultado seria 44 y este
     * aserto lo delataria.
     */
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }, { kind: 'stat', statId: 'atk_', value: 20 }]) as never);
    expect(valor(t), 'suma').toBeCloseTo(40, 6);
    expect(valor(t), 'no es el producto').not.toBeCloseTo(44, 1);
  });

  it('respeta `requires.ascension`: con ascension baja no cuenta', () => {
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }], { ascension: 6 }) as never);
    /** El perfil esta en ascension 6, asi que si cuenta. */
    expect(valor(t)).toBeCloseTo(20, 6);

    /** Y con ascension 3 no. */
    const bajo = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }], { ascension: 6 }) as never);
    (bajo.baseProfiles[0].base as Record<string, number>).ascension = 3;
    expect(valor(bajo), 'ascension 3 < 6').toBe(0);
  });

  it('respeta el condicional: apagado no cuenta, encendido si', () => {
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20, conditional: 'activo' }]) as never);
    expect(valor(t, 'bonus', { activo: 0 }), 'apagado').toBe(0);
    expect(valor(t, 'bonus', { activo: 1 }), 'encendido').toBeCloseTo(20, 6);
  });

  it('los efectos flatDamage y resShred NO se aplican como stat', () => {
    /**
     * Esos dos se consumen en la formula del golpe y en `enemyResMult`. Si se sumaran
     * aqui, un `flatDamage` de 0,0139 acabaria como "0,0139 % ATK" y ademas se
     * aplicaria dos veces.
     */
    const t = plantilla(
      pasiva([
        { kind: 'flatDamage', hpScalePct: 0.0139, abilities: ['normal'] },
        { kind: 'resShred', resShredPct: 20 },
      ]) as never,
    );
    expect(valor(t), 'no se cuentan como stat').toBe(0);
  });
});
