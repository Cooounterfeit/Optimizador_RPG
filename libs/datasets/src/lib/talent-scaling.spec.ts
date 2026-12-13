import { describe, expect, it } from 'vitest';

import { resolveScaling, revisarConfig, scalingFromAbility, scalingFromText, type StatScalingConfig } from './talent-scaling.js';

/**
 * Con que estadistica escala un golpe.
 *
 * Este test es el guardian del peor modo de fallo del proyecto: un golpe
 * escalado con el stat equivocado no da error, da un numero plausible.
 *
 * Los casos no son inventados: salen de parametros reales de `talents.json`.
 */

describe('scalingFromText', () => {
  /** El caso mayoritario: sin senal, ataque. */
  it('sin mencion de stat, escala con ATK', () => {
    expect(scalingFromText({ id: '1-Hit DMG', template: '{param1:F1P}' })).toBe('atk');
  });

  it('detecta "Max HP" en el template', () => {
    expect(scalingFromText({ id: 'Charged Attack DMG', template: '{param2:F1P} Max HP' })).toBe('hp');
  });

  it('detecta "Max DEF"', () => {
    expect(scalingFromText({ id: 'Skill DMG', template: '{param1:F1P} Max DEF' })).toBe('def');
  });

  it('detecta "Elemental Mastery"', () => {
    expect(scalingFromText({ id: 'Burst DMG', template: '{param1:F1P} Elemental Mastery' })).toBe('em');
  });

  /**
   * El falso positivo que hay que evitar: un escudo menciona HP, pero su golpe
   * no escala con HP. Sin esta exclusion, Diona "curaria" el dano de su escudo.
   */
  it('un escudo no hereda HP', () => {
    expect(scalingFromText({ id: 'Shield DMG Absorption', template: '{param1:F1P} Max HP' })).toBe('atk');
  });

  it('una curacion no hereda HP', () => {
    expect(scalingFromText({ id: 'Healing DMG', template: '{param1:F1P} Max HP' })).toBe('atk');
  });

  /** "DMG Bonus" no es un golpe: su texto no describe dano. */
  it('un bono no hereda el stat que menciona', () => {
    expect(scalingFromText({ id: 'Wave Momentum DMG Bonus', template: '{param1:F1P} Max HP' })).toBe('atk');
  });

  /** El `id` tambien vale como fuente cuando el template no dice nada. */
  it('detecta el stat desde el id', () => {
    expect(scalingFromText({ id: 'DMG based on Max HP' })).toBe('hp');
  });

  /**
   * "HP" como palabra suelta no puede colarse dentro de otra palabra: si no, un
   * parametro llamado "SHOP DMG" escalaria con HP.
   */
  it('no confunde HP dentro de otra palabra', () => {
    expect(scalingFromText({ id: 'SHOP DMG', template: '{param1:F1P}' })).toBe('atk');
  });
});

/**
 * Falsos positivos REALES, encontrados midiendo el dataset.
 *
 * Los seis hacian que un personaje que escala con ATK se calculara con HP. Cada
 * uno es un parametro que existe de verdad en `talents.json` con ese texto.
 */
describe('falsos positivos medidos en el dataset real', () => {
  it('"Inherited HP" no es dano (Amber, Ganyu, Ningguang)', () => {
    expect(scalingFromText({ id: 'Inherited HP', template: '{param1:F1P}' })).toBe('atk');
  });

  it('"Life Drain" no escala con HP (Xiao)', () => {
    expect(scalingFromText({ id: 'Life Drain', template: '{param2:F1P} Current HP Per Second' })).toBe('atk');
  });

  it('"Bond of Life Gain" no escala con HP (Clorinde)', () => {
    expect(scalingFromText({ id: 'Swift Hunt Bond of Life Gain', template: '{param3:F1P} Max HP' })).toBe('atk');
  });

  it('"Grin-Malkin Hat Inherited HP" no escala con HP (Lyney)', () => {
    expect(
      scalingFromText({ id: 'Grin-Malkin Hat Inherited HP', template: '{param13:P}' }),
    ).toBe('atk');
  });

  /** El golpe de verdad del mismo personaje SI escala con HP. */
  it('pero "Charged Attack DMG" con Max HP si', () => {
    expect(scalingFromText({ id: 'Charged Attack DMG', template: '{param2:F1P} Max HP' })).toBe('hp');
  });
});

describe('resolveScaling', () => {
  const config: StatScalingConfig = {
    HuTao: { skill: 'hp' },
    Noelle: { burst: 'def' },
  };

  /** La lista del autor gana sobre el texto: sabe mas que la regex. */
  it('lo declarado gana al texto', () => {
    expect(resolveScaling('HuTao', 'skill', { id: 'Skill DMG' }, config)).toBe('hp');
  });

  it('sin declaracion usa el texto', () => {
    expect(resolveScaling('Albedo', 'skill', { id: 'Skill DMG', template: '{p} Max DEF' }, config)).toBe('def');
  });

  it('sin declaracion ni texto usa ataque', () => {
    expect(resolveScaling('Ayaka', 'normal', { id: '1-Hit DMG' }, config)).toBe('atk');
  });

  /** Un perfil sin config no debe romper: cae al texto. */
  it('un perfil fuera de la config no rompe', () => {
    expect(resolveScaling('Nuevo', 'burst', { id: 'Burst DMG' }, config)).toBe('atk');
  });

  it('sin config ni perfil tampoco rompe', () => {
    expect(resolveScaling(undefined, 'burst', { id: 'Burst DMG' })).toBe('atk');
  });

  /** Una config que declara `normal` no debe afectar a `skill`. */
  it('la declaracion es por habilidad, no por personaje', () => {
    expect(resolveScaling('HuTao', 'normal', { id: '1-Hit DMG' }, config)).toBe('atk');
  });
});

/**
 * El stat puede estar declarado en OTRO parametro de la misma habilidad.
 *
 * Caso real, Hu Tao skill:
 *
 *   param2 "ATK Increase"      -> "{param2:F2P} Max HP"
 *   param3 "Blood Blossom DMG" -> "{param3:P}"
 *
 * El golpe escala con HP, pero su propio texto no lo dice. Sin la herencia, se
 * calculaba con ATK: un numero plausible y equivocado.
 */
describe('scalingFromAbility', () => {
  const paramsHuTao = [
    { id: 'Activation Cost', template: '{param1:P} Current HP' },
    { id: 'ATK Increase', template: '{param2:F2P} Max HP' },
    { id: 'Blood Blossom DMG', template: '{param3:P}' },
  ];

  it('hereda el stat que declara un hermano de la habilidad', () => {
    const golpe = paramsHuTao[2];
    expect(scalingFromAbility(golpe, paramsHuTao)).toBe('hp');
  });

  /** Si el parametro ya lo dice, no hace falta mirar a nadie. */
  it('lo propio manda sobre lo heredado', () => {
    const propio = { id: 'Skill DMG', template: '{p:F1P} Max DEF' };
    expect(scalingFromAbility(propio, [...paramsHuTao, propio])).toBe('def');
  });

  /** Un bono de dano no presta su stat: no describe el escalado del golpe. */
  it('no hereda de un bono de dano', () => {
    const golpe = { id: 'Skill DMG', template: '{p:F1P}' };
    const bono = { id: 'Skill DMG Bonus', template: '{p:F1P} Max HP' };
    expect(scalingFromAbility(golpe, [bono, golpe])).toBe('atk');
  });

  /** Si dos hermanos declaran stats distintos, no se adivina. */
  it('con senales contradictorias se queda en ataque', () => {
    const golpe = { id: 'Skill DMG', template: '{p:F1P}' };
    const hp = { id: 'ATK Increase', template: '{p:F2P} Max HP' };
    const def = { id: 'Field DEF', template: '{p:F2P} Max DEF' };
    expect(scalingFromAbility(golpe, [hp, def, golpe])).toBe('atk');
  });

  /**
   * LO QUE CURA O ESCUDA NO PRESTA SU STAT.
   *
   * Bennett cura con Max HP y su burst pega con ATK. Si la curacion prestara su
   * HP, se calcularia con el stat equivocado — que es justo lo que paso al
   * implementar la herencia sin esta exclusion.
   */
  it('no hereda de una curacion', () => {
    const golpe = { id: 'Burst DMG', template: '{p1:P}' };
    const curacion = { id: 'Continuous Regeneration Per Sec (1/2)', template: '{p2:F2P} Max HP' };
    expect(scalingFromAbility(golpe, [curacion, golpe])).toBe('atk');
  });

  it('no hereda de un escudo', () => {
    const golpe = { id: 'Skill DMG', template: '{p1:F1P}' };
    const escudo = { id: 'Seamless Shield DMG Absorption (1/2)', template: '{p1:F2P} Max HP' };
    expect(scalingFromAbility(golpe, [escudo, golpe])).toBe('atk');
  });

  /** Un coste de vida tampoco describe el escalado del golpe. */
  it('no hereda de un coste', () => {
    const golpe = { id: 'Plunging DMG', template: '{p1:F1P}' };
    const coste = { id: 'HP Cost', template: '{p2:F1P} Max HP' };
    expect(scalingFromAbility(golpe, [coste, golpe])).toBe('atk');
  });

  /** Sin hermanos no se inventa nada. */
  it('sin hermanos se queda en ataque', () => {
    expect(scalingFromAbility({ id: 'Skill DMG', template: '{p}' }, [])).toBe('atk');
  });
});

describe('revisarConfig', () => {
  it('avisa de un stat que no existe', () => {
    const config = { HuTao: { skill: 'life' } } as unknown as StatScalingConfig;
    expect(revisarConfig(config).some((a) => a.includes('life'))).toBe(true);
  });

  /** Declarar `atk` es ruido: ya es el defecto y sugiere que se creia necesario. */
  it('avisa cuando se declara el valor por defecto', () => {
    const config = { Ayaka: { normal: 'atk' } } as StatScalingConfig;
    expect(revisarConfig(config).some((a) => a.includes('valor por defecto'))).toBe(true);
  });

  it('una config correcta no genera avisos', () => {
    expect(revisarConfig({ HuTao: { skill: 'hp' }, Noelle: { burst: 'def' } })).toEqual([]);
  });

  /**
   * EL AUTOR PUEDE ESCALAR CON CUALQUIER STAT DE SU PLANTILLA.
   *
   * Antes solo valian cuatro nombres (`atk`, `hp`, `def`, `em`), que son los de UN
   * juego. Un juego que escala con `fuerza`, o que prefiere el derivado explicito
   * (`totalHp`), no podia declararlo: el valor acababa en un numero plausible y
   * equivocado.
   *
   * Los cuatro de siempre siguen valiendo sin plantilla delante (son la forma
   * heredada); cualquier otro id tiene que existir, y para eso se le pasan los
   * conjuntos de la plantilla.
   */
  it('acepta un stat de la plantilla y rechaza uno que no existe', () => {
    const plantilla = {
      stats: new Set(['fuerza', 'hp_']),
      derivados: new Set(['totalHp']),
    };
    expect(revisarConfig({ X: { normal: 'fuerza' }, Y: { burst: 'totalHp' } }, plantilla)).toEqual([]);
    const avisos = revisarConfig({ X: { normal: 'inventado' } }, plantilla);
    expect(avisos[0], avisos[0]).toContain('inventado');
    expect(avisos[0], avisos[0]).toContain('stat ni un derivado');
  });

  /** Sin los conjuntos solo se pueden revisar los cuatro de siempre. */
  it('sin plantilla, lo que no es uno de los cuatro se avisa', () => {
    expect(revisarConfig({ X: { normal: 'fuerza' } })[0]).toContain('fuerza');
  });
});
