import { describe, expect, it } from 'vitest';

import { evaluar } from './evaluar.js';
import { explainBuild, solve, solveBruteForceTop } from './optimizer.js';
import { EFFECT_SLOT, prepareRequest } from './resolve.js';
import { validateTemplate } from './validate.js';
import type { GameTemplate, SolveRequest } from '@zenith/shared-types';

const effects = () => ({
  kind: 'effects' as const,
  definitions: [
    { id: 'strength', name: 'Strength', maxLevel: 2, perLevel: [{ stat: 'weaponDamage', perLevel: 3 }] },
    { id: 'absorption', name: 'Absorption', maxLevel: 4, perLevel: [{ stat: 'maxHealth', base: 2, perLevel: 4 }] },
    {
      id: 'resistance',
      name: 'Resistance',
      maxLevel: 4,
      declares: [{ id: 'resistanceLevel', label: 'Resistance level', default: 0 }],
      perLevel: [{ contextValue: 'resistanceLevel', perLevel: 1 }],
    },
    { id: 'strength2', name: 'Strength II', maxLevel: 2, exclusiveGroup: 'melee', perLevel: [{ stat: 'weaponDamage', perLevel: 1 }] },
    { id: 'weakness', name: 'Weakness', maxLevel: 2, exclusiveGroup: 'melee', perLevel: [{ stat: 'weaponDamage', perLevel: -2 }] },
    { id: 'speed', name: 'Speed', maxLevel: 1, immunityFrom: ['slowness'] },
    { id: 'slowness', name: 'Slowness', maxLevel: 2, perLevel: [{ stat: 'weaponDamage', perLevel: -5 }] },
  ],
});

const template = (withEffects = true): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'effects-resolve',
  name: 'Effects resolve',
  description: '',
  stats: [
    { id: 'weaponDamage', name: 'Weapon damage', unit: 'flat' },
    { id: 'maxHealth', name: 'Max health', unit: 'flat' },
  ],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [{ id: 'resistanceBonus', name: 'Resistance bonus', formula: 'ctx_resistanceLevel * 2' }],
  objectives: [
    {
      id: 'dmg',
      name: 'Damage',
      description: '',
      kind: 'nonlinear',
      formula: 'weaponDamage + base_maxHealth + maxHealth + resistanceBonus',
    },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: { weaponDamage: 0, maxHealth: 20 } }],
  constrainableStats: [],
  selfTests: [],
  ...(withEffects ? { extensions: { effects: effects() } } : {}),
});

const sword = { id: 'sword', slot: 'weapon', setId: null, name: 'Sword', stats: { weaponDamage: 10 } };

const request = (overrides: Partial<SolveRequest> = {}): SolveRequest => ({
  template: template(),
  items: [sword],
  profileId: 'p',
  objectiveId: 'dmg',
  constraints: [],
  topN: 1,
  ...overrides,
});

const scoreOf = (overrides: Partial<SolveRequest> = {}) => {
  const r = solve(request(overrides));
  return r.builds[0].score;
};

describe('prepareRequest · efectos', () => {
  it('con declares y sin efectos, solo se fusiona el contexto', () => {
    const req = request();
    const prepared = prepareRequest(req);
    expect(prepared.items).toBe(req.items);
    expect((prepared.template.context as { values: Record<string, unknown> }).values.resistanceLevel).toBeDefined();
  });

  it('sin extension de efectos devuelve la misma peticion', () => {
    const req = request({ template: template(false), effects: [{ id: 'strength', level: 1 }] });
    expect(prepareRequest(req)).toBe(req);
  });

  it('una stat suma en una pieza sintetica de efectos', () => {
    const prepared = prepareRequest(request({ effects: [{ id: 'strength', level: 2 }] }));
    const added = prepared.items.find((item) => item.id === EFFECT_SLOT);
    expect(added?.stats).toEqual({ weaponDamage: 6 });
    expect(added?.setId).toBeNull();
    expect(prepared.template.slots.some((slot) => slot.id === EFFECT_SLOT)).toBe(true);
  });

  it('un contextValue escribe el contexto sin prefijo', () => {
    const prepared = prepareRequest(request({ effects: [{ id: 'resistance', level: 3 }] }));
    expect(prepared.context).toEqual({ resistanceLevel: 3 });
    expect(prepared.items.find((item) => item.id === EFFECT_SLOT)).toBeUndefined();
  });

  it('no muta la peticion original', () => {
    const req = request({ effects: [{ id: 'strength', level: 1 }] });
    prepareRequest(req);
    expect(req.items).toHaveLength(1);
    expect(req.template.slots).toHaveLength(1);
  });
});

describe('solve · efectos', () => {
  it('sin efectos el puntaje es el de siempre', () => {
    // 10 de arma + 20 de base; el contexto sin efectos vale 0.
    expect(scoreOf()).toBe(30);
    expect(scoreOf({ effects: [] })).toBe(30);
  });

  it('una stat por nivel cambia el resultado', () => {
    expect(scoreOf({ effects: [{ id: 'strength', level: 1 }] })).toBe(33);
    expect(scoreOf({ effects: [{ id: 'strength', level: 2 }] })).toBe(36);
  });

  it('suma base y perLevel', () => {
    // maxHealth 20 + (2 + 4 * 4) = 38, mas 10 de arma.
    expect(scoreOf({ effects: [{ id: 'absorption', level: 4 }] })).toBe(48);
  });

  it('un contextValue llega a la formula del derivado', () => {
    // 10 + 20 + 3 * 2.
    expect(scoreOf({ effects: [{ id: 'resistance', level: 3 }] })).toBe(36);
  });

  it('recorta el nivel al maximo declarado', () => {
    expect(scoreOf({ effects: [{ id: 'strength', level: 99 }] })).toBe(36);
  });

  it('ignora un efecto que la plantilla no declara', () => {
    expect(scoreOf({ effects: [{ id: 'ghost', level: 1 }] })).toBe(30);
  });

  it('el primero del grupo exclusivo gana y el resto se descarta', () => {
    const ganaPrimero = solve(request({ effects: [{ id: 'strength2', level: 2 }, { id: 'weakness', level: 2 }] }));
    expect(ganaPrimero.builds[0].finalStats.weaponDamage).toBe(12);
    expect(ganaPrimero.builds[0].score).toBe(32);

    const ganaSegundo = solve(request({ effects: [{ id: 'weakness', level: 2 }, { id: 'strength2', level: 2 }] }));
    expect(ganaSegundo.builds[0].finalStats.weaponDamage).toBe(6);
    expect(ganaSegundo.builds[0].score).toBe(26);
  });

  it('la inmunidad anula el efecto listado', () => {
    const without = solve(request({ effects: [{ id: 'slowness', level: 2 }] }));
    expect(without.builds[0].finalStats.weaponDamage).toBe(0);

    const withSpeed = solve(request({ effects: [{ id: 'speed', level: 1 }, { id: 'slowness', level: 2 }] }));
    expect(withSpeed.builds[0].finalStats.weaponDamage).toBe(10);
  });

  it('la ranura sintetica no aparece en el resultado', () => {
    const r = solve(request({ effects: [{ id: 'strength', level: 2 }] }));
    expect(r.builds[0].itemIds).toEqual(['sword']);
    expect(r.stats.candidatesPerSlot.some((c) => c.slotId === EFFECT_SLOT)).toBe(false);
  });

  it('el puntaje coincide con explainBuild', () => {
    const req = request({ effects: [{ id: 'strength', level: 2 }, { id: 'resistance', level: 2 }] });
    const r = solve(req);
    const b = r.builds[0];
    const vars = explainBuild(
      req.template,
      'p',
      'dmg',
      b.finalStats,
      undefined,
      r.stats.context,
      undefined,
      req.effects,
    );
    expect(vars.get('dmg')).toBeCloseTo(b.score, 9);
  });

  it('el optimo coincide con la fuerza bruta', () => {
    const req = request({ effects: [{ id: 'strength', level: 2 }, { id: 'absorption', level: 2 }] });
    const exact = solve(req).builds[0];
    const brute = solveBruteForceTop(req)[0];
    expect(brute.score).toBeCloseTo(exact.score, 9);
    expect(brute.itemIds).toEqual(exact.itemIds);
  });

  it('con varias piezas la busqueda sigue eligiendo la mejor', () => {
    const req = request({
      items: [sword, { id: 'axe', slot: 'weapon', setId: null, name: 'Axe', stats: { weaponDamage: 4 } }],
      effects: [{ id: 'strength', level: 2 }],
    });
    expect(solve(req).builds[0].itemIds).toEqual(['sword']);
  });
});

describe('evaluar · efectos', () => {
  it('sin efectos da el mismo numero que antes', () => {
    const e = evaluar(template(), [sword], { weapon: 'sword' }, 'p', {});
    expect(typeof e).not.toBe('string');
    if (typeof e === 'string') return;
    expect(e.finalStats.weaponDamage).toBe(10);
  });

  it('refleja una stat y un contexto activos', () => {
    const e = evaluar(
      template(),
      [sword],
      { weapon: 'sword' },
      'p',
      {},
      { effects: [{ id: 'strength', level: 2 }, { id: 'resistance', level: 2 }] },
    );
    expect(typeof e).not.toBe('string');
    if (typeof e === 'string') return;
    expect(e.finalStats.weaponDamage).toBe(16);
    expect(e.vars.get('ctx_resistanceLevel')).toBe(2);
    expect(e.objetivos.dmg).toBe(40);
  });
});

describe('validateTemplate · declares', () => {
  it('una formula puede leer un contexto que solo declara un efecto', () => {
    const r = validateTemplate(template());
    expect(r.issues.map((i) => i.code)).not.toContain('E_VAR');
    expect(r.issues.filter((i) => i.severity === 'error'), JSON.stringify(r.issues)).toEqual([]);
  });

  it('sin el declares, la misma formula falla', () => {
    const r = validateTemplate(template(false));
    expect(r.issues.map((i) => i.code)).toContain('E_VAR');
  });
});
