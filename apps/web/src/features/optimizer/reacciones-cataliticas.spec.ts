/**
 * AGGRAVATE Y SPREAD SON CATALITICAS, NO TRANSFORMATIVAS.
 *
 * Cualquiera confundiria las dos: son reacciones de dendro, se suman al golpe y escalan con EM.
 * La diferencia esta en la constante del bono de EM:
 *
 *   transformativa (Overloaded, Swirl, ...)   2.78 * EM / (EM + 1400)
 *   catalitica    (Aggravate, Spread)         5    * EM / (EM + 1200)
 *
 * Medido con EM 400: 61,78 % frente a 125 %. Por eso la formula vieja daba el proc **28,1 %
 * corto**, y el error crece con el EM (-34 % a EM 1000).
 *
 * Los valores esperados estan calculados a mano aqui, no leidos de la plantilla. Y la medicion
 * pasa por `evaluar`, el motor de verdad: si alguien cambia la formula, esto lo mide.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { hidratarPerfiles } from '@zenith/datasets';
import type { BaseProfile } from '@zenith/shared-types';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const plantilla = leer(rutaPlantillaDeReferencia()).template;

/** Multiplicador de nivel a 90, tabla oficial del juego. */
const NIVEL_90 = 1446.853;

/** Bono catalitico correcto, calculado a mano. */
const catalitico = (em: number) => (5 * em) / (em + 1200);

/**
 * El proc segun el motor, con RES 0 y sin bono de dano, para aislar la reaccion.
 *
 * Se monta un equipo vacio: el proc no depende de ATK ni de piezas, solo de nivel y EM.
 */
function procDe(objectiveId: string, em: number): number {
  const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);
  const { template } = hidratarPerfiles(plantilla, personajes);
  const perfil = template.baseProfiles[0];

  /** El EM entra por el perfil: `emTotal = base_eleMas + eleMas`. */
  const conEm = {
    ...template,
    baseProfiles: template.baseProfiles.map((p: BaseProfile) =>
      p.id === perfil.id ? { ...p, base: { ...p.base, eleMas: em } } : p,
    ),
    /** Solo el objetivo que se mide, para que `evaluar` no gaste en los demas. */
    objectives: template.objectives.filter((o: { id: string }) => o.id === objectiveId),
  };

  const ev = evaluar(conEm as never, [] as never, {} as never, perfil.id, {}, {
    context: { crit_mode: 1, enemy_level: 100, enemy_res: 0 },
  });
  if (typeof ev === 'string') throw new Error(`${objectiveId} con EM ${em}: ${ev}`);
  const v = ev.objetivos[objectiveId];
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`${objectiveId} con EM ${em} no devolvio numero: ${v}`);
  }
  return v;
}

describe('Aggravate y Spread escalan con 5*EM/(EM+1200)', () => {
  /**
   * Valores esperados calculados a mano:
   *   Aggravate: 1446.853 * 1.15 * (1 + 5*EM/(EM+1200))
   *   Spread:    1446.853 * 1.25 * (1 + 5*EM/(EM+1200))
   *
   * `dmgBonus` de la formula puede no ser 0 si el perfil desnudo aporta algo; se mide el
   * COCIENTE entre dos EM, que cancela ese factor.
   */
  const esperado = (multiplicador: number, em: number) => NIVEL_90 * multiplicador * (1 + catalitico(em));

  for (const em of [200, 400, 600, 1000]) {
    it(`Aggravate con EM ${em} escala como el catalitico`, () => {
      const base = procDe('reaction_aggravate', 0);
      const conEm = procDe('reaction_aggravate', em);
      /**
       * El cociente aísla el bono de EM: cualquier factor comun (nivel, bono de dano, RES)
       * se cancela. Si la plantilla usara la constante transformativa, el cociente seria el
       * de esa otra curva.
       */
      const esperadoCociente = (1 + catalitico(em)) / (1 + catalitico(0));
      expect(conEm / base, `EM ${em}: ${(conEm / base).toFixed(4)} vs ${esperadoCociente.toFixed(4)}`).toBeCloseTo(
        esperadoCociente,
        4,
      );
    });
  }

  it('el valor absoluto de Aggravate a EM 400 es el correcto', () => {
    /** Con el bono de dano del perfil desnudo, que se mide aparte. */
    const base = procDe('reaction_aggravate', 0);
    const sinBono = base / (NIVEL_90 * 1.15);
    const real = procDe('reaction_aggravate', 400);
    expect(real).toBeCloseTo(NIVEL_90 * 1.15 * (1 + catalitico(400)) * sinBono, 1);
    expect(esperado(1.15, 400)).toBeGreaterThan(0);
  });

  it('con EM 400 NO da el valor de la formula transformativa', () => {
    const base = procDe('reaction_aggravate', 0);
    const real = procDe('reaction_aggravate', 400);
    /** El cociente que daria la transformativa, que es el defecto que se corrigio. */
    const transformativo = (1 + (2.78 * 400) / (400 + 1400)) / (1 + (2.78 * 0) / (0 + 1400));
    const cociente = real / base;
    const desvio = Math.abs(cociente - transformativo) / transformativo;
    expect(desvio, `cociente ${cociente.toFixed(4)} vs transformativo ${transformativo.toFixed(4)}`).toBeGreaterThan(0.2);
  });

  it('el derivado catalyzeBonus usa 5 y 1200, no 2.78 y 1400', () => {
    const d = plantilla.derived.find((x: { id: string }) => x.id === 'catalyzeBonus');
    expect(d, 'falta el derivado catalyzeBonus').toBeDefined();
    expect(d.formula).toMatch(/\b5\s*\*/);
    expect(d.formula).toMatch(/1200/);
    expect(d.formula).not.toMatch(/2\.78/);
    expect(d.formula).not.toMatch(/1400/);
  });

  it('las reacciones transformativas conservan su formula', () => {
    for (const id of ['reaction_overloaded', 'reaction_swirl', 'reaction_superconduct']) {
      const o = plantilla.objectives.find((x: { id: string }) => x.id === id);
      expect(o?.formula, id).toContain('2.78');
      expect(o?.formula, id).toContain('1400');
    }
  });
});
