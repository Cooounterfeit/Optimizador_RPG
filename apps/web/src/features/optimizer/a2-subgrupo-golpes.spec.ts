/**
 * A2: UN BONO QUE AFECTA A UN SUBGRUPO DE GOLPES, NO A TODA LA HABILIDAD.
 *
 * EL CASO QUE LO MOTIVA
 * ---------------------
 * La A2 de Alhaitham da un bono a las **Projection Attacks** y **no** al **Rush Attack**. Los
 * dos son de la habilidad `skill`, asi que `abilities: ['skill']` metia el bono tambien en el
 * Rush: **16,3 % de error** medido con EM 400, y crece con mas EM.
 *
 * LA SOLUCION: SINTAXIS EN EL VALOR
 * ---------------------------------
 * `abilities: ['skill:projection']` = solo los golpes de `skill` cuyo nombre contenga
 * "projection". El esquema NO cambia (`abilities` ya es `string[]`) y el motor no se toca: el
 * filtro vive en `hit-objectives.ts`.
 *
 * Estas pruebas usan variables de golpe sinteticas con los nombres REALES del dataset de
 * Alhaitham ("Rush Attack DMG (1/2)", "1-Mirror Projection Attack DMG (1/2)"), para que el
 * caso sea el de verdad y no uno inventado comodo.
 */
import { describe, expect, it } from 'vitest';

import type { TalentVar } from '@zenith/datasets';

import { hitObjectivesOf } from './hit-objectives';

/** Un golpe como los genera `talentVarsOf`, con lo minimo que mira el filtro. */
const golpe = (id: string, ability: string, hit: string): TalentVar =>
  ({
    id,
    path: `skill.${id}`,
    label: hit,
    ability,
    hit,
    scaling: 'atk',
    isHit: true,
    element: 'dendro',
  }) as TalentVar;

/** Los cuatro golpes de `skill` de Alhaitham, con sus nombres literales del dataset. */
const GOLPES = [
  golpe('t_skill_param1', 'skill', 'Rush Attack DMG (1/2)'),
  golpe('t_skill_param2', 'skill', 'Rush Attack DMG (2/2)'),
  golpe('t_skill_param7', 'skill', '1-Mirror Projection Attack DMG (1/2)'),
  golpe('t_skill_param8', 'skill', '1-Mirror Projection Attack DMG (2/2)'),
];

const formulaDe = (objetivos: { id: string; formula: string }[], id: string) => {
  const o = objetivos.find((x) => x.id === `hit_${id}`);
  expect(o, `falta el objetivo hit_${id}`).toBeDefined();
  return o!.formula;
};

describe('A2: bono a un subgrupo de golpes', () => {
  it('sin subgrupo, el bono aplica a TODA la habilidad', () => {
    const objetivos = hitObjectivesOf(GOLPES, 'Alhaitham', [
      { formula: '0.5 * emTotal', abilities: ['skill'] },
    ]);
    for (const g of GOLPES) {
      expect(formulaDe(objetivos, g.id), g.hit).toContain('0.5 * emTotal');
    }
  });

  it('con subgrupo, aplica SOLO a los golpes que lo contienen', () => {
    const objetivos = hitObjectivesOf(GOLPES, 'Alhaitham', [
      { formula: '0.1 * emTotal', abilities: ['skill:projection'] },
    ]);

    /** Las proyecciones SI. */
    for (const id of ['t_skill_param7', 't_skill_param8']) {
      expect(formulaDe(objetivos, id), `${id} deberia llevarlo`).toContain('0.1 * emTotal');
    }

    /** El Rush NO. Este es el defecto que el mecanismo evita. */
    for (const id of ['t_skill_param1', 't_skill_param2']) {
      expect(formulaDe(objetivos, id), `${id} NO deberia llevarlo`).not.toContain('0.1 * emTotal');
    }
  });

  it('el subgrupo no se cuela en otra habilidad con nombre parecido', () => {
    const vars = [
      ...GOLPES,
      /** Un golpe de `burst` que tambien se llama "Projection" en el nombre. */
      golpe('t_burst_param1', 'burst', 'Projection Attack DMG'),
    ];
    const objetivos = hitObjectivesOf(vars, 'Alhaitham', [
      { formula: '0.1 * emTotal', abilities: ['skill:projection'] },
    ]);
    expect(formulaDe(objetivos, 't_burst_param1')).not.toContain('0.1 * emTotal');
  });

  it('la comparación ignora mayúsculas, espacios y signos', () => {
    const vars = [golpe('x1', 'skill', '1-MIRROR   Projection-Attack dmg')];
    const objetivos = hitObjectivesOf(vars, 'Alhaitham', [
      { formula: '0.1 * emTotal', abilities: ['skill:projection'] },
    ]);
    expect(formulaDe(objetivos, 'x1')).toContain('0.1 * emTotal');
  });

  it('acepta varias reglas y combina: `skill` y `skill:projection` a la vez', () => {
    const objetivos = hitObjectivesOf(GOLPES, 'Alhaitham', [
      { formula: '0.1 * emTotal', abilities: ['skill:projection'] },
      { formula: '0.2 * atk_', abilities: ['skill'] },
    ]);
    /** El Rush lleva solo la segunda. */
    const rush = formulaDe(objetivos, 't_skill_param1');
    expect(rush).toContain('0.2 * atk_');
    expect(rush).not.toContain('0.1 * emTotal');
    /** La proyeccion lleva las dos. */
    const proj = formulaDe(objetivos, 't_skill_param7');
    expect(proj).toContain('0.2 * atk_');
    expect(proj).toContain('0.1 * emTotal');
  });
});
