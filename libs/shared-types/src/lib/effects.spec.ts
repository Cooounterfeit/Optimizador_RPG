import { describe, expect, it } from 'vitest';

import {
  EffectPointerSchema,
  checkEffectSelection,
  effectContributions,
  effectDefinition,
  effectName,
  effectPointer,
  formatEffect,
} from './effects.js';

const pointer = () =>
  EffectPointerSchema.parse({
    kind: 'effects',
    labels: { singular: 'Effect', plural: 'Effects', level: 'amplifier' },
    definitions: [
      { id: 'strength', name: 'Strength', kind: 'good', maxLevel: 2, exclusiveGroup: 'melee', perLevel: [{ stat: 'weaponDamage', perLevel: 3 }] },
      { id: 'weakness', name: 'Weakness', kind: 'bad', maxLevel: 2, exclusiveGroup: 'melee', perLevel: [{ stat: 'weaponDamage', perLevel: -2 }] },
      { id: 'absorption', name: 'Absorption', kind: 'good', maxLevel: 4, perLevel: [{ stat: 'maxHealth', base: 2, perLevel: 4 }] },
      { id: 'resistance', name: 'Resistance', kind: 'good', maxLevel: 4, declares: [{ id: 'resistanceLevel', label: 'Resistance level' }], perLevel: [{ contextValue: 'resistanceLevel', perLevel: 1 }] },
      { id: 'speed', name: 'Speed', kind: 'good', maxLevel: 1, immunityFrom: ['slowness'] },
    ],
  });

describe('EffectPointerSchema', () => {
  it('valida definiciones y aplica defaults', () => {
    const parsed = EffectPointerSchema.parse({
      kind: 'effects',
      definitions: [{ id: 'x', name: 'X', maxLevel: 1 }],
    });
    expect(parsed.definitions[0].kind).toBe('good');
    expect(parsed.definitions[0].perLevel).toEqual([]);
  });

  it('exige un maxLevel entero y positivo', () => {
    expect(
      EffectPointerSchema.safeParse({ kind: 'effects', definitions: [{ id: 'x', name: 'X', maxLevel: 0 }] })
        .success,
    ).toBe(false);
    expect(
      EffectPointerSchema.safeParse({ kind: 'effects', definitions: [{ id: 'x', name: 'X', maxLevel: 1.5 }] })
        .success,
    ).toBe(false);
  });

  it('rechaza un kind que no es effects', () => {
    expect(EffectPointerSchema.safeParse({ kind: 'modifiers', definitions: [] }).success).toBe(false);
  });
});

describe('effectPointer', () => {
  it('lee extensions.effects', () => {
    expect(effectPointer({ extensions: { effects: { kind: 'effects', definitions: [] } } })).not.toBeNull();
  });

  it('devuelve null si no hay extension', () => {
    expect(effectPointer({})).toBeNull();
    expect(effectPointer({ extensions: {} })).toBeNull();
  });

  it('devuelve null si la extension esta mal formada', () => {
    expect(effectPointer({ extensions: { effects: { kind: 'effects' } } })).toBeNull();
  });
});

describe('effectContributions', () => {
  const parsed = pointer();

  it('multiplica por el nivel', () => {
    const strength = effectDefinition(parsed, 'strength')!;
    expect(effectContributions(strength, 2)).toEqual([{ stat: 'weaponDamage', value: 6 }]);
  });

  it('suma base y perLevel', () => {
    const absorption = effectDefinition(parsed, 'absorption')!;
    expect(effectContributions(absorption, 1)).toEqual([{ stat: 'maxHealth', value: 6 }]);
    expect(effectContributions(absorption, 4)).toEqual([{ stat: 'maxHealth', value: 18 }]);
  });

  it('devuelve contextValue cuando la fila lo declara', () => {
    const resistance = effectDefinition(parsed, 'resistance')!;
    expect(effectContributions(resistance, 3)).toEqual([{ contextValue: 'resistanceLevel', value: 3 }]);
  });

  it('recorta el nivel al maximo declarado', () => {
    const strength = effectDefinition(parsed, 'strength')!;
    expect(effectContributions(strength, 99)).toEqual([{ stat: 'weaponDamage', value: 6 }]);
    expect(effectContributions(strength, 0)).toEqual([{ stat: 'weaponDamage', value: 3 }]);
  });

  it('un efecto de catalogo no aporta nada', () => {
    const speed = effectDefinition(parsed, 'speed')!;
    expect(effectContributions(speed, 1)).toEqual([]);
  });
});

describe('effectName / formatEffect', () => {
  const parsed = pointer();
  it('resuelve nombre y cae al id', () => {
    expect(effectName(parsed, 'strength')).toBe('Strength');
    expect(effectName(parsed, 'missing')).toBe('missing');
  });

  it('formatea nombre y nivel', () => {
    expect(formatEffect(parsed, { id: 'strength', level: 2 })).toBe('Strength 2');
  });
});

describe('checkEffectSelection', () => {
  const parsed = pointer();

  it('sin seleccion no hay problemas', () => {
    expect(checkEffectSelection(parsed, [])).toEqual([]);
    expect(checkEffectSelection(parsed, undefined)).toEqual([]);
  });

  it('sin declaracion avisa una sola vez', () => {
    const issues = checkEffectSelection(null, [{ id: 'strength', level: 1 }]);
    expect(issues.map((issue) => issue.code)).toEqual(['E_EFECTO_SIN_DECLARACION']);
  });

  it('rechaza un efecto desconocido', () => {
    expect(checkEffectSelection(parsed, [{ id: 'nope', level: 1 }]).map((i) => i.code)).toContain(
      'E_EFECTO_DESCONOCIDO',
    );
  });

  it('rechaza un nivel fuera de rango', () => {
    expect(checkEffectSelection(parsed, [{ id: 'strength', level: 3 }]).map((i) => i.code)).toContain(
      'E_EFECTO_NIVEL',
    );
  });

  it('rechaza dos del mismo grupo exclusivo', () => {
    const issues = checkEffectSelection(parsed, [
      { id: 'strength', level: 1 },
      { id: 'weakness', level: 1 },
    ]);
    expect(issues.map((i) => i.code)).toContain('E_EFECTO_EXCLUSIVO');
  });

  it('acepta efectos distintos sin grupo en comun', () => {
    expect(
      checkEffectSelection(parsed, [
        { id: 'strength', level: 2 },
        { id: 'absorption', level: 1 },
      ]),
    ).toEqual([]);
  });
});
