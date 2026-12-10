/**
 * Las constelaciones declaradas en la plantilla, comprobadas de verdad.
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * El diff de constelaciones estaba escrito en `docs/constelaciones-diff.md`, pero un
 * documento no es una declaracion: si la entrada no existe, o el condicional no esta
 * declarado, el efecto o no se aplica o se aplica SIEMPRE. Aqui se fija la forma exacta
 * de las tres entradas contra la plantilla publicada.
 *
 * Se usa `formulasDe`, la misma funcion que consume el motor, no una copia.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { formulasDe, revisarDeclaradas } from '@zenith/datasets';

import { rutaPlantillaDeReferencia } from './referencia';

describe('constelaciones declaradas', () => {
  const plantilla = JSON.parse(readFileSync(rutaPlantillaDeReferencia(), 'utf8')).template;
  const declaradas = plantilla.declaradas as Record<
    string,
    { id: string; requires?: { constellation?: number }; effects: unknown[] }[]
  >;

  const buscar = (perfil: string, id: string) => (declaradas[perfil] ?? []).find((h) => h.id === id);

  it('el validador de la plantilla no tiene nada que avisar', () => {
    const avisos = revisarDeclaradas(
      plantilla.declaradas,
      new Set(plantilla.baseProfiles.map((p: { id: string }) => p.id)),
      new Set(plantilla.stats.map((s: { id: string }) => s.id)),
      new Set(Object.keys(plantilla.context?.conditionals ?? {})),
      new Set((plantilla.derived ?? []).map((d: { id: string }) => d.id)),
    );
    expect(avisos, avisos.join(' | ')).toEqual([]);
  });

  it('Eula C1 es +30 % de daño físico, y solo con la casilla', () => {
    const h = buscar('Eula', 'c1');
    expect(h?.requires).toEqual({ constellation: 1 });
    expect(formulasDe(h as never)).toEqual([
      { statId: 'physical_dmg_', formula: 'cond_eulaC1 * 30' },
    ]);
  });

  it('Eula C4 es +25 % al daño de la definitiva', () => {
    const h = buscar('Eula', 'c4');
    expect(h?.requires).toEqual({ constellation: 4 });
    expect(formulasDe(h as never)).toEqual([{ statId: 'dmg_burst_', formula: 'cond_eulaC4 * 25' }]);
  });

  it('Alhaitham C6 da 10 de CR y 70 de CD, condicionados', () => {
    const h = buscar('Alhaitham', 'c6');
    expect(h?.requires).toEqual({ constellation: 6 });
    expect(formulasDe(h as never)).toEqual([
      { statId: 'critRate_', formula: 'cond_alhaithamC6 * 10' },
      { statId: 'critDMG_', formula: 'cond_alhaithamC6 * 70' },
    ]);
  });

  it('las tres casillas existen: sin ellas el efecto se aplicaria siempre', () => {
    for (const c of ['eulaC1', 'eulaC4', 'alhaithamC6']) {
      expect(plantilla.context.conditionals, c).toHaveProperty(c);
    }
  });
});
