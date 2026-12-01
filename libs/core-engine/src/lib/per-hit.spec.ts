import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { curveFormula } from './curves.js';
import { solve } from './optimizer.js';

/**
 * Dano por golpe sin tocar el motor
 * =================================
 * La pregunta abierta del plan: se puede calcular el dano de UNA habilidad
 * (con su multiplicador de talento, su escala de ataque, su bono de reaccion)
 * sin anadir nada especifico al motor?
 *
 * La respuesta, comprobada aqui, es que SI, y sin anadir una sola linea de
 * codigo nueva al motor. Todo lo necesario ya existia:
 *
 *  - el nivel de talento es CONTEXTO (`ctx_talent`), que ya es un valor con
 *    rango y no cuesta nada en la busqueda (rango [v,v], cero dimensiones);
 *  - la tabla de escalado del talento es una CURVA por tramos, que
 *    `curveFormula()` convierte en `clamp()` encadenados: monotonos, asi que la
 *    cota sigue siendo de esquina;
 *  - el multiplicador entra como derivado y el dano por golpe como objetivo.
 *
 * La plantilla de abajo es generica: no nombra ningun juego. Podria ser un gacha,
 * un ARPG o un juego de mesa con atributos.
 */

/** Una tabla de escalado como la que trae cualquier juego con niveles. */
const TALENT_CURVE = {
  input: 'ctx_talent',
  points: [
    [1, 100],
    [2, 108],
    [3, 116],
    [4, 124],
    [5, 132],
    [6, 140],
    [7, 150],
    [8, 160],
    [9, 170],
    [10, 180],
  ] as [number, number][],
};

const plantilla = (): GameTemplate => {
  const talento = curveFormula({ stats: [] }, TALENT_CURVE);
  return {
    schemaVersion: '0.1',
    gameId: 'golpe',
    name: 'Golpe',
    description: 'Dano de una habilidad con escalado de talento. Generico.',
    stats: [
      { id: 'atkFlat', name: 'Flat attack', unit: 'flat' },
      { id: 'atkPct', name: 'Attack %', unit: 'percent' },
      { id: 'critRate', name: 'Crit rate', unit: 'percent' },
      { id: 'critDmg', name: 'Crit damage', unit: 'percent' },
      { id: 'em', name: 'Elemental mastery', unit: 'flat' },
      { id: 'dmgBonus', name: 'Damage bonus', unit: 'percent' },
    ],
    slots: [{ id: 'weapon', name: 'Weapon' }],
    sets: [],
    derived: [
      // Ataque total: la base viene del perfil, las piezas suman plano y %.
      { id: 'totalAtk', name: 'Total attack', formula: 'base_baseAtk + atkFlat + base_baseAtk * atkPct / 100' },
      // El multiplicador de la habilidad sale de la tabla de talento.
      { id: 'talentMult', name: 'Talent multiplier', formula: `(${talento}) / 100` },
      // Dano base de la habilidad ANTES de critico ni reaccion.
      { id: 'hitBase', name: 'Hit base', formula: 'totalAtk * talentMult' },
      // Multiplicador de critico promedio: 1 + tasa * dano.
      { id: 'critMult', name: 'Crit multiplier', formula: '1 + critRate / 100 * critDmg / 100' },
      // Bono de reaccion con rendimientos decrecientes (forma de campana).
      { id: 'reactionMult', name: 'Reaction multiplier', formula: '1 + 2.78 * em / (em + 1400)' },
      // Bono de dano elemental, que es aditivo con el ataque pero multiplicativo aparte.
      { id: 'dmgMult', name: 'Damage multiplier', formula: '1 + dmgBonus / 100' },
      // Y el golpe final, que es el objetivo.
      {
        id: 'hitDamage',
        name: 'Hit damage',
        formula: 'hitBase * critMult * reactionMult * dmgMult',
      },
    ],
    objectives: [
      {
        id: 'hit',
        name: 'Damage per hit',
        description: 'Dano de un golpe de la habilidad, con critico promedio.',
        kind: 'nonlinear',
        formula: 'hitDamage',
      },
      {
        id: 'crit',
        name: 'Damage on crit',
        description: 'El golpe cuando sale critico. No es un promedio: es el pico.',
        kind: 'nonlinear',
        formula: 'hitBase * (1 + critDmg / 100) * reactionMult * dmgMult',
      },
    ],
    baseProfiles: [
      {
        id: 'hero',
        name: 'Hero',
        base: { baseAtk: 800, atkFlat: 100, atkPct: 0, critRate: 5, critDmg: 50, em: 0, dmgBonus: 0 },
      },
    ],
    constrainableStats: ['critRate', 'critDmg', 'em', 'atkPct'],
    context: {
      values: {
        talentLevel: { label: 'Talent level', default: 1, min: 1, max: 10 },
      },
      conditionals: {},
    },
  };
};

const piezas: Item[] = [
  { id: 'w1', slot: 'weapon', setId: null, name: 'Sword', level: 20, stats: { atkFlat: 300, atkPct: 20 } },
  { id: 'w2', slot: 'weapon', setId: null, name: 'Axe', level: 20, stats: { critRate: 25, critDmg: 30 } },
  { id: 'w3', slot: 'weapon', setId: null, name: 'Bow', level: 20, stats: { em: 200, dmgBonus: 40 } },
];

/**
 * El nivel de talento entra como contexto. `curveFormula` deja pasar sin tocar
 * los nombres que ya empiezan por `ctx_`, asi que la curva se declara con el
 * nombre PREFIJADO y no hace falta ningun puente: la convencion del contrato ya
 * une la tabla con el contexto.
 */
const conTalento = (): GameTemplate => {
  const t = plantilla();
  const tabla = { ...TALENT_CURVE, input: 'ctx_talentLevel' };
  return {
    ...t,
    derived: t.derived.map((d) =>
      d.id === 'talentMult' ? { ...d, formula: `(${curveFormula({ stats: [] }, tabla)}) / 100` } : d,
    ),
  };
};

describe('dano por golpe con talentos, sin codigo nuevo en el motor', () => {
  it('la tabla de talento se convierte en una formula de clamp encadenados', () => {
    const f = curveFormula({ stats: [] }, TALENT_CURVE);
    // Monotona por construccion: cada tramo es `m * (clamp(x, a, b) - a)`.
    expect(f).toContain('clamp');
    expect(f).not.toContain('if');
  });

  it('el dano del golpe CRECE con el nivel de talento', () => {
    const bajo = solve({
      template: conTalento(),
      items: piezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 1 },
    });
    const alto = solve({
      template: conTalento(),
      items: piezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 10 },
    });
    console.log(
      `[golpe] talento 1 -> ${bajo.builds[0].score.toFixed(2)} | talento 10 -> ${alto.builds[0].score.toFixed(2)}`,
    );

    // La tabla va de 100 a 180: el golpe al talento 10 es 1,8x el del talento 1.
    expect(alto.builds[0].score / bajo.builds[0].score).toBeCloseTo(1.8, 6);
  });

  it('subir el talento no cambia QUE pieza es mejor', () => {
    /**
     * Propiedad importante: el nivel de talento escala el dano de forma
     * uniforme, asi que no debe cambiar el optimo. Si lo cambiara, seria que el
     * multiplicador no es realmente un factor comun — una senal de que la
     * formula esta mal montada.
     */
    const a = solve({
      template: conTalento(),
      items: piezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 1 },
    });
    const b = solve({
      template: conTalento(),
      items: piezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 10 },
    });
    expect(b.builds[0].itemIds).toEqual(a.builds[0].itemIds);
  });

  it('el objetivo "al critico" y el "promedio" eligen distinto, y por que', () => {
    /**
     * La distincion que el usuario exigio: promedio y pico son preguntas
     * distintas, y por eso existen por separado.
     *
     * El caso que las separa, con dos piezas y sin nada mas:
     *
     *   A: 100 % de critico, 100 % de dano critico -> promedio 2x, pico 2x
     *   B: 0 % de critico, 250 % de dano critico   -> promedio 1x, pico 3,5x
     *
     * B gana el pico y A gana el promedio. Si la app tuviera un solo objetivo
     * "de dano", tendria que elegir uno de los dos y el otro seria imposible de
     * preguntar. Aqui se comprueba que se pueden preguntar los dos.
     */
    const t = conTalento();
    const dosPiezas: Item[] = [
      { id: 'crit', slot: 'weapon', setId: null, name: 'Crit', level: 20, stats: { critRate: 100, critDmg: 100 } },
      { id: 'peak', slot: 'weapon', setId: null, name: 'Peak', level: 20, stats: { critRate: 0, critDmg: 250 } },
    ];

    const promedio = solve({
      template: t,
      items: dosPiezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 10 },
    });
    const pico = solve({
      template: t,
      items: dosPiezas,
      profileId: 'hero',
      objectiveId: 'crit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 10 },
    });
    console.log(
      `[golpe] promedio elige ${promedio.builds[0].itemIds[0]} | pico elige ${pico.builds[0].itemIds[0]}`,
    );

    expect(promedio.builds[0].itemIds[0]).toBe('crit');
    expect(pico.builds[0].itemIds[0]).toBe('peak');
  });

  it('el talento como contexto no degrada la cota', () => {
    // Un contexto de valor fijo es un punto, no una dimension: la cota sigue
    // siendo de esquina y la busqueda no se encarece.
    const r = solve({
      template: conTalento(),
      items: piezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 2,
      context: { talentLevel: 10 },
    });
    expect(r.stats.bound).toBe('monotono');
    expect(r.stats.provenOptimal).toBe(true);
  });

  it('la curva es segura por intervalos: no rompe la monotonia', () => {
    /**
     * La duda del plan era si una tabla por tramos obligaria a cotar por
     * intervalos. No lo hace: `clamp` es monotono, y la suma de monotonos es
     * monotona. La comprobacion es que el optimo sigue demostrado.
     */
    const r = solve({
      template: conTalento(),
      items: piezas,
      profileId: 'hero',
      objectiveId: 'hit',
      constraints: [],
      topN: 1,
      context: { talentLevel: 5 },
    });
    expect(r.stats.bound).toBe('monotono');
  });
});
