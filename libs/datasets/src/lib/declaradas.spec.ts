import { describe, expect, it } from 'vitest';

import { formulasDe, revisarDeclaradas, type DeclaradasConfig } from './declaradas.js';

/**
 * Pasivas y constelaciones declaradas.
 *
 * No se extraen del texto porque no se puede: el dataset trae 370 pasivas en
 * prosa y 277 mencionan un porcentaje, pero varias de esas son de cocina o
 * alquimia. Un numero inventado es peor que un hueco.
 *
 * Lo que SI se prueba aqui es que una declaracion mal escrita se detecta: un id
 * de estadistica que no existe, un condicional que no esta, una constelacion
 * fuera de rango. Eso es lo que evita que una pasiva se aplique en silencio al
 * personaje equivocado.
 */

const PERFILES = new Set(['KamisatoAyaka', 'HuTao']);
const STATS = new Set(['normal_dmg_', 'atk_', 'critRate_', 'charged_dmg_']);
const CONDICIONES = new Set(['afterSkill', 'under50hp']);

describe('revisarDeclaradas', () => {
  const ok: DeclaradasConfig = {
    KamisatoAyaka: [
      {
        id: 'a1',
        name: 'Amatsumi Kunitsumi Sanctification',
        requires: { ascension: 1 },
        effects: [{ statId: 'normal_dmg_', value: 30, conditional: 'afterSkill' }],
      },
    ],
  };

  it('una declaracion correcta no da avisos', () => {
    expect(revisarDeclaradas(ok, PERFILES, STATS, CONDICIONES)).toEqual([]);
  });

  /** Un id mal escrito no hace nada: ni error ni efecto. */
  it('detecta un perfil que no existe', () => {
    const malo = { NoExiste: ok.KamisatoAyaka };
    expect(revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES)[0]).toContain('no existe');
  });

  it('detecta una estadistica que la plantilla no tiene', () => {
    const malo: DeclaradasConfig = {
      HuTao: [{ id: 'a1', name: 'X', effects: [{ statId: 'inventada_', value: 10 }] }],
    };
    expect(revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES)[0]).toContain('inventada_');
  });

  /** Un condicional inexistente dejaria el efecto siempre apagado o siempre encendido. */
  it('detecta un condicional que no existe', () => {
    const malo: DeclaradasConfig = {
      HuTao: [{ id: 'a1', name: 'X', effects: [{ statId: 'atk_', value: 10, conditional: 'fantasma' }] }],
    };
    expect(revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES)[0]).toContain('fantasma');
  });

  it('detecta un valor que no es numero', () => {
    const malo = {
      HuTao: [{ id: 'a1', name: 'X', effects: [{ statId: 'atk_', value: Number.NaN }] }],
    } as DeclaradasConfig;
    expect(revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES)[0]).toContain('no es numero');
  });

  it('detecta una pasiva sin efectos', () => {
    const malo: DeclaradasConfig = { HuTao: [{ id: 'a1', name: 'X', effects: [] }] };
    expect(revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES)[0]).toContain('ningun efecto');
  });

  /**
   * `requires` ES UN MAPA LIBRE.
   *
   * Antes habia dos campos fijos (`ascension` y `constellation`) con tope 6, que
   * es el numero de rangos de UN juego. Un juego con ocho rangos no podia
   * declararlos, y el tope no protegía de nada: solo rechazaba plantillas
   * validas de otros juegos.
   */
  it('un requisito por encima de 6 ya no es un error', () => {
    const otro: DeclaradasConfig = {
      HuTao: [{ id: 'c9', name: 'X', requires: { constellation: 9 }, effects: [{ statId: 'atk_', value: 1 }] }],
    };
    expect(revisarDeclaradas(otro, PERFILES, STATS, CONDICIONES)).toEqual([]);

    const rango: DeclaradasConfig = {
      HuTao: [{ id: 'r3', name: 'R3', requires: { rango: 3 }, effects: [{ statId: 'atk_', value: 1 }] }],
    };
    expect(revisarDeclaradas(rango, PERFILES, STATS, CONDICIONES), 'clave propia del juego').toEqual([]);
  });

  /** Lo que si es un error: una clave sin nombre, o un minimo que no es un numero valido. */
  it('detecta una clave vacia y un valor negativo', () => {
    const malo: DeclaradasConfig = {
      HuTao: [
        {
          id: 'c1',
          name: 'X',
          requires: { '  ': 1, rango: -1 },
          effects: [{ statId: 'atk_', value: 1 }],
        },
      ],
    };
    const avisos = revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES);
    expect(avisos.some((a) => a.includes('sin nombre')), avisos.join(' | ')).toBe(true);
    expect(avisos.some((a) => a.includes('rango')), avisos.join(' | ')).toBe(true);
  });
});

describe('formulasDe', () => {
  /** Una pasiva condicional solo suma cuando su condicional esta encendido. */
  it('con condicional, multiplica por el', () => {
    const f = formulasDe({
      id: 'a1',
      name: 'X',
      effects: [{ statId: 'normal_dmg_', value: 30, conditional: 'afterSkill' }],
    });
    expect(f).toEqual([{ statId: 'normal_dmg_', formula: 'cond_afterSkill * 30' }]);
  });

  /** Sin condicional se aplica siempre: el valor tal cual. */
  it('sin condicional, el valor directo', () => {
    const f = formulasDe({ id: 'a1', name: 'X', effects: [{ statId: 'atk_', value: 18 }] });
    expect(f).toEqual([{ statId: 'atk_', formula: '18' }]);
  });

  /** Una pasiva puede tocar varias estadisticas a la vez. */
  it('varios efectos producen varias formulas', () => {
    const f = formulasDe({
      id: 'a1',
      name: 'X',
      effects: [
        { statId: 'atk_', value: 20 },
        { statId: 'critRate_', value: 8 },
      ],
    });
    expect(f.map((x) => x.statId)).toEqual(['atk_', 'critRate_']);
  });
});
