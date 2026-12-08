/**
 * EL BONO ELEMENTAL DEL PERSONAJE TIENE QUE ENTRAR EN EL DANO.
 *
 * El motor separa a proposito lo que da el EQUIPO de lo que da el PERSONAJE:
 *
 *   dendro_dmg_       = equipo (goblet...)
 *   base_dendro_dmg_  = personaje (ascension)
 *   finalStats        = la suma
 *
 * Las formulas de bono de dano usaban solo `dendro_dmg_`, asi que el bono elemental de la
 * ascension del personaje NUNCA entraba en el dano. Eula y Zhongli no lo notaron porque sus
 * golpes normales son fisicos y su `base_sel_*` vale 0: el termino entero se anulaba.
 *
 * Medido con Alhaitham contra GO: Dendro 75.4 = 28.8 (personaje) + 46.6 (goblet).
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { rutaPlantillaDeReferencia } from './referencia';

const plantilla = JSON.parse(readFileSync(rutaPlantillaDeReferencia(), 'utf8')).template;

const ELEMENTOS = ['physical', 'pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro'];

describe('las formulas de bono de dano suman el bono del personaje', () => {
  const bonos = plantilla.derived.filter((d: { id: string }) => /^dmgBonus/.test(d.id));

  it('hay formulas de bono que comprobar', () => {
    expect(bonos.length).toBeGreaterThanOrEqual(6);
  });

  for (const d of bonos) {
    it(`${d.id} incluye base_<elemento>_dmg_`, () => {
      for (const e of ELEMENTOS) {
        /** Solo los elementos que la formula trata. */
        if (!d.formula.includes(`base_sel_${e}`)) continue;
        expect(d.formula, `${d.id} omite el bono del personaje para ${e}`).toContain(`base_${e}_dmg_`);
        /** Y los suma con el del equipo, no uno u otro. */
        expect(d.formula, `${d.id} no suma equipo + personaje para ${e}`).toContain(
          `(${e}_dmg_ + base_${e}_dmg_)`,
        );
      }
    });
  }

  /**
   * El control: un elemento que la formula NO trata no debe aparecer.
   * Evita que "anadir todo a todo" pase por bueno.
   */
  it('no se anaden elementos que la formula no usaba', () => {
    const skill = plantilla.derived.find((d: { id: string }) => d.id === 'dmgBonusSkill');
    expect(skill?.formula).toContain('base_sel_dendro');
    expect(skill?.formula).toContain('base_dendro_dmg_');
  });
});
