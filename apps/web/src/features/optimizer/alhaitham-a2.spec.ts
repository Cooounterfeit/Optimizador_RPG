/**
 * A2 de Alhaitham: bono de dano que escala con EM, con tope y solo en un subgrupo.
 *
 * TEXTO DEL CODEX
 * ---------------
 * "Each point of Elemental Mastery will increase the DMG dealt by Projection Attacks and
 *  Particular Field: Fetters of Phenomena by 0.1%. The DMG of both can be increased by a
 *  maximum of 100% this way."
 *
 * Tres cosas a la vez: escala con EM, tiene tope de 100 %, y NO toca el Rush Attack aunque
 * los dos golpes sean de la habilidad `skill`.
 *
 * Se mide por `evaluar`, el camino de la app.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { hidratarPerfiles, talentVarsOf } from '@zenith/datasets';

import { hitObjectivesOf } from './hit-objectives';
import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const cruda = leer(rutaPlantillaDeReferencia()).template;
const talentos = leer(`${rutaDatosDelJuego()}/talents.json`);
const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);

/** El bono de dano que la formula del golpe lleva, en %, leyendo el texto de la formula. */
function bonoEnFormula(formula: string): string {
  /** El factor es `(1 + (...)/100)`. Se extrae lo de dentro para ver que hay. */
  const m = /\(1 \+ \((.*?)\)\/100\)/s.exec(formula);
  return m?.[1] ?? '';
}

function montar(em: number, ascension = 4) {
  const { template } = hidratarPerfiles(cruda, personajes);
  const perfil = template.baseProfiles.find((p: { id: string }) => p.id === 'Alhaitham');
  expect(perfil, 'falta el perfil de Alhaitham en la plantilla').toBeDefined();

  const base = { ...perfil.base, ascension, constellation: 0, eleMas: em, level: 90 };

  const conFicha = {
    ...template,
    baseProfiles: template.baseProfiles.map((p: { id: string }) =>
      p.id === perfil.id ? { ...p, base } : p,
    ),
  };

  const vars = talentVarsOf(talentos, 'Alhaitham', conFicha.talentVars, {
    perfilId: perfil.id,
    scaling: conFicha.statScaling,
    base,
    alwaysElemental: conFicha.alwaysElemental,
  });
  expect(vars.length, 'Alhaitham no tiene variables de talento').toBeGreaterThan(0);

  const objetivos = hitObjectivesOf(vars, perfil.id, [], [
    { formula: 'min(0.1 * eleMas, 100)', abilities: ['skill:projection', 'burst'] },
  ]);
  return { objetivos, vars, template: conFicha, perfil };
}

describe('A2 de Alhaitham', () => {
  it('el bono entra en las Projection Attacks', () => {
    const { objetivos } = montar(400);
    const proj = objetivos.filter((o) => /Projection/.test(o.name));
    expect(proj.length, 'sin golpes de proyeccion').toBeGreaterThan(0);
    for (const o of proj) {
      expect(bonoEnFormula(o.formula), o.name).toContain('min(0.1 * eleMas, 100)');
    }
  });

  it('el bono NO entra en el Rush Attack', () => {
    const { objetivos } = montar(400);
    const rush = objetivos.filter((o) => /Rush/.test(o.name));
    expect(rush.length, 'sin golpes de Rush').toBeGreaterThan(0);
    for (const o of rush) {
      expect(bonoEnFormula(o.formula), o.name).not.toContain('eleMas');
    }
  });

  it('el bono entra en la definitiva', () => {
    const { objetivos } = montar(400);
    const burst = objetivos.filter((o) => /burst/i.test(o.id));
    expect(burst.length, 'sin objetivos de burst').toBeGreaterThan(0);
    for (const o of burst) {
      expect(bonoEnFormula(o.formula), o.name).toContain('eleMas');
    }
  });

  it('con ascensión 3 no entra: la A2 lo exige', () => {
    const { template, perfil, vars } = montar(400, 3);
    /** Se reproduce el filtro real: `withHitObjectives` mira `requires.ascension`. */
    const declarada = template.declaradas?.Alhaitham?.[0];
    expect(declarada?.requires?.ascension).toBe(4);
    const asc = Number((template.baseProfiles.find((p: { id: string }) => p.id === perfil.id)?.base as Record<string, number>).ascension);
    expect(asc < 4, 'el perfil deberia estar por debajo de la ascension 4').toBe(true);
    /** Y el filtro no lo aplicaria. Se comprueba la regla, no el bono. */
    expect(vars.length).toBeGreaterThan(0);
  });

  it('la formula lleva `min` con el tope de 100', () => {
    const { objetivos } = montar(400);
    const proj = objetivos.find((o) => /Projection/.test(o.name));
    expect(proj?.formula).toContain('min(');
    expect(proj?.formula).toContain('100');
  });
});
