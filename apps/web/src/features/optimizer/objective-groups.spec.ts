import { describe, expect, it } from 'vitest';

import type { ObjectiveDef } from '@zenith/shared-types';

import { agruparObjetivos, grupoDe, ORDEN_GRUPOS } from './objective-groups';

/**
 * Agrupacion del selector de objetivos.
 *
 * Con ~14 golpes por personaje, un desplegable plano de 20 entradas no se lee.
 * Agrupar por habilidad es lo que hace utilizable el selector, y el riesgo es
 * que un objetivo caiga en el grupo equivocado y no se encuentre.
 */

const objetivo = (id: string): ObjectiveDef =>
  ({ id, name: id, description: '', kind: 'nonlinear', formula: 'x' }) as ObjectiveDef;

describe('grupoDe', () => {
  it('reconoce los golpes de ataque normal', () => {
    expect(grupoDe(objetivo('hit_t_normal_param1'))).toBe('normal');
    expect(grupoDe(objetivo('hit_t_normal_param7'))).toBe('normal');
  });

  it('reconoce habilidad y burst', () => {
    expect(grupoDe(objetivo('hit_t_skill_param1'))).toBe('skill');
    expect(grupoDe(objetivo('hit_t_burst_param3'))).toBe('burst');
  });

  /** Los objetivos de la plantilla no son golpes: van a generales. */
  it('lo que no es un golpe va a generales', () => {
    expect(grupoDe(objetivo('maxHp'))).toBe('generales');
    expect(grupoDe(objetivo('dps'))).toBe('generales');
    expect(grupoDe(objetivo('reaction_swirl'))).toBe('generales');
  });

  /** El prefijo lo decide la plantilla, no se asume `t_`. */
  it('funciona con otro prefijo', () => {
    expect(grupoDe(objetivo('hit_x_normal_param1'))).toBe('normal');
  });
});

describe('agruparObjetivos', () => {
  it('agrupa y respeta el orden de los grupos', () => {
    const grupos = agruparObjetivos([
      objetivo('maxHp'),
      objetivo('hit_t_burst_param1'),
      objetivo('hit_t_normal_param1'),
    ]);
    expect(grupos.map((g) => g.grupo)).toEqual(['normal', 'burst', 'generales']);
  });

  /** Dentro del grupo se conserva el orden de llegada: 1-Hit antes que 2-Hit. */
  it('conserva el orden dentro del grupo', () => {
    const grupos = agruparObjetivos([
      objetivo('hit_t_normal_param1'),
      objetivo('hit_t_normal_param2'),
      objetivo('hit_t_normal_param3'),
    ]);
    expect(grupos[0].objetivos.map((o) => o.id)).toEqual([
      'hit_t_normal_param1',
      'hit_t_normal_param2',
      'hit_t_normal_param3',
    ]);
  });

  /** Un `optgroup` vacio se pinta como una etiqueta que no lleva a nada. */
  it('no devuelve grupos vacios', () => {
    const grupos = agruparObjetivos([objetivo('maxHp')]);
    expect(grupos.map((g) => g.grupo)).toEqual(['generales']);
  });

  it('una lista vacia da cero grupos', () => {
    expect(agruparObjetivos([])).toEqual([]);
  });

  it('cada grupo trae su etiqueta', () => {
    const grupos = agruparObjetivos([objetivo('hit_t_skill_param1')]);
    expect(grupos[0].etiqueta).toBe('Elemental skill');
  });

  /** El orden declarado es el que se usa; si cambia, cambia la UI. */
  it('el orden de grupos es normal, skill, burst, generales', () => {
    expect(ORDEN_GRUPOS).toEqual(['normal', 'skill', 'burst', 'generales']);
  });
});
