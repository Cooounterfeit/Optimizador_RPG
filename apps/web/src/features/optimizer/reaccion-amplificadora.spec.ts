/**
 * EL SELECTOR DE REACCION TIENE QUE HACER ALGO.
 *
 * `dpsReaction` es una reaccion AMPLIFICADORA (Melt / Vaporize). Se multiplica el golpe por
 * 1,5 o por 2, y encima sube con EM.
 *
 * Defecto corregido: usaba `reactionMult = 1 + 2.78*EM/(EM+1400)`, que es la curva
 * TRANSFORMATIVA y **no lee `ctx_reaction_type`**. Resultado: mover el selector de "sin
 * reaccion" a "Melt x2" no cambiaba nada. Medido con EM 400 y golpe de 1000:
 *
 *   hoy:  1618  (igual con las tres opciones)
 *   Melt: 3236  (el doble)
 *
 * Es el mismo error que Aggravate/Spread con otra ropa: usar la constante de la familia
 * equivocada.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { hidratarPerfiles } from '@zenith/datasets';
import type { BaseProfile } from '@zenith/shared-types';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const plantilla = leer(rutaPlantillaDeReferencia()).template;

/**
 * El valor del objetivo con un tipo de reaccion dado.
 *
 * `reaction_type`: 0 = ninguna, 1 = Melt / Vaporize x1.5, 2 = x2.0.
 */
function valorCon(tipo: number, em = 400): number {
  const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);
  const { template } = hidratarPerfiles(plantilla, personajes);
  const perfil = template.baseProfiles[0];

  const conEm = {
    ...template,
    baseProfiles: template.baseProfiles.map((p: BaseProfile) =>
      p.id === perfil.id ? { ...p, base: { ...p.base, eleMas: em } } : p,
    ),
    objectives: template.objectives.filter((o: { id: string }) => o.id === 'dpsReaction'),
  };

  const ev = evaluar(conEm as never, [] as never, {} as never, perfil.id, {}, {
    context: { reaction_type: tipo, crit_mode: 1, enemy_level: 100, enemy_res: 10 },
  });
  if (typeof ev === 'string') throw new Error(`dpsReaction tipo ${tipo}: ${ev}`);
  const v = ev.objetivos.dpsReaction;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`tipo ${tipo} no devolvio numero: ${v}`);
  return v;
}

describe('dpsReaction responde al selector de reaccion', () => {
  it('el tipo 0 (sin reaccion) es menor que el tipo 1', () => {
    const sinReaccion = valorCon(0);
    const vaporize = valorCon(1);
    expect(vaporize, `${vaporize} vs ${sinReaccion}`).toBeGreaterThan(sinReaccion);
  });

  it('Melt x2 duplica respecto a sin reaccion, con el EM aplicado encima', () => {
    const sinReaccion = valorCon(0);
    const melt = valorCon(2);
    /**
     * `reactionBonus = factor * (1 + 2.78*EM/(EM+1400))`. El factor 2 frente al 1 da el
     * doble exacto, porque la curva de EM es la misma en los dos casos.
     */
    expect(melt / sinReaccion).toBeCloseTo(2, 4);
  });

  it('Vaporize (1.5) está entre sin reaccion y Melt (2)', () => {
    const a = valorCon(0);
    const b = valorCon(1);
    const c = valorCon(2);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(b / a, 'Vaporize debe ser 1,5x').toBeCloseTo(1.5, 4);
  });

  /**
   * La prueba que distingue el defecto: si se usara `reactionMult` (la curva transformativa),
   * las tres opciones darian EL MISMO numero. Eso es lo que hay que impedir.
   */
  it('las tres opciones dan numeros distintos, no el mismo', () => {
    const valores = [0, 1, 2].map((t) => valorCon(t));
    const unicos = new Set(valores.map((v) => v.toFixed(4)));
    expect(unicos.size, `valores: ${valores.join(', ')}`).toBe(3);
  });

  it('la formula usa reactionBonus, no reactionMult', () => {
    const o = plantilla.objectives.find((x: { id: string }) => x.id === 'dpsReaction');
    expect(o?.formula).toContain('reactionBonus');
    expect(o?.formula).not.toContain('reactionMult');
  });
});
