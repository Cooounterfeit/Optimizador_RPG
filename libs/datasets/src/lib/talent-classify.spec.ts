import { describe, expect, it } from 'vitest';

import { isHitDamage, motivoDeExclusion } from './talent-classify.js';

/**
 * Que cuenta como golpe de dano.
 *
 * Los casos NO son inventados: salen de `talents.json`. Cada uno es un
 * parametro que existe de verdad con ese nombre.
 */

describe('isHitDamage', () => {
  it('acepta un golpe normal', () => {
    expect(isHitDamage({ id: '1-Hit DMG', unit: 'percent' })).toBe(true);
    expect(isHitDamage({ id: 'Charged Attack DMG', unit: 'percent' })).toBe(true);
    expect(isHitDamage({ id: 'Burst DMG', unit: 'percent' })).toBe(true);
  });

  /** El nombre tiene que declarar DMG: un enfriamiento no es un golpe. */
  it('rechaza lo que no menciona DMG', () => {
    expect(isHitDamage({ id: 'CD', unit: 'flat' })).toBe(false);
    expect(isHitDamage({ id: 'Energy Cost', unit: 'flat' })).toBe(false);
    expect(isHitDamage({ id: 'Shield Duration', unit: 'flat' })).toBe(false);
    expect(isHitDamage({ id: 'Radius', unit: 'flat' })).toBe(false);
  });

  /**
   * "Wave Momentum DMG Bonus" menciona DMG y es un BONO. Sin la exclusion, el
   * selector ofreceria optimizar un bono como si fuera un golpe.
   */
  it('rechaza un bono', () => {
    expect(isHitDamage({ id: 'Wave Momentum DMG Bonus', unit: 'percent' })).toBe(false);
    expect(isHitDamage({ id: 'Burst DMG Increase', unit: 'percent' })).toBe(false);
  });

  it('rechaza una duracion de dano', () => {
    expect(isHitDamage({ id: 'DMG Duration', unit: 'flat' })).toBe(false);
  });

  it('rechaza una reduccion', () => {
    expect(isHitDamage({ id: 'DMG Reduction', unit: 'percent' })).toBe(false);
  });

  /**
   * El escudo de Noelle se llama "DMG Absorption" (160 % DEF + 769). Absorber
   * dano no es hacer dano. Aparecio en el CONTROL INVERSO: un parametro que el
   * clasificador aceptaba y que su propio nombre deberia haber desmentido.
   */
  it('rechaza la absorcion de dano de un escudo (Noelle)', () => {
    expect(isHitDamage({ id: 'DMG Absorption (1/2)', unit: 'percent' })).toBe(false);
    expect(isHitDamage({ id: 'Shield DMG Absorption (1/2)', unit: 'percent' })).toBe(false);
  });

  /** Un multiplicador de dano siempre es porcentaje. */
  it('rechaza un flat aunque mencione DMG', () => {
    expect(isHitDamage({ id: 'Extra DMG', unit: 'flat' })).toBe(false);
  });

  /**
   * Sin `unit` se acepta: el nombre ya dijo que es dano, y rechazarlo dejaria
   * golpes fuera con datasets que no declaran la unidad.
   */
  it('sin unit se fia del nombre', () => {
    expect(isHitDamage({ id: 'Skill DMG' })).toBe(true);
  });

  /** La comparacion de palabras es por inclusion, no por igualdad. */
  it('detecta la palabra dentro de un nombre largo', () => {
    expect(isHitDamage({ id: 'Kamisato Art: Soumetsu DMG', unit: 'percent' })).toBe(true);
  });

  it('no distingue mayusculas', () => {
    expect(isHitDamage({ id: 'burst dmg', unit: 'percent' })).toBe(true);
  });
});

describe('motivoDeExclusion', () => {
  it('un golpe no tiene motivo', () => {
    expect(motivoDeExclusion({ id: '1-Hit DMG', unit: 'percent' })).toBeNull();
  });

  /** Sirve para revisar que las exclusiones no se comen golpes reales. */
  it('dice que palabra lo excluyo', () => {
    expect(motivoDeExclusion({ id: 'DMG Bonus', unit: 'percent' })).toContain('Bonus');
  });

  it('distingue "no menciona DMG" de "excluido"', () => {
    expect(motivoDeExclusion({ id: 'Energy Cost', unit: 'flat' })).toBe('no menciona DMG');
  });

  it('dice cuando la unidad es el motivo', () => {
    expect(motivoDeExclusion({ id: 'Extra DMG', unit: 'flat' })).toContain('unidad flat');
  });
});
