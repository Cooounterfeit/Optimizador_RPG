import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { validateTemplate } from './validate.js';

/**
 * Validacion del contexto y los enemigos.
 *
 * Lo que se comprueba aqui es lo que el motor NO puede detectar por si solo: un
 * dato que miente. El motor recorta y redondea para no romper la busqueda; el
 * validador es quien avisa de que el autor creyo declarar otra cosa.
 */

const base = (over: Partial<GameTemplate> = {}): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [
    { id: 'dmg', name: 'Damage', description: '', kind: 'linear', formula: 'atk' },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 10 } }],
  constrainableStats: ['atk'],
  ...over,
});

const codes = (t: GameTemplate) => validateTemplate(t).issues.map((i) => i.code);
const messages = (t: GameTemplate) => validateTemplate(t).issues.map((i) => i.message).join(' | ');

describe('contexto', () => {
  it('un contexto valido no produce problemas', () => {
    const r = validateTemplate(
      base({
        context: {
          values: { enemyDef: { label: 'Def', default: 50, min: 0, max: 200 } },
          conditionals: {},
        },
      }),
    );
    expect(r.ok).toBe(true);
  });

  it('una formula puede usar ctx_ y cond_ sin que el validador la rechace', () => {
    const r = validateTemplate(
      base({
        derived: [
          { id: 'factor', name: 'Factor', formula: '100 / (100 + ctx_enemyDef)' },
        ],
        objectives: [
          { id: 'dmg', name: 'Damage', description: '', kind: 'linear', formula: 'factor * atk' },
        ],
        context: {
          values: { enemyDef: { label: 'Def', default: 0, min: 0, max: 200 } },
          conditionals: { shield: { label: 'Shield', default: 0 } },
        },
      }),
    );
    expect(r.ok, messages(base())).toBe(true);
    expect(codes(base({ derived: [{ id: 'f', name: 'F', formula: 'ctx_nope' }] }))).toContain(
      'E_FORMULA',
    );
  });

  it('avisa si el valor por defecto queda fuera de su rango', () => {
    const r = validateTemplate(
      base({
        context: {
          values: { enemyDef: { label: 'Def', default: 500, min: 0, max: 200 } },
          conditionals: {},
        },
      }),
    );
    expect(r.ok).toBe(false);
    expect(messages(base({
      context: {
        values: { enemyDef: { label: 'Def', default: 500, min: 0, max: 200 } },
        conditionals: {},
      },
    }))).toContain('mayor que su maximo');
  });

  it('rechaza un rango invertido', () => {
    expect(
      codes(
        base({
          context: {
            values: { x: { label: 'X', default: 5, min: 10, max: 0 } },
            conditionals: {},
          },
        }),
      ),
    ).toContain('E_CONTEXTO');
  });

  it('avisa de un condicional que no es 0 ni 1', () => {
    // El motor lo redondea para no romper nada; el aviso es para el autor.
    const r = validateTemplate(
      base({
        context: { values: {}, conditionals: { shield: { label: 'Shield', default: 0.5 } } },
      }),
    );
    expect(r.issues.map((i) => i.code)).toContain('W_CONDICIONAL');
  });
});

describe('enemigos', () => {
  it('avisa si un enemigo usa un id que el contexto no declara', () => {
    const r = validateTemplate(
      base({
        context: { values: { enemyDef: { label: 'Def', default: 0 } }, conditionals: {} },
        enemies: {
          presets: [{ id: 'warden', name: 'Warden', stats: { enemyDef: 30, noExiste: 5 } }],
        },
      }),
    );
    expect(r.issues.map((i) => i.code)).toContain('W_ENEMIGO');
    expect(r.issues.map((i) => i.message).join(' ')).toContain('noExiste');
  });

  it('un enemigo coherente no produce avisos', () => {
    const r = validateTemplate(
      base({
        context: { values: { enemyDef: { label: 'Def', default: 0, max: 200 } }, conditionals: {} },
        enemies: { presets: [{ id: 'warden', name: 'Warden', stats: { enemyDef: 30 } }] },
      }),
    );
    expect(r.issues.filter((i) => i.code.startsWith('W_ENEMIGO'))).toHaveLength(0);
  });

  it('los presets no son obligatorios', () => {
    expect(validateTemplate(base({ enemies: { presets: [] } })).ok).toBe(true);
    expect(validateTemplate(base()).ok).toBe(true);
  });
});

describe('curvas alimentadas por contexto', () => {
  it('una curva cuyo input es ctx_ no avisa de que falta en el perfil', () => {
    // Es justo lo que se pretende: el valor no vive en el personaje.
    const r = validateTemplate(
      base({
        context: {
          values: { talent: { label: 'Talent', default: 10, min: 1, max: 15 } },
          conditionals: {},
        },
        derived: [
          {
            id: 'mult',
            name: 'Multiplier',
            formula: '0.5 + 0.05 * ctx_talent',
            curve: { input: 'ctx_talent', points: [[1, 0.55], [15, 1.25]] },
          },
        ],
        objectives: [
          { id: 'dmg', name: 'Damage', description: '', kind: 'linear', formula: 'mult * atk' },
        ],
      }),
    );
    const curveWarnings = r.issues.filter((i) => i.code === 'W_CURVA');
    expect(curveWarnings.map((i) => i.message).join(' ')).not.toContain('cuenta como 0');
  });
});
