import { describe, expect, it } from 'vitest';

import { declareDisplayDerivations } from './display-derivations.js';

const plantilla = () => ({
  stats: [{ id: 'hp' }, { id: 'atk' }, { id: 'def' }] as Array<{ id: string; displayAs?: string }>,
  derived: [{ id: 'totalHp' }, { id: 'totalAtk' }],
});

describe('declareDisplayDerivations', () => {
  it('escribe displayAs en las stats mapeadas', () => {
    const { template, report } = declareDisplayDerivations(plantilla(), {
      hp: 'totalHp',
      atk: 'totalAtk',
    });
    expect(template.stats!.find((s) => s.id === 'hp')?.displayAs).toBe('totalHp');
    expect(template.stats!.find((s) => s.id === 'atk')?.displayAs).toBe('totalAtk');
    expect(report.puestos).toBe(2);
  });

  /**
   * Un mapeo a un derivado inexistente seria un error mudo: el panel mostraria
   * en blanco sin que nada fallara.
   */
  it('rechaza mapeos a derivados que no existen y los reporta', () => {
    const { template, report } = declareDisplayDerivations(plantilla(), { hp: 'noExiste' });
    expect(template.stats!.find((s) => s.id === 'hp')?.displayAs).toBeUndefined();
    expect(report.huerfanos).toEqual(['hp -> noExiste']);
    expect(report.puestos).toBe(0);
  });

  it('deja sin tocar las stats que el mapa no menciona', () => {
    const { template, report } = declareDisplayDerivations(plantilla(), { hp: 'totalHp' });
    expect(template.stats!.find((s) => s.id === 'def')?.displayAs).toBeUndefined();
    expect(report.sinMapeo).toEqual(['atk', 'def']);
  });

  it('funciona con una plantilla sin derivados', () => {
    const { report } = declareDisplayDerivations({ stats: [{ id: 'hp' }], derived: [] }, { hp: 'totalHp' });
    expect(report.huerfanos).toEqual(['hp -> totalHp']);
  });
});
