import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * LOS EFECTOS DE STAT DE `declaradas` SE APLICAN.
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * `declaradas` tenia esquema, validacion y hasta auditoria, pero **ningun consumidor**:
 * nadie leia `template.declaradas` en el motor. Declarar una pasiva "ATK +20 %" no
 * cambiaba ningun numero, y el silencio era completo.
 *
 * El primer consumidor que escribi tampoco servia: aplicaba el bono a la BASE antes de
 * que `evaluateFull` la reescribiera con `totals` en cada hoja, asi que se perdia en la
 * primera evaluacion. Esta prueba existe porque el codigo "compilaba" en las dos
 * versiones rotas.
 *
 * QUE SE COMPRUEBA, Y POR QUE NO ES LO OBVIO
 * ------------------------------------------
 * No basta con que el numero suba: tiene que subir COMO SUMA. `atk_` es un stat
 * acumulativo cuyo valor es un porcentaje, asi que dos bonos se suman entre ellos:
 *
 *   20 % + 20 %  ->  x1,40 sobre la base     (suma)
 *   (1,20 * 1,20) ->  x1,44                   (producto, MAL)
 *
 * La diferencia es pequena en un caso y crece con cada pasiva, que es exactamente el
 * tipo de error que no se nota hasta que hay veinte declaradas.
 */
describe('declaradas: los efectos de stat llegan al motor', () => {
  /** Plantilla minima: un stat porcentual y un objetivo que lo expone. */
  const plantilla = (declaradas?: GameTemplate['declaradas']): GameTemplate =>
    ({
      schemaVersion: '0.1',
      gameId: 'g',
      name: 'G',
      description: '',
      stats: [{ id: 'atk_', name: 'ATK%', unit: 'percent', aggregate: 'sum', group: 'offense' }],
      slots: [],
      sets: [],
      derived: [],
      objectives: [
        { id: 'bonus', name: 'Bonus', kind: 'linear', monotonic: true, decimals: 2, formula: 'atk_' },
      ],
      baseProfiles: [{ id: 'p', name: 'P', base: { atk_: 0, level: 90, ascension: 6, constellation: 0 } }],
      constrainableStats: [],
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      context: { values: {}, conditionals: { activo: { label: 'Activo', default: 0 } } },
      ...(declaradas ? { declaradas } : {}),
    }) as unknown as GameTemplate;

  const valor = (t: GameTemplate, objetivo = 'bonus', context?: Record<string, number>): number => {
    const r = solve({
      template: t,
      items: [],
      profileId: 'p',
      objectiveId: objetivo,
      constraints: [],
      topN: 1,
      skills: {},
      ...(context ? { context } : {}),
    });
    return r.builds?.[0]?.score ?? NaN;
  };

  const pasiva = (efectos: unknown[], requires?: Record<string, number>) => ({
    p: [{ id: 'x', name: 'X', ...(requires ? { requires } : {}), effects: efectos }],
  });

  it('sin declaradas no cambia nada', () => {
    expect(valor(plantilla())).toBe(0);
  });

  it('una pasiva de +20 % ATK se aplica', () => {
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }]) as never);
    expect(valor(t), 'atk_ con +20').toBeCloseTo(20, 6);
  });

  it('dos pasivas se SUMAN, no se multiplican', () => {
    /**
     * 20 + 20 = 40, no 1,2 * 1,2. Si se multiplicaran, el resultado seria 44 y este
     * aserto lo delataria.
     */
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }, { kind: 'stat', statId: 'atk_', value: 20 }]) as never);
    expect(valor(t), 'suma').toBeCloseTo(40, 6);
    expect(valor(t), 'no es el producto').not.toBeCloseTo(44, 1);
  });

  it('respeta `requires.ascension`: con ascension baja no cuenta', () => {
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }], { ascension: 6 }) as never);
    /** El perfil esta en ascension 6, asi que si cuenta. */
    expect(valor(t)).toBeCloseTo(20, 6);

    /** Y con ascension 3 no. */
    const bajo = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20 }], { ascension: 6 }) as never);
    (bajo.baseProfiles[0].base as Record<string, number>).ascension = 3;
    expect(valor(bajo), 'ascension 3 < 6').toBe(0);
  });

  it('respeta el condicional: apagado no cuenta, encendido si', () => {
    const t = plantilla(pasiva([{ kind: 'stat', statId: 'atk_', value: 20, conditional: 'activo' }]) as never);
    expect(valor(t, 'bonus', { activo: 0 }), 'apagado').toBe(0);
    expect(valor(t, 'bonus', { activo: 1 }), 'encendido').toBeCloseTo(20, 6);
  });

  it('los efectos flatDamage y resShred NO se aplican como stat', () => {
    /**
     * Esos dos se consumen en la formula del golpe y en `enemyResMult`. Si se sumaran
     * aqui, un `flatDamage` de 0,0139 acabaria como "0,0139 % ATK" y ademas se
     * aplicaria dos veces.
     */
    const t = plantilla(
      pasiva([
        { kind: 'flatDamage', hpScalePct: 0.0139, abilities: ['normal'] },
        { kind: 'resShred', resShredPct: 20 },
      ]) as never,
    );
    expect(valor(t), 'no se cuentan como stat').toBe(0);
  });
});

/**
 * EL BONO TIENE QUE LLEGAR AL DANO, NO SOLO AL STAT.
 *
 * POR QUE ESTE BLOQUE EXISTE
 * --------------------------
 * El bloque de arriba comprueba que `atk_` sube. Eso **no** basta: hubo dos versiones del
 * consumidor que pasaban esa prueba y no cambiaban el daño.
 *
 *   1. El bono se sumaba a `vars` y `evaluateFull` la reescribia con `totals`: `atk_`
 *      mostraba 20 y el golpe salia igual.
 *   2. Se sumaba en la hoja de la busqueda, que la evaluacion directa no recorre: el stat
 *      decia 91,6 y el daño seguia en 6013.
 *
 * Las dos veces el sintoma fue el mismo: **dos verdades**. El stat subia y el numero final
 * no. Se detecto midiendo un personaje real (Xingqiu), no con estas pruebas.
 *
 * Este bloque cierra ese hueco: el objetivo es un PRODUCTO con un derivado en medio, como
 * la formula de un golpe de verdad:
 *
 *   dano = totalAtk * critMult * (1 + bono/100)
 *
 * Si el bono no atraviesa `totalAtk` y `dmgBonus`, el daño no se mueve y la prueba falla.
 */
describe('declaradas: el bono atraviesa los derivados hasta el daño', () => {
  /**
   * Plantilla con la forma de un golpe real: un derivado que agrega el aporte y un
   * objetivo que lo multiplica. Es la cadena minima donde el bono puede perderse.
   */
  const plantilla = (declaradas?: GameTemplate['declaradas']): GameTemplate =>
    ({
      schemaVersion: '0.1',
      gameId: 'g',
      name: 'G',
      description: '',
      stats: [
        { id: 'atk', name: 'ATK', unit: 'flat', aggregate: 'sum', group: 'offense' },
        { id: 'atk_', name: 'ATK%', unit: 'percent', aggregate: 'sum', group: 'offense' },
      ],
      slots: [],
      sets: [],
      derived: [
        /**
         * La forma de `totalAtk`: la BASE del perfil por el porcentaje acumulado.
         *
         * `base_atk` es la base del stat `atk` (vive en `vars[S+i]`); `atk` a secas es el
         * APORTE de las piezas (vive en `vars[i]`) y sin piezas vale 0. Usar el segundo
         * daba un derivado en cero y la prueba medía nada.
         */
        { id: 'totalAtk', name: 'Total ATK', formula: 'base_atk * (1 + atk_/100)' },
      ],
      objectives: [
        /**
         * La forma de un golpe: stat derivado * critico * bono. `critMult` no existe
         * aqui, asi que se usa un multiplicador fijo; lo que importa es que el bono
         * pase por `totalAtk`.
         */
        { id: 'dano', name: 'Dano', kind: 'linear', monotonic: true, decimals: 2, formula: 'totalAtk * 2' },
      ],
      baseProfiles: [{ id: 'p', name: 'P', base: { atk: 100, atk_: 0, level: 90, ascension: 6, constellation: 0 } }],
      constrainableStats: [],
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      context: { values: {}, conditionals: {} },
      ...(declaradas ? { declaradas } : {}),
    }) as unknown as GameTemplate;

  const dano = (t: GameTemplate): number => {
    const r = solve({
      template: t,
      items: [],
      profileId: 'p',
      objectiveId: 'dano',
      constraints: [],
      topN: 1,
      skills: {},
    });
    return r.builds?.[0]?.score ?? NaN;
  };

  const conPasiva = (valor: number) =>
    ({
      p: [{ id: 'x', name: 'X', effects: [{ kind: 'stat', statId: 'atk_', value: valor }] }],
    }) as never;

  it('el bono de stat llega al derivado y al daño', () => {
    /**
     * Sin bono: 100 * 1 * 2 = 200.
     * Con +20 %: 100 * 1,2 * 2 = 240.
     */
    expect(dano(plantilla()), 'sin bono').toBeCloseTo(200, 4);
    expect(dano(plantilla(conPasiva(20))), 'con +20 %').toBeCloseTo(240, 4);
  });

  it('el daño sube el porcentaje que toca, no mas ni menos', () => {
    /**
     * Si el bono se aplicara dos veces, el derivado veria +40 % y el daño seria 1680.
     * Si no llegara al derivado, se quedaria en 1200. Los dos fallos que ya ocurrieron
     * caen fuera de este margen.
     */
    const base = dano(plantilla());
    const con = dano(plantilla(conPasiva(20)));
    expect(con / base, `factor ${con / base}`).toBeCloseTo(1.2, 4);
  });

  it('el bono se aplica UNA vez aunque la busqueda evalue muchas hojas', () => {
    /**
     * ESTA es la prueba que caza el doble conteo.
     *
     * Con un inventario vacio hay UNA sola build y `evaluateFull` se llama poquisimas
     * veces: una resta de mas no se nota. El doble conteo aparecio con inventario real
     * (Xingqiu: 5 piezas + arma), donde el arbol explora cientos de hojas sobre el mismo
     * arreglo `vars`.
     *
     * Se monta un inventario con 3 ranuras y 2 opciones cada una: 8 combinaciones, y
     * cada una evalua la hoja. Si el bono no se deshace al salir de `evaluateFull`, el
     * numero final depende de cuantas hojas se visitaron.
     */
    const t = plantilla(conPasiva(20));
    const conSlots = {
      ...t,
      slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
      /**
       * El objetivo mira `totalAtk`, que es `base_atk * (1 + atk_/100)`. Las piezas
       * suman a `atk_`, asi que compiten por el mismo stat: eso basta para que el arbol
       * explore las 8 combinaciones.
       */
      objectives: [{ id: 'dano', name: 'Dano', kind: 'linear', monotonic: true, decimals: 2, formula: 'totalAtk' }],
    } as unknown as GameTemplate;

    const pieza = (id: string, slot: string, atkPct: number) => ({
      id,
      slot,
      setId: null,
      name: id,
      level: 20,
      rarity: 5,
      stats: { atk_: atkPct },
    });

    const items = [
      pieza('a1', 'a', 5), pieza('a2', 'a', 10),
      pieza('b1', 'b', 5), pieza('b2', 'b', 10),
      pieza('c1', 'c', 5), pieza('c2', 'c', 10),
    ];

    const conInventario = (n: number): number => {
      const r = solve({
        template: conSlots,
        items,
        profileId: 'p',
        objectiveId: 'dano',
        constraints: [],
        topN: n,
        skills: {},
      });
      return r.builds?.[0]?.score ?? NaN;
    };

    /**
     * El mejor equipo lleva la pieza de +10 en cada ranura (30) mas los 20 de la pasiva:
     * `100 * (1 + 50/100) = 150`.
     *
     * Da igual cuantas combinaciones se exploren: el mejor numero no puede cambiar. Si el
     * bono se acumulara entre hojas, creceria con el tamano de la busqueda.
     */
    const uno = conInventario(1);
    const cinco = conInventario(5);
    expect(uno, 'topN 1').toBeCloseTo(150, 3);
    expect(cinco, 'topN 5 da el mismo mejor').toBeCloseTo(150, 3);
    expect(uno, 'estable entre corridas').toBeCloseTo(cinco, 6);
  });

  it('dos bonos suman en el derivado: +20 y +20 dan +40 %', () => {
    /** 100 * 1,4 * 2 = 280. Si se multiplicaran seria 288. */
    const dos = {
      p: [
        { id: 'x', name: 'X', effects: [{ kind: 'stat', statId: 'atk_', value: 20 }] },
        { id: 'y', name: 'Y', effects: [{ kind: 'stat', statId: 'atk_', value: 20 }] },
      ],
    } as never;
    expect(dano(plantilla(dos)), 'suma').toBeCloseTo(280, 4);
    expect(dano(plantilla(dos)), 'no producto').not.toBeCloseTo(288, 1);
  });

  /**
   * EL INVARIANTE QUE FALTABA: EL SCORE Y LAS STATS CUENTAN LO MISMO.
   *
   * `solve` devuelve dos cosas que describen la MISMA build:
   *
   *   score       el numero que gano la busqueda
   *   finalStats  las estadisticas que se muestran al jugador
   *
   * Hubo una version en la que el score llevaba el bono y `finalStats` no: el daño salia
   * bien y la ficha del personaje mostraba un ATK sin la pasiva. Dos cifras del mismo
   * personaje que no cuadran entre ellas, y ninguna de las dos pruebas de arriba lo veia
   * porque cada una miraba un solo lado.
   *
   * Este aserto cruza los dos: si el objetivo es `base_atk + atk`, el score tiene que ser
   * exactamente ese total, con el bono sumado UNA vez en los dos sitios.
   */
  it('el score y finalStats cuadran: el bono se cuenta igual en los dos', () => {
    const t = plantilla({
      p: [{ id: 'x', name: 'X', effects: [{ kind: 'stat', statId: 'atk_', value: 20 }] }],
    } as never);

    const r = solve({
      template: t,
      items: [],
      profileId: 'p',
      objectiveId: 'dano',
      constraints: [],
      topN: 1,
      skills: {},
    });
    const build = r.builds?.[0];
    expect(build, 'hay build').toBeDefined();
    if (!build) return;

    /**
     * `totalAtk = base_atk * (1 + atk_/100)` y el objetivo es `totalAtk * 2`.
     *
     * `finalStats.atk_` es el aporte acumulado del stat porcentual: la pasiva son 20.
     * Si el bono apareciera dos veces seria 40, y el score saldria 100*1,4*2 = 280 en
     * vez de 240.
     */
    expect(build.finalStats.atk_, 'atk_ en finalStats').toBeCloseTo(20, 6);
    expect(build.score, 'score').toBeCloseTo(240, 4);

    /** Y el score tiene que poder recalcularse desde las stats: una sola verdad. */
    const reconstruido = (100 as number) * (1 + (build.finalStats.atk_ as number) / 100) * 2;
    expect(reconstruido, 'score recalculado desde finalStats').toBeCloseTo(build.score, 4);
  });
});
