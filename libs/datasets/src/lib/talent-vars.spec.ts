import { describe, expect, it } from 'vitest';

import { talentContextValues, talentVarsOf, type TalentVarsRule } from './talent-vars.js';

/**
 * Materializar un contexto por cada parametro de talento.
 *
 * POR QUE ESTOS TESTS
 * -------------------
 * El motor resuelve `ctx_*` desde `from.path` + `talentValues`, y eso ya esta
 * probado en `talent-context.spec.ts`. Lo que NO estaba probado es generar esas
 * variables a partir del dataset, que es donde vive el riesgo real:
 *
 *   - el id de la variable tiene que ser estable y unico;
 *   - `index` NO sirve como posicion (Ayaka: `5-Hit DMG` en `param7`, `index 6`);
 *   - la ruta generada tiene que ser EXACTAMENTE la que arma `talentsOf`, o el
 *     motor no encuentra nada y el dano sale 0 sin avisar.
 */

const regla: TalentVarsRule = {
  dataset: 'talents',
  levelContext: 'talent_level',
  abilities: ['normal', 'skill', 'burst'],
  prefix: 't',
};

const dataset = {
  entries: [
    {
      id: 10000002,
      name: 'Kamisato Ayaka',
      abilities: {
        normal: {
          name: 'Kamisato Art: Kabuki',
          params: [
            { id: '1-Hit DMG', param: 'param1', values: [0.45, 0.49] },
            /** El caso que rompe: el hueco de `index` respecto de `param`. */
            { id: '5-Hit DMG', param: 'param7', values: [0.72, 0.78] },
          ],
        },
        skill: { name: 'Kamisato Art: Hyouka', params: [{ id: 'Skill DMG', param: 'param1', values: [2.39] }] },
        burst: { name: 'Kamisato Art: Soumetsu', params: [] },
        passive: { name: 'Amatsumi Kunitsumi', params: [{ id: 'Bonus', param: 'param1', values: [30] }] },
      },
    },
    { name: 'Hu Tao', abilities: { normal: { params: [{ id: 'Charged Attack DMG', param: 'param2', values: [1.3] }] } } },
  ],
};

describe('talentVarsOf', () => {
  it('genera una variable por parametro con valores', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    const ids = vars.map((v) => v.id);
    expect(ids).toEqual(['t_normal_param1', 't_normal_param7', 't_skill_param1']);
  });

  /**
   * El id sale de `param`, no de `index` ni de la posicion en el array. Si se
   * usara la posicion, `5-Hit DMG` seria `param2` y dos personajes distintos
   * compartirian id con significados distintos.
   */
  it('usa el nombre del parametro, no su posicion', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    expect(vars.find((v) => v.hit === '5-Hit DMG')?.id).toBe('t_normal_param7');
  });

  /** La ruta tiene que ser la misma que produce `talentsOf`, o no resuelve. */
  it('produce la ruta habilidad.parametro', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    expect(vars[0].path).toBe('normal.1-Hit DMG');
    expect(vars[1].path).toBe('normal.5-Hit DMG');
  });

  it('solo materializa las habilidades de la regla', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    expect(vars.some((v) => v.ability === 'passive')).toBe(false);
  });

  it('separa habilidad y golpe en la etiqueta', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    expect(vars[0].label).toBe('Kamisato Art: Kabuki · 1-Hit DMG');
  });

  /** La plantilla usa `HuTao`; el dataset, "Hu Tao". */
  it('encuentra al personaje aunque el id venga sin espacios', () => {
    expect(talentVarsOf(dataset, 'HuTao', regla).map((v) => v.id)).toEqual(['t_normal_param2']);
  });

  it('devuelve vacio si el personaje no esta o el dataset falta', () => {
    expect(talentVarsOf(dataset, 'Nadie', regla)).toEqual([]);
    expect(talentVarsOf(null, 'Hu Tao', regla)).toEqual([]);
    expect(talentVarsOf({ entries: [] }, 'Hu Tao', regla)).toEqual([]);
  });

  it('hitPatterns convierte en golpe un parametro que no dice DMG', () => {
    const d = {
      entries: [
        {
          id: 1,
          name: 'X',
          abilities: {
            normal: { name: 'N', params: [{ id: 'Aimed Shot', unit: 'percent', values: [1] }] },
          },
        },
      ],
    };
    const conPatron = talentVarsOf(d, 'X', { ...regla, hitPatterns: ['Aimed Shot'] });
    const sinPatron = talentVarsOf(d, 'X', regla);
    expect(sinPatron[0]?.isHit).toBe(false);
    expect(conPatron[0]?.isHit).toBe(true);
  });

  /** Una habilidad sin params no debe producir una variable vacia. */
  it('omite habilidades sin parametros', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    expect(vars.some((v) => v.id.startsWith('t_burst'))).toBe(false);
  });

  /**
   * `physicalAbilities` SALE DE LA PLANTILLA, NO DEL MODULO.
   *
   * `normal`/`charged`/`plunge` son los golpes fisicos de UN juego de accion. Una
   * plantilla sin ataque cargado, o con dos normales, no podia decirlo: la lista
   * estaba cableada en `hit-element.ts`. Aqui se fija el enhebrado de la regla
   * hasta la variable, que es lo que se pierde si alguien olvida pasarla.
   */
  it('physicalAbilities decide que golpes son fisicos', () => {
    const base = { sel_cryo: 1 };

    const porDefecto = talentVarsOf(dataset, 'Kamisato Ayaka', regla, { base });
    expect(porDefecto.find((v) => v.ability === 'normal')?.element, 'normal por defecto').toBe('physical');
    expect(porDefecto.find((v) => v.ability === 'skill')?.element, 'skill por defecto').toBe('cryo');

    const declarada = talentVarsOf(dataset, 'Kamisato Ayaka', { ...regla, physicalAbilities: ['skill'] }, { base });
    expect(declarada.find((v) => v.ability === 'normal')?.element, 'normal con la regla').toBe('cryo');
    expect(declarada.find((v) => v.ability === 'skill')?.element, 'skill con la regla').toBe('physical');
  });

  it('ignora parametros sin serie de valores', () => {
    const conNulos = {
      entries: [
        { name: 'X', abilities: { normal: { params: [{ id: 'A', param: 'param1', values: null }] } } },
      ],
    };
    expect(talentVarsOf(conNulos, 'X', regla)).toEqual([]);
  });
});

describe('talentContextValues', () => {
  it('declara `from` con el dataset y la ruta, y default 0', () => {
    const vars = talentVarsOf(dataset, 'Kamisato Ayaka', regla);
    const ctx = talentContextValues(regla, vars);
    expect(ctx['t_normal_param1']).toEqual({
      label: 'Kamisato Art: Kabuki · 1-Hit DMG',
      default: 0,
      min: 0,
      max: 1000,
      from: { dataset: 'talents', path: 'normal.1-Hit DMG' },
    });
  });

  /**
   * El techo no es 100. Un multiplicador de talento puede pasar de 1, y Ayaka
   * a nivel 15 da 1.22 en su primer golpe: recortarlo a 100 truncaria el valor
   * en silencio.
   */
  it('no recorta un multiplicador mayor que 1', () => {
    const ctx = talentContextValues(regla, talentVarsOf(dataset, 'Kamisato Ayaka', regla));
    expect(ctx['t_normal_param1'].max).toBeGreaterThan(1);
  });
});
