import { describe, expect, it } from 'vitest';

import type { ObjectiveDef } from '@zenith/shared-types';

import {
  agruparObjetivos,
  etiquetaDeGrupo,
  GRUPO_GENERAL,
  grupoDe,
  ordenDeGrupos,
} from './objective-groups';

/**
 * Agrupacion del selector de objetivos.
 *
 * Con ~14 golpes por personaje, un desplegable plano de 20 entradas no se lee.
 * Agrupar por habilidad es lo que hace utilizable el selector, y el riesgo es
 * que un objetivo caiga en el grupo equivocado y no se encuentre.
 *
 * LA HABILIDAD ES UN DATO: `TalentVar.ability`, que viene de las habilidades que
 * declara la plantilla (`talentVars.abilities`). Aqui no hay `normal`/`skill`/
 * `burst` cableados: las pruebas usan tambien nombres de otro juego para que se
 * note.
 */

const objetivo = (id: string): ObjectiveDef =>
  ({ id, name: id, description: '', kind: 'nonlinear', formula: 'x' }) as ObjectiveDef;

/** Una variable de talento con lo minimo que mira la agrupacion. */
const variable = (id: string, ability: string) => ({ id, ability });

const gacha = { abilities: ['normal', 'skill', 'burst'] };

describe('grupoDe', () => {
  it('usa la habilidad que declara la variable de talento', () => {
    const opciones = { talentVars: [variable('t_normal_param1', 'normal')] };
    expect(grupoDe(objetivo('hit_t_normal_param1'), opciones)).toBe('normal');
  });

  // Un juego que llama de otra forma a sus habilidades agrupa con SUS nombres.
  it('agrupa con las habilidades de la plantilla, no con tres nombres fijos', () => {
    const opciones = {
      abilities: ['combo', 'ultimate'],
      talentVars: [variable('x_combo_param1', 'combo')],
    };
    expect(grupoDe(objetivo('hit_x_combo_param1'), opciones)).toBe('combo');
  });

  /** Sin variables a mano se mira el id, con las habilidades DECLARADAS. */
  it('sin variables usa las habilidades declaradas y el id del golpe', () => {
    expect(grupoDe(objetivo('hit_t_normal_param1'), gacha)).toBe('normal');
    expect(grupoDe(objetivo('hit_t_burst_param3'), gacha)).toBe('burst');
    expect(grupoDe(objetivo('hit_x_skill_param1'), gacha)).toBe('skill');
  });

  it('gana la habilidad mas larga cuando una contiene a otra', () => {
    expect(
      grupoDe(objetivo('hit_t_normalAttack_param1'), {
        abilities: ['normal', 'normalAttack'],
      }),
    ).toBe('normalAttack');
  });

  it('los objetivos de la plantilla no son golpes: van al grupo general', () => {
    expect(grupoDe(objetivo('maxHp'), gacha)).toBe(GRUPO_GENERAL);
    expect(grupoDe(objetivo('dps'), gacha)).toBe(GRUPO_GENERAL);
    expect(grupoDe(objetivo('reaction_swirl'), gacha)).toBe(GRUPO_GENERAL);
  });

  /** Sin habilidades declaradas no hay nada que reconocer: todo a general. */
  it('sin habilidades declaradas todo cae en el grupo general', () => {
    expect(grupoDe(objetivo('hit_t_normal_param1'))).toBe(GRUPO_GENERAL);
    expect(grupoDe(objetivo('hit_t_burst_param1'), { abilities: [] })).toBe(GRUPO_GENERAL);
  });
});

describe('agruparObjetivos', () => {
  it('agrupa y respeta el orden declarado de las habilidades', () => {
    const grupos = agruparObjetivos(
      [objetivo('maxHp'), objetivo('hit_t_burst_param1'), objetivo('hit_t_normal_param1')],
      gacha,
    );
    expect(grupos.map((g) => g.grupo)).toEqual(['normal', 'burst', GRUPO_GENERAL]);
  });

  /** Dentro del grupo se conserva el orden de llegada: 1-Hit antes que 2-Hit. */
  it('conserva el orden dentro del grupo', () => {
    const grupos = agruparObjetivos(
      [
        objetivo('hit_t_normal_param1'),
        objetivo('hit_t_normal_param2'),
        objetivo('hit_t_normal_param3'),
      ],
      gacha,
    );
    expect(grupos[0].objetivos.map((o) => o.id)).toEqual([
      'hit_t_normal_param1',
      'hit_t_normal_param2',
      'hit_t_normal_param3',
    ]);
  });

  /** Un `optgroup` vacio se pinta como una etiqueta que no lleva a nada. */
  it('no devuelve grupos vacios', () => {
    expect(agruparObjetivos([objetivo('maxHp')], gacha).map((g) => g.grupo)).toEqual([
      GRUPO_GENERAL,
    ]);
  });

  it('una lista vacia da cero grupos', () => {
    expect(agruparObjetivos([], gacha)).toEqual([]);
  });

  it('cada grupo trae su etiqueta', () => {
    expect(agruparObjetivos([objetivo('hit_t_skill_param1')], gacha)[0].etiqueta).toBe(
      'Elemental skill',
    );
    expect(agruparObjetivos([objetivo('maxHp')], gacha)[0].etiqueta).toBe('General');
  });

  /**
   * Un grupo que aparece sin estar declarado se sigue mostrando: perder los
   * objetivos de una habilidad sin declarar seria peor que el desorden.
   */
  it('un grupo no declarado se muestra igual, antes del general', () => {
    const grupos = agruparObjetivos(
      [objetivo('maxHp'), objetivo('hit_t_extra_param1')],
      { abilities: ['normal'], talentVars: [variable('t_extra_param1', 'extra')] },
    );
    expect(grupos.map((g) => g.grupo)).toEqual(['extra', GRUPO_GENERAL]);
  });

  it('el orden de grupos son las habilidades declaradas y el general al final', () => {
    expect(ordenDeGrupos(gacha)).toEqual(['normal', 'skill', 'burst', GRUPO_GENERAL]);
    expect(ordenDeGrupos({ abilities: ['combo'] })).toEqual(['combo', GRUPO_GENERAL]);
    expect(ordenDeGrupos()).toEqual([GRUPO_GENERAL]);
  });
});

describe('etiquetaDeGrupo', () => {
  it('usa el texto de la UI cuando lo hay', () => {
    expect(etiquetaDeGrupo('burst')).toBe('Elemental burst');
    expect(etiquetaDeGrupo(GRUPO_GENERAL)).toBe('General');
  });

  /** Lo que la UI no sabe nombrar se ensena CRUDO, no se inventa un nombre. */
  it('lo que no esta en el copy se muestra con su id', () => {
    expect(etiquetaDeGrupo('combo')).toBe('combo');
  });
});
