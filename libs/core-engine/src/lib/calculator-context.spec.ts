import { describe, expect, it } from 'vitest';

import type { DamageCalculator, GameTemplate } from '@zenith/shared-types';

import { evaluateCalculator } from './calculator.js';
import { explainBuild, solve } from './optimizer.js';

/**
 * La calculadora y el motor comparten el CONTEXTO, no las variables de build
 * ========================================================================
 * Es la razon por la que el plan pedia que `evaluateCalculator` viera el
 * contexto: sin eso el autor escribe la defensa del enemigo dos veces —una en el
 * campo del formulario y otra en el contexto— y los numeros de la calculadora y
 * del optimizador dejan de coincidir sin que nadie lo note.
 *
 * Lo que NO comparten son las variables de build (`atk`, `base_atk`): esas
 * describen una build concreta y la calculadora no conoce ninguna.
 */

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [
    { id: 'factor', name: 'Factor', formula: '100 / (100 + ctx_enemyDef)' },
  ],
  objectives: [
    // El objetivo del motor escalado por `atk`; la calculadora lleva el ataque
    // como campo, que es como se usa de verdad: el jugador dice cuanto tiene.
    { id: 'dmg', name: 'Damage', description: '', kind: 'linear', formula: 'atk * factor' },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 100 } }],
  constrainableStats: [],
  context: {
    values: { enemyDef: { label: 'Enemy defence', default: 0, min: 0, max: 200 } },
    conditionals: { shield: { label: 'Shield up', default: 0 } },
  },
  damageCalculator: {
    title: 'Damage',
    fields: [{ id: 'atk', label: 'Attack', min: 0 }],
    outputs: [
      { id: 'dmg', label: 'Damage', formula: 'atk * 100 / (100 + ctx_enemyDef) * if(cond_shield, 1.5, 1)' },
    ],
  },
};

/** La plantilla declara la calculadora; esto evita repetir el `!` en cada uso. */
const calculator = (): DamageCalculator => {
  const found = plantilla.damageCalculator;
  if (!found) throw new Error('la plantilla de prueba tiene que declarar la calculadora');
  return found;
};

describe('calculadora con contexto', () => {
  it('puede usar ctx_ y cond_', () => {
    const calc = evaluateCalculator(
      calculator(),
      { atk: 100 },
      { ctx_enemyDef: 100, cond_shield: 1 },
    );
    // 100 × (100/200) × 1,5 = 75
    expect(calc.outputs[0].value).toBeCloseTo(75, 9);
  });

  it('sin contexto, una formula que lo usa falla en vez de inventarse un valor', () => {
    // Es el comportamiento correcto: el motor tampoco se inventa el contexto.
    // Una calculadora que devolviera 0 daria un numero plausible y falso.
    expect(() => evaluateCalculator(calculator(), { atk: 100 })).toThrow(
      /ctx_enemyDef|Variable desconocida/,
    );
  });

  it('un campo y una clave de contexto con el mismo nombre no colisionan', () => {
    // `atk` (campo) y `ctx_enemyDef` (contexto) viven en espacios distintos.
    const calc = evaluateCalculator(
      calculator(),
      { atk: 50 },
      { ctx_enemyDef: 0, cond_shield: 0 },
    );
    expect(calc.outputs[0].value).toBeCloseTo(50, 9);
  });

  it('una clave sin prefijo se toma como valor, que es el caso mayoritario', () => {
    const conPrefijo = evaluateCalculator(
      calculator(),
      { atk: 100 },
      { ctx_enemyDef: 100, cond_shield: 0 },
    );
    const sinPrefijo = evaluateCalculator(
      calculator(),
      { atk: 100 },
      { enemyDef: 100, cond_shield: 0 },
    );
    expect(conPrefijo.outputs[0].value).toBeCloseTo(sinPrefijo.outputs[0].value, 9);
  });
});

describe('explainBuild tambien recibe los talentos', () => {
  /**
   * Sin `talentValues`, cada `ctx_<talento>` cae a su `default` (0): el score se
   * calculo con el coeficiente real y el desglose dice 0. Dos verdades distintas
   * sobre el mismo numero, que es justo lo que este modulo existe para evitar.
   */
  const conTalento: GameTemplate = {
    ...plantilla,
    /** El nivel de talento lo declara la plantilla: no hay defecto. */
    talentVars: { dataset: 'talents', levelContext: 'talent_level', abilities: ['skill'], prefix: 't_' },
    context: {
      values: {
        enemyDef: { label: 'Enemy defence', default: 0, min: 0, max: 200 },
        t_skill_param1: {
          label: 'Coefficient',
          default: 0,
          min: 0,
          max: 100,
          from: { dataset: 'talents', path: 'skill' },
        },
      },
      conditionals: {},
    },
    objectives: [
      {
        id: 'dmg',
        name: 'Damage',
        description: '',
        kind: 'linear',
        formula: '(atk + base_atk) * ctx_t_skill_param1',
      },
    ],
  };

  /** `talentValueAt` indexa con `nivel - 1`: nivel 1 lee la primera posicion. */
  const talentValues = { skill: [3.2912] };

  it('el desglose usa el mismo coeficiente que el score', () => {
    const search = solve({
      template: conTalento,
      items: [{ id: 'w', slot: 'weapon', setId: null, name: 'W', stats: { atk: 0 } }],
      profileId: 'hero',
      objectiveId: 'dmg',
      constraints: [],
      topN: 1,
      context: { talent_level: 1 },
      talentValues,
    });
    const explicado = explainBuild(
      conTalento,
      'hero',
      'dmg',
      search.builds[0].finalStats,
      undefined,
      { talent_level: 1 },
      talentValues,
    );
    expect(explicado.get('ctx_t_skill_param1')).toBeCloseTo(3.2912, 9);
    expect(explicado.get('dmg')).toBeCloseTo(search.builds[0].score, 9);
  });
});

describe('el motor tambien lee su contexto', () => {
  it('solve y explainBuild coinciden con el mismo contexto', () => {
    const context = { enemyDef: 150 };
    const search = solve({
      template: plantilla,
      items: [{ id: 'w', slot: 'weapon', setId: null, name: 'W', stats: { atk: 0 } }],
      profileId: 'hero',
      objectiveId: 'dmg',
      constraints: [],
      topN: 1,
      context,
    });
    const explained = explainBuild(
      plantilla,
      'hero',
      'dmg',
      search.builds[0].finalStats,
      undefined,
      context,
    );
    expect(explained.get('dmg')).toBeCloseTo(search.builds[0].score, 9);
  });
});
