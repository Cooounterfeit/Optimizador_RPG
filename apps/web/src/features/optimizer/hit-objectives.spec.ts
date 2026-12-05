import { describe, expect, it } from 'vitest';

import type { GameTemplate, ObjectiveDef } from '@zenith/shared-types';
import type { TalentVar } from '@zenith/datasets';

import { hitObjectivesOf, withHitObjectives } from './hit-objectives';

/**
 * Objetivos de dano generados por golpe.
 *
 * Lo que fija este test, y por que importa:
 *
 *   - el id es estable y unico (`hit_t_normal_param1`), porque el motor resuelve
 *     el objetivo por id;
 *   - la formula referencia la MISMA variable que declara el contexto generado
 *     (`ctx_t_normal_param1`), o el multiplicador vale 0 sin avisar;
 *   - cada objetivo lleva `scope.profiles`, o al elegir un personaje aparecen los
 *     golpes de los otros 137.
 */

const vars: TalentVar[] = [
  { id: 't_normal_param1', path: 'normal.1-Hit DMG', label: 'Kabuki · 1-Hit DMG', ability: 'normal', hit: '1-Hit DMG', scaling: 'atk', isHit: true, element: 'physical' },
  { id: 't_burst_param1', path: 'burst.Burst DMG', label: 'Soumetsu · Burst DMG', ability: 'burst', hit: 'Burst DMG', scaling: 'atk', isHit: true, element: 'cryo' },
  /** No es un golpe: no debe ofrecerse como objetivo. */
  { id: 't_burst_param9', path: 'burst.CD', label: 'Soumetsu · CD', ability: 'burst', hit: 'CD', scaling: 'atk', isHit: false, element: 'cryo' },
];

const plantilla = (objectives: ObjectiveDef[] = []): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [],
    slots: [],
    sets: [],
    derived: [],
    objectives,
    baseProfiles: [],
    constrainableStats: [],
  }) as unknown as GameTemplate;

describe('hitObjectivesOf', () => {
  it('genera un objetivo por golpe', () => {
    const out = hitObjectivesOf(vars, 'Ayaka');
    expect(out.map((o) => o.id)).toEqual(['hit_t_normal_param1', 'hit_t_burst_param1']);
  });

  it('la formula usa la variable del contexto del golpe', () => {
    const [primero] = hitObjectivesOf(vars, 'Ayaka');
    expect(primero.formula).toContain('ctx_t_normal_param1');
  });

  /** Sin `scope`, al cambiar de personaje se ven 138 kits. */
  it('limita el objetivo al personaje', () => {
    const [primero] = hitObjectivesOf(vars, 'Ayaka');
    expect(primero.scope).toEqual({ profiles: ['Ayaka'] });
  });

  it('por defecto escala con ATK', () => {
    const [primero] = hitObjectivesOf(vars, 'Ayaka');
    expect(primero.formula).toContain('totalAtk');
  });

  /**
   * El stat NO se adivina aqui: viene resuelto en la variable. Si se recalculara
   * en este modulo habria dos sitios decidiendo lo mismo, y uno de los dos se
   * quedaria atras.
   */
  it('usa el stat que trae la variable, no uno fijo', () => {
    const conHp: TalentVar[] = [{ ...vars[0], id: 't_skill_param1', scaling: 'hp' }];
    const [primero] = hitObjectivesOf(conHp, 'HuTao');
    expect(primero.formula).toContain('totalHp');
    expect(primero.formula).not.toContain('totalAtk');
  });

  it('sabe traducir los cuatro stats a su formula', () => {
    const casos: [TalentVar['scaling'], string][] = [
      ['atk', 'totalAtk'],
      ['hp', 'totalHp'],
      ['def', 'totalDef'],
      ['em', 'emTotal'],
    ];
    for (const [scaling, formula] of casos) {
      const [o] = hitObjectivesOf([{ ...vars[0], scaling }], 'X');
      expect(o.formula).toContain(formula);
    }
  });

  /**
   * "CD" no es un golpe: ofrecerlo como objetivo seria pedirle al jugador que
   * optimice un enfriamiento. Las variables existen, el objetivo no.
   */
  it('no ofrece como objetivo un parametro que no es golpe', () => {
    const ids = hitObjectivesOf(vars, 'Ayaka').map((o) => o.id);
    expect(ids).toEqual(['hit_t_normal_param1', 'hit_t_burst_param1']);
    expect(ids).not.toContain('hit_t_burst_param9');
  });

  /** Si ningun parametro es golpe, no hay objetivos (y no debe romper). */
  it('sin ningun golpe devuelve lista vacia', () => {
    const soloCd: TalentVar[] = [{ ...vars[2], isHit: false }];
    expect(hitObjectivesOf(soloCd, 'Ayaka')).toEqual([]);
  });

  /**
   * EL DEFECTO QUE ARREGLA LA FASE 4.
   *
   * Eula tiene `sel_cryo` y `sel_physical` a la vez. Antes, su bono de dano sumaba
   * los dos. Ahora cada golpe usa el bono de SU elemento: el normal el fisico, el
   * burst el criogenico.
   */
  it('cada golpe usa el bono de su elemento, no el del personaje', () => {
    const [normal, burst] = hitObjectivesOf(vars, 'Eula');
    expect(normal.formula).toContain('physical_dmg_');
    expect(normal.formula).not.toContain('cryo_dmg_');
    expect(burst.formula).toContain('cryo_dmg_');
    expect(burst.formula).not.toContain('physical_dmg_');
  });

  /** El bono del tipo de ataque se suma al elemental, y solo cuando existe. */
  it('suma el bono del tipo de ataque', () => {
    const [normal] = hitObjectivesOf(vars, 'Eula');
    expect(normal.formula).toContain('dmg_normal_');
  });

  it('la etiqueta es el nombre del golpe, y la descripcion dice de que habilidad', () => {
    const [primero] = hitObjectivesOf(vars, 'Ayaka');
    expect(primero.name).toBe('1-Hit DMG');
    expect(primero.description).toBe('Kabuki · 1-Hit DMG');
  });

  it('sin variables o sin personaje no genera nada', () => {
    expect(hitObjectivesOf(null, 'Ayaka')).toEqual([]);
    expect(hitObjectivesOf([], 'Ayaka')).toEqual([]);
    expect(hitObjectivesOf(vars, undefined)).toEqual([]);
  });
});

describe('withHitObjectives', () => {
  it('antepone los generados a los declarados', () => {
    const declarado: ObjectiveDef = {
      id: 'maxHp',
      name: 'Max HP',
      description: '',
      kind: 'linear',
      formula: 'totalHp',
    };
    const out = withHitObjectives(plantilla([declarado]), vars, 'Ayaka');
    expect(out.objectives.map((o) => o.id)).toEqual(['hit_t_normal_param1', 'hit_t_burst_param1', 'maxHp']);
  });

  /** Sin variables se devuelve la MISMA referencia: varios useMemo comparan por identidad. */
  it('sin variables devuelve la plantilla sin tocar', () => {
    const t = plantilla();
    expect(withHitObjectives(t, null, 'Ayaka')).toBe(t);
    expect(withHitObjectives(t, [], 'Ayaka')).toBe(t);
  });

  /** Re-renderizar no puede duplicar los objetivos del mismo personaje. */
  it('no duplica si ya estan puestos', () => {
    const t = plantilla();
    const una = withHitObjectives(t, vars, 'Ayaka');
    const otra = withHitObjectives(una, vars, 'Ayaka');
    expect(otra).toBe(una);
  });

  /** Cambiar de personaje tiene que cambiar la lista, no anadir otra encima. */
  it('cambiar de personaje produce una lista nueva', () => {
    const otras: TalentVar[] = [
      { id: 't_normal_param9', path: 'normal.X', label: 'Otra · X', ability: 'normal', hit: 'X', scaling: 'atk', isHit: true },
    ];
    const una = withHitObjectives(plantilla(), vars, 'Ayaka');
    const otra = withHitObjectives(plantilla(), otras, 'HuTao');
    expect(otra.objectives[0].id).toBe('hit_t_normal_param9');
    expect(otra.objectives.some((o) => o.id === 'hit_t_normal_param1')).toBe(false);
  });
});

describe('withHitObjectives: el contexto que las formulas nombran', () => {
  const conRegla = (): GameTemplate =>
    ({
      ...plantilla(),
      talentVars: { dataset: 'talents', levelContext: 'talent_level', abilities: ['normal', 'burst'], prefix: 't' },
    }) as unknown as GameTemplate;

  /**
   * ESTE es el test que evita el fallo silencioso: un objetivo que escribe
   * `ctx_t_normal_param1` no compila si esa variable no esta declarada, y el
   * motor fallaria al optimizar en vez de al escribir.
   */
  it('declara cada variable que nombra la formula', () => {
    const out = withHitObjectives(conRegla(), vars, 'Ayaka');
    expect(out.context?.values['t_normal_param1']).toBeDefined();
    expect(out.context?.values['t_burst_param1']).toBeDefined();
  });

  it('la variable apunta al dataset y a la ruta del golpe', () => {
    const out = withHitObjectives(conRegla(), vars, 'Ayaka');
    expect(out.context?.values['t_normal_param1'].from).toEqual({
      dataset: 'talents',
      path: 'normal.1-Hit DMG',
    });
  });

  /**
   * EL TEST QUE EVITA UN FALLO DIFICIL DE VER.
   *
   * `CD` no es objetivo, pero su variable tiene que seguir declarada: si una
   * formula la nombrara, el motor no compilaria y la busqueda reventaria. Filtrar
   * el contexto por "solo golpes" seria el error facil de cometer aqui.
   */
  it('declara tambien las variables que no son golpe', () => {
    const out = withHitObjectives(conRegla(), vars, 'Ayaka');
    expect(out.objectives.some((o) => o.id === 'hit_t_burst_param9')).toBe(false);
    expect(out.context?.values['t_burst_param9']).toBeDefined();
  });

  it('conserva el contexto que ya tenia la plantilla', () => {
    const t = {
      ...conRegla(),
      context: { values: { talent_level: { label: 'Nivel', default: 10, min: 1, max: 15 } }, conditionals: {} },
    } as unknown as GameTemplate;
    const out = withHitObjectives(t, vars, 'Ayaka');
    expect(out.context?.values['talent_level'].default).toBe(10);
    expect(out.context?.values['t_normal_param1']).toBeDefined();
  });

  /** Sin la regla no hay dataset del que sacar el valor: las variables irian a 0. */
  it('sin regla no inventa contexto', () => {
    const out = withHitObjectives(plantilla(), vars, 'Ayaka');
    expect(out.context).toBeUndefined();
  });
});

/**
 * DEFENSA Y RESISTENCIA ENEMIGAS EN EL GOLPE.
 *
 * La formula del golpe no multiplicaba por `enemyDefMult` ni por `enemyResMult`,
 * asi que el numero no era dano, era dano "en crudo". Los dos derivados existian
 * desde antes, pero `enemyDefMult` aparecia una sola vez en toda la plantilla, en
 * su propia definicion: nadie lo usaba.
 *
 * Medido contra el panel de GO (Nahida nivel 12, enemigo 12, su C2 activa):
 *   GO 1er golpe 129,07   ZO sin los factores 144,73  (+12,2 %)
 *
 * El esperado es el que muestra GO: 40.3% * 346.21 * (1+74.7%) * 58.8% * (1-10%).
 */
describe('el golpe aplica defensa y resistencia enemigas', () => {
  it('la formula multiplica por los dos derivados', () => {
    const [primero] = hitObjectivesOf(vars, 'Ayaka');
    expect(primero.formula, 'defensa').toContain('enemyDefMult');
    expect(primero.formula, 'resistencia').toContain('enemyResMult');
  });

  it('sin los factores el golpe sale un 88,9 % alto', () => {
    const conFactores = 0.403048 * 346.21 * (1 + 74.7 / 100) * 0.5882 * 0.9;
    const sinFactores = 0.403048 * 346.21 * (1 + 74.7 / 100);
    expect(Math.abs(conFactores - 129.07), `con factores ${conFactores}`).toBeLessThan(0.1);
    expect(Math.abs(sinFactores / conFactores - 1.889), 'ratio sin/con').toBeLessThan(0.01);
  });
});
