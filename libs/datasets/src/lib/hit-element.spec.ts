import { describe, expect, it } from 'vitest';

import { dmgBonusFormula, hitElement, tieneGolpesFisicos } from './hit-element.js';

/**
 * De qué elemento es cada golpe.
 *
 * El caso que motiva todo esto está en los tests de Eula: hoy su bono de daño
 * SUMA criogénico y físico, porque el dataset le marca los dos flags. En el
 * juego son excluyentes.
 */

/** Perfiles con la forma real: flags `sel_*` y `wt_*` a 1 o 0. */
const ayaka = { sel_cryo: 1, sel_pyro: 0, wt_sword: 1, wt_catalyst: 0 };
const huTao = { sel_pyro: 1, sel_cryo: 0, wt_polearm: 1, wt_catalyst: 0 };
const klee = { sel_pyro: 1, wt_catalyst: 1, wt_sword: 0 };

/**
 * Que flags implican "nunca pega fisico" en estos datos de prueba.
 *
 * El motor no lo sabe: lo declara la plantilla. Aqui se declara para los tests.
 */
const FLAGS_SIEMPRE_ELEMENTAL = ['wt_catalyst'];
const eula = { sel_cryo: 1, sel_physical: 1, wt_claymore: 1, wt_catalyst: 0 };
const noelle = { sel_geo: 1, wt_claymore: 1, wt_catalyst: 0 };

describe('hitElement: la regla del juego', () => {
  /** Normal, cargado y caída son físicos salvo en catalizador. */
  it('el ataque normal de una espada es fisico', () => {
    expect(hitElement('normal', ayaka)).toBe('physical');
    expect(hitElement('charged', ayaka)).toBe('physical');
    expect(hitElement('plunge', ayaka)).toBe('physical');
  });

  /** Con o sin espada encantada por su propia mecánica, el default es físico. */
  it('la habilidad y el burst son del elemento del personaje', () => {
    expect(hitElement('skill', ayaka)).toBe('cryo');
    expect(hitElement('burst', ayaka)).toBe('cryo');
    expect(hitElement('burst', huTao)).toBe('pyro');
    expect(hitElement('skill', noelle)).toBe('geo');
  });

  /**
   * Un catalizador NO tiene golpes fisicos: hasta su normal hace dano elemental.
   * Sin esta regla, el normal de Klee recibiria bonus fisico y no piro.
   */
  it('un catalizador hace dano elemental incluso con el normal', () => {
    expect(hitElement('normal', klee, null, FLAGS_SIEMPRE_ELEMENTAL)).toBe('pyro');
    expect(hitElement('charged', klee, null, FLAGS_SIEMPRE_ELEMENTAL)).toBe('pyro');
    expect(hitElement('plunge', klee, null, FLAGS_SIEMPRE_ELEMENTAL)).toBe('pyro');
  });

  /**
   * EL CASO QUE ARREGLA EL DEFECTO.
   *
   * Eula tiene `sel_cryo` y `sel_physical` a la vez. Antes, su normal recibia
   * criogenico Y fisico sumados. Ahora su normal es fisico y su burst criogenico:
   * excluyentes, como en el juego.
   */
  it('Eula: normal fisico y burst criogenico, no los dos sumados', () => {
    expect(hitElement('normal', eula)).toBe('physical');
    expect(hitElement('burst', eula)).toBe('cryo');
  });

  it('la infusion convierte lo fisico en elemental', () => {
    expect(hitElement('normal', ayaka, 'cryo')).toBe('cryo');
    expect(hitElement('normal', huTao, 'pyro')).toBe('pyro');
  });

  /** La infusion tambien manda sobre un catalizador, que ya era elemental. */
  it('la infusion manda sobre el arma', () => {
    expect(hitElement('normal', klee, 'hydro', FLAGS_SIEMPRE_ELEMENTAL)).toBe('hydro');
  });

  /** Sin infusion declarada no se inventa nada. */
  it('infusion nula no cambia el resultado', () => {
    expect(hitElement('normal', ayaka, null)).toBe('physical');
    expect(hitElement('normal', ayaka, 'physical')).toBe('physical');
  });

  /** Un perfil sin flags no puede romper: cae a fisico. */
  it('sin base no rompe', () => {
    expect(hitElement('normal', undefined)).toBe('physical');
    expect(hitElement('burst', {})).toBe('physical');
  });
});

describe('dmgBonusFormula', () => {
  /**
   * EL BONO ELEMENTAL VIENE DE DOS SITIOS.
   *
   * El motor separa lo que da el EQUIPO (`cryo_dmg_`, el goblet) de lo que da el PERSONAJE
   * (`base_cryo_dmg_`, su ascension). La formula tiene que sumar los dos, o el dano pierde el
   * de la ascension.
   *
   * Medido con Alhaitham: sin `base_dendro_dmg_` el golpe usaba 62,6 % de bono donde GO
   * muestra 91,4 %, un 24 % de dano de menos.
   */
  it('suma el bono elemental del equipo, el del personaje y el del tipo de ataque', () => {
    expect(dmgBonusFormula('cryo', 'burst')).toBe('allDmg_ + (cryo_dmg_ + base_cryo_dmg_) + dmg_burst_');
  });

  it('un golpe fisico usa el bono fisico, con sus dos mitades', () => {
    expect(dmgBonusFormula('physical', 'normal')).toBe(
      'allDmg_ + (physical_dmg_ + base_physical_dmg_) + dmg_normal_',
    );
  });

  /** Para una habilidad sin bono propio no se inventa un termino. */
  it('sin bono del tipo, solo el elemental (con sus dos mitades)', () => {
    expect(dmgBonusFormula('pyro', 'otra')).toBe('allDmg_ + (pyro_dmg_ + base_pyro_dmg_)');
  });
});

describe('tieneGolpesFisicos', () => {
  it('un catalizador no tiene', () => {
    expect(tieneGolpesFisicos(klee, FLAGS_SIEMPRE_ELEMENTAL)).toBe(false);
  });

  it('el resto si', () => {
    expect(tieneGolpesFisicos(ayaka)).toBe(true);
  });
});

/**
 * LAS DOS LISTAS LAS DECLARA LA PLANTILLA.
 *
 * `normal/charged/plunge` son fisicos y `normal/charged/plunge/skill/burst`
 * tienen bono propio: es la ESTRUCTURA de un juego de accion con talentos. Un
 * juego sin ataque cargado, o con un bono para una habilidad que aqui no existe,
 * declaraba una lista que no podia cambiar.
 *
 * Sin declararlas, los defectos de siempre: asi las plantillas publicadas siguen
 * dando los mismos numeros.
 */
describe('listas de habilidades declaradas por la plantilla', () => {
  it('`physicalAbilities`: sin fisicas, todos los golpes son del elemento', () => {
    expect(hitElement('normal', ayaka, null, undefined, [])).toBe('cryo');
    expect(hitElement('charged', ayaka, null, undefined, ['normal'])).toBe('cryo');
    /** Y si el juego declara otra, esa manda. */
    expect(hitElement('normal', ayaka, null, undefined, ['normal'])).toBe('physical');
  });

  it('`abilitiesWithBonus`: solo las declaradas reciben `dmg_<habilidad>_`', () => {
    expect(dmgBonusFormula('cryo', 'burst', ['normal'])).toBe('allDmg_ + (cryo_dmg_ + base_cryo_dmg_)');
    expect(dmgBonusFormula('cryo', 'normal', ['normal', 'skill'])).toBe(
      'allDmg_ + (cryo_dmg_ + base_cryo_dmg_) + dmg_normal_',
    );
  });

  it('sin declararlas, los defectos de siempre', () => {
    expect(hitElement('normal', ayaka)).toBe('physical');
    expect(dmgBonusFormula('cryo', 'burst')).toBe('allDmg_ + (cryo_dmg_ + base_cryo_dmg_) + dmg_burst_');
  });
});

/**
 * EL FALLO SILENCIOSO DE ESTE MODULO.
 *
 * La plantilla publicada NO lleva `base`: los flags `sel_*` y `wt_*` viven en
 * `characters.json` y se hidratan al cargar. Si alguien pasa el perfil crudo, los
 * flags son `undefined`, `elementoDelPerfil` devuelve `null`, y TODOS los golpes
 * salen fisicos. No hay error: hay 1.798 objetivos con el bono equivocado.
 *
 * Estos dos casos fijan la diferencia para que no vuelva a pasar sin que se note.
 */
describe('plantilla cruda vs hidratada', () => {
  /** Perfil como lo publica la plantilla: sin `base`. */
  const crudo = { id: 'Eula', name: 'Eula · Claymore' };

  /** Perfil hidratado desde el dataset: con flags. */
  const hidratado = { ...crudo, base: eula };

  it('sin `base`, todo sale fisico (el fallo)', () => {
    expect(hitElement('burst', (crudo as { base?: Record<string, number> }).base)).toBe('physical');
  });

  it('con `base`, el burst es criogenico (lo correcto)', () => {
    expect(hitElement('burst', hidratado.base)).toBe('cryo');
  });

  /** Y el caso que mas duele: un catalizador sin `base` parece fisico. */
  it('un catalizador sin `base` pierde su elemento', () => {
    expect(hitElement('normal', undefined)).toBe('physical');
    expect(hitElement('normal', klee, null, FLAGS_SIEMPRE_ELEMENTAL)).toBe('pyro');
  });
});
