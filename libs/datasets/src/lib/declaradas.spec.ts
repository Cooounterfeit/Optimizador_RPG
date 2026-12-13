import { describe, expect, it } from 'vitest';

import {
  escalaPlanaDe,
  formulasDe,
  revisarDeclaradas,
  terminosPlanosDe,
  type DeclaradasConfig,
} from './declaradas.js';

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

/**
 * EL DANO PLANO DICE DE QUE STAT CUELGA.
 *
 * Antes la formula llevaba `totalHp` escrito a mano dentro: era el derivado de UN
 * juego. Una plantilla cuyo derivado se llamara `hpMax` recibia `0.0139 * totalHp`,
 * una formula que no compila, y el error solo aparecia al calcular.
 *
 * El nombre viejo (`hpScalePct`) se sigue leyendo y se normaliza a
 * `{ scaleStat: 'totalHp', scalePct }`, que es lo que traen las plantillas
 * publicadas: por los dos caminos sale EXACTAMENTE la misma formula.
 */
describe('flatDamage: el stat lo declara el efecto', () => {
  const conFormaVieja = {
    id: 'a4',
    name: 'A4',
    effects: [{ kind: 'flatDamage' as const, hpScalePct: 0.0139, abilities: ['normal'] }],
  };
  const conFormaNueva = {
    id: 'a4',
    name: 'A4',
    effects: [
      {
        kind: 'flatDamage' as const,
        scaleStat: 'totalHp',
        scalePct: 0.0139,
        abilities: ['normal'],
      },
    ],
  };

  it('la forma vieja y la nueva dan la misma formula', () => {
    expect(terminosPlanosDe(conFormaVieja)).toEqual(terminosPlanosDe(conFormaNueva));
    expect(terminosPlanosDe(conFormaVieja)[0].formula).toBe('0.0139 * totalHp');
  });

  it('el nombre viejo se normaliza a `totalHp`', () => {
    expect(escalaPlanaDe(conFormaVieja.effects[0])).toEqual({ scaleStat: 'totalHp', scalePct: 0.0139 });
  });

  /** Un derivado propio del juego: el termino lo nombra tal cual. */
  it('un stat declarado por el autor se usa tal cual', () => {
    const otro = {
      id: 'a1',
      name: 'A1',
      effects: [{ kind: 'flatDamage' as const, scaleStat: 'vidaMax', scalePct: 0.5 }],
    };
    expect(terminosPlanosDe(otro)[0].formula).toBe('0.5 * vidaMax');
  });

  it('un efecto plano sin escala no emite termino', () => {
    const vacio = { id: 'a1', name: 'A1', effects: [{ kind: 'flatDamage' as const }] };
    expect(terminosPlanosDe(vacio)).toEqual([]);
    expect(escalaPlanaDe(vacio.effects[0])).toBeNull();
  });

  /** El condicional sigue escribiendose igual con la forma nueva. */
  it('con condicional, la forma nueva tambien lo respeta', () => {
    const cond = {
      id: 'a1',
      name: 'A1',
      effects: [{ kind: 'flatDamage' as const, scaleStat: 'totalHp', scalePct: 0.5, conditional: 'x' }],
    };
    expect(terminosPlanosDe(cond)[0].formula).toBe('cond_x * 0.5 * totalHp');
  });
});

/**
 * UN `flatDamage` QUE NOMBRA UN STAT INEXISTENTE ES UN ERROR, NO UN HUECO.
 *
 * Sin esta comprobacion el validador decia "todo bien" y la formula se emitia
 * igual. El fallo aparecia al calcular, con un "variable desconocida" que parece
 * del motor y es de la declaracion.
 */
describe('revisarDeclaradas: la escala del dano plano', () => {
  const STATS = new Set(['normal_dmg_', 'atk_']);
  const DERIVADOS = new Set(['totalHp', 'totalAtk']);

  it('un derivado de la plantilla vale', () => {
    const ok: DeclaradasConfig = {
      HuTao: [
        {
          id: 'a4',
          name: 'X',
          effects: [{ kind: 'flatDamage', scaleStat: 'totalHp', scalePct: 0.0139 }],
        },
      ],
    };
    expect(revisarDeclaradas(ok, PERFILES, STATS, CONDICIONES, DERIVADOS)).toEqual([]);
  });

  /** La forma vieja usa `totalHp`, que aqui esta declarado: tampoco avisa. */
  it('la forma vieja se valida contra `totalHp`', () => {
    const vieja: DeclaradasConfig = {
      HuTao: [{ id: 'a4', name: 'X', effects: [{ kind: 'flatDamage', hpScalePct: 0.0139 }] }],
    };
    expect(revisarDeclaradas(vieja, PERFILES, STATS, CONDICIONES, DERIVADOS)).toEqual([]);
  });

  it('un stat que no existe da un aviso claro', () => {
    const malo: DeclaradasConfig = {
      HuTao: [{ id: 'a4', name: 'X', effects: [{ kind: 'flatDamage', scaleStat: 'inventado', scalePct: 1 }] }],
    };
    const avisos = revisarDeclaradas(malo, PERFILES, STATS, CONDICIONES, DERIVADOS);
    expect(avisos).toHaveLength(1);
    expect(avisos[0], avisos[0]).toContain('inventado');
    expect(avisos[0], avisos[0]).toContain('stat ni un derivado');
  });

  /** Sin `totalHp` entre los derivados, la forma vieja tampoco cuela. */
  it('sin el derivado, la forma vieja avisa igual', () => {
    const vieja: DeclaradasConfig = {
      HuTao: [{ id: 'a4', name: 'X', effects: [{ kind: 'flatDamage', hpScalePct: 0.5 }] }],
    };
    expect(revisarDeclaradas(vieja, PERFILES, STATS, CONDICIONES)[0]).toContain('totalHp');
  });
});
