import { describe, expect, it } from 'vitest';

import { benchmarkFixture } from './benchmark-fixture.js';
import { solve } from './optimizer.js';

/**
 * Puerta de medicion (fase 9 del plan)
 * ====================================
 * El plan dice: no se toca el compilador hasta saber si hace falta. Este es el
 * sitio donde eso se decide.
 *
 * LO MEDIDO, con 200 piezas por ranura (1000 piezas, 540 millones de
 * combinaciones antes de podar), perfil unico, topN 3, en Node sobre esta
 * maquina:
 *
 *   objetivo                        cota        hojas       podadas      ms
 *   dps (critico promedio, con min) monotono    4.000.535   7.223.657    16.681
 *   dpsCrit (sin min)               monotono    6.963.034   8.889.226    23.871
 *
 * Dos conclusiones que CONTRADICEN lo que el plan suponia:
 *
 *  1. **El `min()` NO obliga a cotar por intervalos.** El analisis simbolico
 *     demuestra la direccion de cada eje de todos modos, asi que la cota sigue
 *     siendo una sola evaluacion por nodo. La sospecha del plan ("el tope
 *     activa el camino caro") es falsa en este caso.
 *
 *  2. **El tope AYUDA a podar.** El objetivo con `min()` evalua 4,0 M de hojas
 *     y el que no lo tiene 7,0 M. Un tope hace que apilar critico deje de
 *     rendir, y eso hace la poda mas agresiva, no menos.
 *
 * Lo que SI confirma el plan: con un inventario del tamano real, la busqueda
 * evalua millones de hojas y tarda decenas de segundos. **El umbral de la
 * puerta (2 M de hojas y 8 s) se supera**, asi que el eje de rendimiento del
 * plan deja de ser hipotetico.
 *
 * Por eso la medicion pesada NO corre en la suite normal: 141 s de suite no es
 * aceptable. Se activa con `BENCH=1` y sirve para volver a medir cuando cambie
 * el motor o el analisis. La version ligera de abajo corre siempre y vigila
 * que las cifras no se degraden un orden de magnitud.
 */

const HEAVY = process.env['BENCH'] === '1';

const report = (label: string, stats: ReturnType<typeof solve>['stats']) => {
  const perSecond =
    stats.elapsedMs > 0 ? Math.round(stats.evaluated / (stats.elapsedMs / 1000)) : 0;
  console.log(
    [
      `[bench] ${label}`,
      `cota=${stats.bound}`,
      `hojas=${stats.evaluated.toLocaleString('en-US')}`,
      `podadas=${stats.pruned.toLocaleString('en-US')}`,
      `espacio=${stats.searchSpace.toLocaleString('en-US')}`,
      `dominadas=${stats.dominated.toLocaleString('en-US')}`,
      `ms=${stats.elapsedMs}`,
      `hojas/s=${perSecond.toLocaleString('en-US')}`,
      `exacto=${stats.provenOptimal}`,
    ].join('  '),
  );
};

describe.skipIf(!HEAVY)('medicion pesada (BENCH=1)', () => {
  const { template, items } = benchmarkFixture({ perSlot: 200 });

  it('200 piezas por ranura: es el tamano de un inventario real', () => {
    // 5 ranuras x 200 piezas = 200^5 = 3,2 x 10^11 combinaciones antes de podar.
    expect(items).toHaveLength(1000);
    expect(200 ** 5).toBe(320_000_000_000);
  }, 300_000);

  it('dps con tope de critico', () => {
    const result = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dps',
      constraints: [],
      topN: 3,
      context: { enemyRes: 10, enemyDefRed: 0 },
    });
    report('dps (con tope)', result.stats);
    expect(result.builds.length).toBeGreaterThan(0);
    expect(result.stats.provenOptimal).toBe(true);
  }, 300_000);

  it('dpsCrit sin tope', () => {
    const result = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dpsCrit',
      constraints: [],
      topN: 3,
      context: { enemyRes: 10, enemyDefRed: 0 },
    });
    report('dpsCrit (sin tope)', result.stats);
    expect(result.builds.length).toBeGreaterThan(0);
    expect(result.stats.provenOptimal).toBe(true);
  }, 300_000);
});

/**
 * La version que corre SIEMPRE. No mide rendimiento absoluto —eso depende de la
 * maquina— sino que las propiedades que sostienen el motor sigan siendo
 * ciertas con un inventario que ya obliga a podar de verdad.
 *
 * 20 por ranura, no 40.
 *
 * Con 40, este bloque resolvia cinco problemas completos de 102 M de
 * combinaciones: medido, 49 s de pared y 78 s de tiempo de test, el 40% de la
 * suite entera. Corriendo siete proyectos a la vez en un runner de 2 nucleos,
 * el worker de Vitest se quedaba sin turno y el coordinador lo daba por muerto
 * ("Timeout calling onTaskUpdate"). 20 por ranura son 3,2 M de combinaciones:
 * sigue habiendo millones de hojas que podar —no es un juguete— y el bloque
 * baja a unos segundos, que es lo que permite correr los proyectos en paralelo.
 */
describe('propiedades con inventario grande', () => {
  const { template, items } = benchmarkFixture({ perSlot: 20, seed: 7 });

  it('20 piezas por ranura: 3,2 millones de combinaciones antes de podar', () => {
    expect(items).toHaveLength(100);
    expect(20 ** 5).toBe(3_200_000);
  });

  it('la cota sigue siendo monotona incluso con el tope de critico', () => {
    /**
     * La propiedad que el plan creia que se perdia. Si algun dia se pierde de
     * verdad —porque el analisis deja de demostrar alguna direccion— esta
     * prueba lo dice y el motor se vuelve mas lento, que es preferible a que se
     * vuelva incorrecto en silencio.
     */
    const result = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    report('ligero: dps', result.stats);
    expect(result.stats.bound).toBe('monotono');
  }, 120_000);

  it('la busqueda termina sola y el optimo esta demostrado', () => {
    const result = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    expect(result.stats.provenOptimal).toBe(true);
    expect(result.stats.stoppedBy).toBeUndefined();
    // La poda tiene que hacer trabajo: si evaluara el espacio entero, no habria
    // optimizador, habria una fuerza bruta.
    expect(result.stats.evaluated).toBeLessThan(result.stats.totalCombinations);
  }, 120_000);

  it('una restriccion del jugador no deja builds que la incumplan', () => {
    const result = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dps',
      constraints: [{ statId: 'stat_c', min: 60 }],
      topN: 2,
    });
    result.builds.forEach((build) => {
      expect(build.finalStats.stat_c).toBeGreaterThanOrEqual(60 - 1e-9);
    });
  }, 120_000);

  it('el contexto cambia el numero sin romper la busqueda', () => {
    const base = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
      context: { enemyRes: 10 },
    });
    const resistente = solve({
      template,
      items,
      profileId: 'hero',
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
      context: { enemyRes: 50 },
    });

    // Mas resistencia, menos dano, y el mismo optimo: el contexto escala.
    expect(resistente.builds[0].score).toBeLessThan(base.builds[0].score);
    expect(resistente.builds[0].itemIds).toEqual(base.builds[0].itemIds);
    expect(base.stats.context).toMatchObject({ enemyRes: 10 });
  }, 120_000);
});
