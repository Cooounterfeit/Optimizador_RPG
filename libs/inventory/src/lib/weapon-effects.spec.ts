import { describe, expect, it } from 'vitest';

import { efectosDelTexto, efectosSumables, type ReglaEfecto } from './weapon-effects.js';

/**
 * El lector de efectos del texto.
 *
 * Lo que se fija aqui no es "cuantos efectos salen", es que un efecto NUNCA se sume cuando no
 * deberia: condicional, por escala, por carga, o con el numero de otra etiqueta.
 */
const reglas: ReglaEfecto[] = [
  { skip: 'escudo: no hay stat', match: 'shield|absorbs? dmg' },
  { statIds: ['hp_'], match: 'max hp|hp is increased' },
  { statIds: ['atk_'], match: 'atk is increased' },
  { statIds: ['atk_'], match: 'increases? atk' },
  { statIds: ['dmg_skill_'], match: 'elemental skill dmg' },
  { statIds: ['dmg_normal_', 'dmg_charged_'], match: 'normal and charged attack dmg' },
  { statIds: ['dmg_plunge_'], match: 'plunging attack dmg' },
  { statIds: ['critRate_'], match: 'crit rate' },
  { statIds: ['allDmg_'], match: 'increases dmg' },
];

const forma = (texto: string) => efectosDelTexto(texto, reglas);

describe('efectosDelTexto', () => {
  it('lee un bono fijo', () => {
    expect(efectosSumables('HP is increased by 16%.', reglas)).toEqual([
      { statId: 'hp_', value: 16, clausula: 'HP is increased by 16%' },
    ]);
  });

  /**
   * EL CASO QUE ROMPIA LA PRIMERA VERSION.
   *
   * "Skill DMG 16 % and Skill CRIT Rate 6 %": el 16 es del daño, no del critico. Y ademas el
   * critico de una habilidad no existe en la plantilla, asi que no se suma.
   */
  it('no mezcla el numero de una etiqueta con otra', () => {
    const salida = forma(
      'Increases Elemental Skill DMG by 16% and Elemental Skill CRIT Rate by 6%.',
    );
    const sumables = salida.filter((e) => e.clase === 'sumable');
    expect(sumables).toEqual([
      expect.objectContaining({ statId: 'dmg_skill_', value: 16 }),
    ]);
    const critico = salida.find((e) => e.clase === 'no-expresable' && /crit/i.test(e.clausula));
    expect(critico).toBeDefined();
  });

  it('no suma un efecto condicionado', () => {
    const [efecto] = forma('After defeating an enemy, ATK is increased by 12%.');
    expect(efecto.clase).toBe('condicional');
  });

  it('no suma un efecto que escala con otra estadistica', () => {
    const [efecto] = forma('For every 1,000 DEF, the ATK is increased by 4%, up to a maximum of 25.6%.');
    expect(efecto.clase).not.toBe('sumable');
  });

  it('respeta el descarte declarado, con su motivo', () => {
    const [efecto] = forma('Increases Shield Strength by 20%.');
    expect(efecto).toMatchObject({ clase: 'no-expresable', motivo: 'escudo: no hay stat' });
  });

  it('un nombre compuesto con un solo numero se conserva entero', () => {
    expect(efectosSumables('Increases Normal and Charged Attack DMG by 16%.', reglas)).toEqual([
      { statId: 'dmg_normal_', value: 16, clausula: 'Increases Normal and Charged Attack DMG by 16%' },
      { statId: 'dmg_charged_', value: 16, clausula: 'Increases Normal and Charged Attack DMG by 16%' },
    ]);
  });

  it('lo que no reconoce se lista, no se inventa', () => {
    const [efecto] = forma('Increases Jump Height by 30%.');
    expect(efecto).toMatchObject({ clase: 'no-expresable', motivo: 'sin regla' });
  });

  it('no deja pasar un disparador por estar en otra frase de la misma clausula', () => {
    const salida = forma('When an Elemental Skill hits, its CRIT Rate is increased by 2%.');
    expect(salida.every((e) => e.clase !== 'sumable')).toBe(true);
  });

  /**
   * El disparador suele ir en la frase ANTERIOR ("When the character takes the field…" y despues
   * "Aria: increases all Elemental DMG by 48 %"). Sin arrastrar la condicion, ese 48 % entraba como
   * fijo, que es el error que tenia The Widsith.
   */
  it('arrastra la condicion de la frase anterior', () => {
    const salida = forma(
      'When the character takes the field, they gain a random theme for 10s. Aria: Increases all Elemental DMG by 48%.',
    );
    expect(salida.every((e) => e.clase !== 'sumable')).toBe(true);
  });

  /** "Increases ATK by 16 %, and when ..." no debe perder el 16 % fijo. */
  it('conserva el prefijo fijo antes de un "and when"', () => {
    const salida = efectosSumables(
      'Increases ATK by 16%, and when Normal Attacks hit opponents, they gain a Sigil.',
      reglas,
    );
    expect(salida.map((e) => e.statId)).toEqual(['atk_']);
    expect(salida[0].value).toBe(16);
  });
});
