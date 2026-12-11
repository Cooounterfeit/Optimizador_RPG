import { describe, expect, it } from 'vitest';

import { validateTemplate } from './validate.js';
import type { Issue } from './validate.js';

const baseTemplate = (extensions?: Record<string, unknown>, context?: unknown) => ({
  schemaVersion: '0.1',
  gameId: 'effects-test',
  name: 'Effects test',
  description: '',
  stats: [
    { id: 'weaponDamage', name: 'Weapon damage', unit: 'flat' },
    { id: 'maxHealth', name: 'Max health', unit: 'flat' },
  ],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [
    { id: 'dmg', name: 'Damage', description: '', kind: 'nonlinear', formula: 'weaponDamage + maxHealth' },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: { weaponDamage: 0, maxHealth: 20 } }],
  constrainableStats: [],
  selfTests: [],
  ...(context ? { context } : {}),
  ...(extensions ? { extensions } : {}),
});

interface TestEffects {
  kind: 'effects';
  definitions: {
    id: string;
    name: string;
    maxLevel: number;
    kind?: 'good' | 'bad';
    exclusiveGroup?: string;
    immunityFrom?: string[];
    declares?: { id: string; label: string }[];
    perLevel?: { stat?: string; contextValue?: string; base?: number; perLevel?: number }[];
  }[];
}

const effects = (): TestEffects => ({
  kind: 'effects',
  definitions: [
    { id: 'strength', name: 'Strength', maxLevel: 2, perLevel: [{ stat: 'weaponDamage', perLevel: 3 }] },
    { id: 'weakness', name: 'Weakness', maxLevel: 2, exclusiveGroup: 'melee', perLevel: [{ stat: 'weaponDamage', perLevel: -2 }] },
    { id: 'strength2', name: 'Strength II', maxLevel: 2, exclusiveGroup: 'melee', perLevel: [{ stat: 'weaponDamage', perLevel: 1 }] },
    { id: 'absorption', name: 'Absorption', maxLevel: 4, perLevel: [{ stat: 'maxHealth', base: 2, perLevel: 4 }] },
  ],
});

const codes = (result: ReturnType<typeof validateTemplate>) => result.issues.map((issue) => issue.code);
const errors = (result: ReturnType<typeof validateTemplate>) =>
  result.issues.filter((issue: Issue) => issue.severity === 'error');
const withTest = (template: Record<string, unknown>, test: Record<string, unknown>) => ({
  ...template,
  selfTests: [
    {
      name: 't',
      profileId: 'p',
      objectiveId: 'dmg',
      items: [{ id: 'sw', slot: 'weapon', setId: null, name: 'Sword', stats: {} }],
      ...test,
    },
  ],
});

describe('validateTemplate · efectos', () => {
  it('una plantilla que no es un objeto no revienta antes de E_ROOT', () => {
    expect(codes(validateTemplate(null))).toContain('E_ROOT');
  });

  it('sin extensions.effects no cambia nada', () => {
    const r = validateTemplate(baseTemplate());
    expect(codes(r).filter((code) => code.startsWith('E_EFECTO'))).toEqual([]);
    expect(codes(r).filter((code) => code.startsWith('W_EFECTO'))).toEqual([]);
  });

  it('una declaracion valida no da errores', () => {
    const r = validateTemplate(baseTemplate({ effects: effects() }));
    expect(errors(r), JSON.stringify(r.issues)).toHaveLength(0);
  });

  it('rechaza una extension declarada pero fuera de contrato', () => {
    const r = validateTemplate(baseTemplate({ effects: { kind: 'effects' } }));
    expect(codes(r)).toContain('E_EFECTO_FORMA');
  });

  it('rechaza un id repetido', () => {
    const bad = effects();
    bad.definitions.push({ id: 'strength', name: 'Otra', maxLevel: 1 });
    expect(codes(validateTemplate(baseTemplate({ effects: bad })))).toContain('E_EFECTO_ID');
  });

  it('rechaza maxLevel invalido (lo atrapa el contrato)', () => {
    const bad = effects();
    bad.definitions[0].maxLevel = 0;
    expect(codes(validateTemplate(baseTemplate({ effects: bad })))).toContain('E_EFECTO_FORMA');
  });

  it('rechaza una estadistica inexistente', () => {
    const bad = effects();
    bad.definitions[0].perLevel = [{ stat: 'nope', perLevel: 1 }];
    expect(codes(validateTemplate(baseTemplate({ effects: bad })))).toContain('E_EFECTO_STAT');
  });

  it('rechaza una fila sin destino o con dos', () => {
    const sinDestino = effects();
    sinDestino.definitions[0].perLevel = [{ perLevel: 1 }];
    expect(codes(validateTemplate(baseTemplate({ effects: sinDestino })))).toContain('E_EFECTO_DESTINO');

    const dosDestinos = effects();
    dosDestinos.definitions[0].perLevel = [{ stat: 'weaponDamage', contextValue: 'x', perLevel: 1 }];
    expect(codes(validateTemplate(baseTemplate({ effects: dosDestinos })))).toContain('E_EFECTO_DESTINO');
  });

  it('rechaza un contextValue que nadie declara', () => {
    const bad = effects();
    bad.definitions[0].perLevel = [{ contextValue: 'ghost', perLevel: 1 }];
    const r = validateTemplate(baseTemplate({ effects: bad }));
    expect(codes(r)).toContain('E_EFECTO_CONTEXTO');
    expect(errors(r).length).toBeGreaterThan(0);
  });

  it('acepta un contextValue que la plantilla declara en context', () => {
    const ok = effects();
    ok.definitions[0].perLevel = [{ contextValue: 'enemyLevel', perLevel: 1 }];
    const r = validateTemplate(
      baseTemplate({ effects: ok }, { values: { enemyLevel: { label: 'Enemy level', default: 1 } } }),
    );
    expect(codes(r)).not.toContain('E_EFECTO_CONTEXTO');
  });

  it('acepta un contextValue que el propio efecto declara', () => {
    const ok = effects();
    ok.definitions[0].declares = [{ id: 'resistanceLevel', label: 'Resistance level' }];
    ok.definitions[0].perLevel = [{ contextValue: 'resistanceLevel', perLevel: 1 }];
    const r = validateTemplate(baseTemplate({ effects: ok }));
    expect(codes(r)).not.toContain('E_EFECTO_CONTEXTO');
    expect(errors(r), JSON.stringify(r.issues)).toHaveLength(0);
  });

  it('avisa si el efecto escribe un condicional', () => {
    const bad = effects();
    bad.definitions[0].perLevel = [{ contextValue: 'critMode', perLevel: 1 }];
    const r = validateTemplate(
      baseTemplate({ effects: bad }, { conditionals: { critMode: { label: 'Crit mode', default: 0 } } }),
    );
    expect(codes(r)).toContain('W_EFECTO_CONDICIONAL');
  });

  it('rechaza una inmunidad que apunta a un efecto inexistente', () => {
    const bad = effects();
    bad.definitions[0].immunityFrom = ['ghost'];
    expect(codes(validateTemplate(baseTemplate({ effects: bad })))).toContain('E_EFECTO_INMUNIDAD');
  });

  it('avisa de un grupo exclusivo con un solo miembro', () => {
    const single: TestEffects = {
      kind: 'effects',
      definitions: [{ id: 'lone', name: 'Lone', maxLevel: 1, exclusiveGroup: 'solo-group' }],
    };
    expect(codes(validateTemplate(baseTemplate({ effects: single })))).toContain('I_EFECTO_GRUPO_SOLO');
  });

  it('rechaza una autoprueba con efectos sin declaracion', () => {
    const r = validateTemplate(withTest(baseTemplate(), { effects: [{ id: 'strength', level: 1 }] }));
    expect(codes(r)).toContain('E_EFECTO_SIN_DECLARACION');
  });

  it('rechaza una autoprueba con un nivel fuera de rango', () => {
    const r = validateTemplate(
      withTest(baseTemplate({ effects: effects() }), { effects: [{ id: 'strength', level: 9 }] }),
    );
    expect(codes(r)).toContain('E_EFECTO_NIVEL');
  });

  it('rechaza una autoprueba con dos efectos del mismo grupo', () => {
    const r = validateTemplate(
      withTest(baseTemplate({ effects: effects() }), {
        effects: [{ id: 'weakness', level: 1 }, { id: 'strength2', level: 1 }],
      }),
    );
    expect(codes(r)).toContain('E_EFECTO_EXCLUSIVO');
  });

  it('una autoprueba con efectos validos no agrega problemas de efectos', () => {
    const r = validateTemplate(
      withTest(baseTemplate({ effects: effects() }), {
        effects: [{ id: 'strength', level: 2 }],
        expectScore: 0,
        tolerance: 1e9,
      }),
    );
    expect(codes(r).filter((code) => code.startsWith('E_EFECTO'))).toEqual([]);
  });
});
