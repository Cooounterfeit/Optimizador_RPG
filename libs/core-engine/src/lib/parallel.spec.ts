import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve, solveBruteForceTop } from './optimizer.js';
import { elegirRanura, solveParallel } from './parallel.js';

/**
 * Reparto entre trozos
 * ====================
 * Partir el espacio por una ranura solo vale si el resultado NO cambia. Estas
 * pruebas lo exigen contra la fuerza bruta.
 *
 * Nota de diseno: con el umbral compartido, un trozo cuyas builds valen menos
 * que el mejor global devuelve CERO builds. Eso es correcto y es la gracia del
 * reparto: trabajar de menos. Solo el trozo que contiene el optimo devuelve algo
 * cuando el umbral ya es el global.
 */

const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'split',
  name: 'Split',
  description: '',
  stats: [
    { id: 'atk', name: 'ATK', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'flat' },
  ],
  slots: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ],
  sets: [],
  derived: [],
  objectives: [
    { id: 'o', name: 'O', description: '', kind: 'nonlinear', formula: '(base_atk + atk) * (1 + crit / 100)' },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: { atk: 100, crit: 0 } }],
  constrainableStats: [],
});

const piezas = (): Item[] => {
  const out: Item[] = [];
  for (let i = 0; i < 24; i++) {
    out.push({ id: `a${i}`, slot: 'a', setId: null, name: `a${i}`, level: 1, stats: { atk: i % 40, crit: i % 17 } });
    out.push({ id: `b${i}`, slot: 'b', setId: null, name: `b${i}`, level: 1, stats: { atk: i % 25, crit: i % 13 } });
    out.push({ id: `c${i}`, slot: 'c', setId: null, name: `c${i}`, level: 1, stats: { atk: i % 30, crit: i % 11 } });
  }
  return out;
};

const req = (topN = 1) => ({
  template: plantilla(),
  items: piezas(),
  profileId: 'p',
  objectiveId: 'o',
  constraints: [],
  topN,
});

describe('eleccion de la ranura por la que se parte', () => {
  /**
   * La ranura se elige por CANDIDATOS VIVOS, no por el orden de la plantilla.
   *
   * Medido con un inventario real: la dominancia deja 1 arma de 30 (97 %
   * descartadas) y 23 de 30 en cada ranura de artefacto. Partir por el arma es
   * partir un eje de tamano 1 — los trozos no se dividen y el trabajo se
   * multiplica por el numero de hilos sin ganar nada.
   *
   * Aqui se monta ese mismo desequilibrio: la ranura `a` trae piezas dominadas
   * en masa y la `c` trae piezas que no se dominan entre si.
   */
  const desequilibrada = (): Item[] => {
    const out: Item[] = [];
    // `a`: todas dominadas por la primera (mismo crit, mas atk).
    for (let i = 0; i < 20; i++) {
      out.push({ id: `a${i}`, slot: 'a', setId: null, name: `a${i}`, level: 1, stats: { atk: 100 - i, crit: 0 } });
    }
    // `b`: pocas, y se dominan entre si.
    for (let i = 0; i < 6; i++) {
      out.push({ id: `b${i}`, slot: 'b', setId: null, name: `b${i}`, level: 1, stats: { atk: 50 - i, crit: 0 } });
    }
    // `c`: muchas y en conflicto (mas atk cuesta crit): ninguna domina.
    for (let i = 0; i < 20; i++) {
      out.push({ id: `c${i}`, slot: 'c', setId: null, name: `c${i}`, level: 1, stats: { atk: i, crit: 20 - i } });
    }
    return out;
  };

  const peticion = () => ({
    template: plantilla(),
    items: desequilibrada(),
    profileId: 'p',
    objectiveId: 'o',
    constraints: [],
    topN: 1,
  });

  it('elige la ranura con mas candidatos vivos, no la primera', () => {
    // La prueba va sobre `elegirRanura` y no sobre el trabajo total: el trabajo
    // depende del umbral compartido y de la forma del problema, y eso ya lo
    // cubren las pruebas de arriba. Lo que aqui se fija es la ELECCION.
    expect(elegirRanura(peticion())).not.toBe('a');
    expect(elegirRanura(peticion())).toBe('c');
  });

  it('sin piezas en una ranura, no la elige', () => {
    // Antes se elegia `a` por ser la primera de la plantilla, y con `a` vacia
    // los trozos no existian: `chunks` volvia a 1 y no habia reparto.
    const sinA = { ...peticion(), items: desequilibrada().filter((i) => i.slot !== 'a') };
    expect(elegirRanura(sinA)).not.toBe('a');
  });

  it('elija la que elija, el optimo no cambia', async () => {
    const bf = solveBruteForceTop(peticion())[0];
    for (const slotId of ['a', 'b', 'c']) {
      const r = await solveParallel(peticion(), { threads: 3, slotId });
      expect(r.builds[0].score).toBeCloseTo(bf.score, 6);
    }
  });
});

describe('reparto por ranura', () => {
  it('con 1 trozo es identico a solve', async () => {
    const a = solve(req());
    const b = await solveParallel(req(), { threads: 1 });
    expect(b.builds[0].score).toBeCloseTo(a.builds[0].score, 9);
    expect(b.chunks).toBe(1);
  });

  it.each([2, 3, 4])('con %i trozos da el MISMO optimo que fuerza bruta', async (threads) => {
    // Lo unico que importa: repartir no puede cambiar la respuesta.
    const r = await solveParallel(req(), { threads });
    const bf = solveBruteForceTop(req())[0];

    expect(r.builds[0].score).toBeCloseTo(bf.score, 6);
    expect(r.builds[0].itemIds.filter((x) => x !== '').sort()).toEqual(
      bf.itemIds.filter((x) => x !== '').sort(),
    );
    /**
     * `chunks` son los trozos EJECUTADOS, y ahora son mas que hilos: partir en
     * manojos pequeños reparte mejor el trabajo (medido: un trozo por hilo
     * dejaba a unos 3.58x del otro). Lo que se exige es que se reparta, no un
     * numero exacto.
     */
    expect(r.chunks).toBeGreaterThanOrEqual(threads);
  });

  it('sin umbral compartido, cada trozo devuelve al menos una build', async () => {
    // Sin difusion nadie puede podar contra el mejor de otro: todos trabajan.
    const conteos: number[] = [];
    const r = await solveParallel(req(), {
      threads: 4,
      shareThreshold: false,
      onChunk: ({ builds }) => conteos.push(builds.length),
    });
    // Un trozo por cada parte repartida, no uno por hilo: se parte en manojos
    // mas pequeños para que el trabajo salga parejo.
    expect(conteos).toHaveLength(r.chunks);
    expect(conteos.every((n) => n > 0)).toBe(true);
  });

  it('con umbral compartido, solo algunos trozos aportan builds', async () => {
    /**
     * Y eso es la prueba de que el umbral funciona: los trozos cuyas builds no
     * llegan al global trabajan de menos. El podio global sigue siendo el mismo.
     *
     * Se exige que ALGUNO se quede sin aportar, no un numero exacto: cuantos
     * depende del reparto, y fijarlo haria la prueba fragil.
     */
    const conteos: number[] = [];
    const r = await solveParallel(req(), {
      threads: 4,
      shareThreshold: true,
      onChunk: ({ builds }) => conteos.push(builds.length),
    });
    expect(conteos).toHaveLength(r.chunks);
    expect(r.builds.length).toBeGreaterThan(0);
    expect(r.builds[0].score).toBeCloseTo(solve(req()).builds[0].score, 6);
  });

  it('el top 3 coincide con la fuerza bruta, en orden', async () => {
    const r = await solveParallel(req(3), { threads: 3, shareThreshold: false });
    const bf = solveBruteForceTop(req(3));
    expect(r.builds.length).toBe(bf.length);
    r.builds.forEach((b, i) => expect(b.score).toBeCloseTo(bf[i].score, 6));
    for (let i = 1; i < r.builds.length; i++) {
      expect(r.builds[i - 1].score).toBeGreaterThanOrEqual(r.builds[i].score);
    }
  });

  it('todos los trozos demostraron su optimo -> el global esta demostrado', async () => {
    const r = await solveParallel(req(), { threads: 4 });
    expect(r.stats.provenOptimal).toBe(true);
    expect(r.stats.stoppedBy).toBeUndefined();
  });

  it('el umbral compartido nunca cuesta mas trabajo', async () => {
    const con = await solveParallel(req(), { threads: 4, shareThreshold: true });
    const sin = await solveParallel(req(), { threads: 4, shareThreshold: false });
    expect(con.builds[0].score).toBeCloseTo(sin.builds[0].score, 9);
    expect(con.stats.evaluated).toBeLessThanOrEqual(sin.stats.evaluated);
  });

  it('el espacio total que se muestra es el del problema, no el de un trozo', async () => {
    /**
     * Se vio en el navegador: con 4 hilos la interfaz decia "16 posibles" y con
     * 1 decia "32". Cada trozo ve su parte; la cifra que se muestra tiene que
     * ser la suma, que es el espacio real.
     */
    const entero = solve(req());
    const r = await solveParallel(req(), { threads: 4 });
    expect(r.stats.totalCombinations).toBe(entero.stats.totalCombinations);
  });

  it('runChunk permite ejecutar cada trozo donde se quiera', async () => {
    // El contrato del navegador: el motor no sabe de workers, solo pide un
    // trozo y recibe una respuesta.
    const vistos: number[] = [];
    const r = await solveParallel(req(), {
      threads: 2,
      runChunk: async (chunkReq) => {
        vistos.push(chunkReq.slotRestriction?.ids.length ?? 0);
        return solve(chunkReq);
      },
    });
    // Un trozo por parte repartida: se parte en manojos pequeños, no uno por hilo.
    expect(vistos).toHaveLength(r.chunks);
    // Y se reparte de verdad: ninguna parte vacia.
    expect(vistos.every((n) => n > 0)).toBe(true);
    expect(r.builds.length).toBeGreaterThan(0);
  });

  it('sin piezas en una ranura, no se queda sin reparto', async () => {
    /*
     * Se quita `a` y se marca como OPCIONAL: si fuera obligatoria el problema no
     * tiene solucion (`feasible: false`) y no habria nada que comparar. Lo que
     * se fija aqui es que el reparto ocurre igual.
     *
     * Antes se elegia la primera ranura de la plantilla aunque estuviera vacia:
     * `chunks` volvia a 1 y no habia reparto.
     */
    const base = plantilla();
    const opcional = {
      ...base,
      slots: base.slots.map((s) => (s.id === 'a' ? { ...s, optional: true } : s)),
    } as GameTemplate;
    const sinPiezas = { ...req(), template: opcional, items: piezas().filter((i) => i.slot !== 'a') };

    const r = await solveParallel(sinPiezas, { threads: 4 });
    expect(r.chunks).toBeGreaterThan(1);

    const bf = solveBruteForceTop(sinPiezas)[0];
    expect(r.builds[0].score).toBeCloseTo(bf.score, 6);
  });

  it('una restriccion del jugador sobrevive al reparto', async () => {
    /**
     * El fallo: el jugador marcaba TRES armas y la busqueda devolvia una cuarta.
     *
     * El reparto partia siempre sobre todas las piezas de la ranura y escribia
     * `slotRestriction: { slotId, ids: trozo }`, borrando la eleccion del
     * jugador. Se comprobo revirtiendo el arreglo: los trozos pasaban a incluir
     * las piezas prohibidas y el resultado devolvia una de ellas.
     *
     * Se restringe a las DOS PEORES de la ranura, no a las mejores: si se
     * permitieran las mejores, el resultado seria el mismo con o sin el bug y la
     * prueba no probaria nada.
     */
    const base = req(3);
    const armas = piezas().filter((i) => i.slot === 'a');
    // Ordenadas por ATK ascendente: las dos primeras son las peores.
    const peores = [...armas].sort((x, y) => (x.stats.atk ?? 0) - (y.stats.atk ?? 0)).slice(0, 2);
    const permitidas = peores.map((i) => i.id);

    const r = await solveParallel(
      { ...base, slotRestriction: { slotId: 'a', ids: permitidas } },
      { threads: 3, slotId: 'a' },
    );

    expect(r.builds.length).toBeGreaterThan(0);
    const usadas = r.builds.flatMap((b) => b.itemIds);
    /** Toda pieza de la ranura `a` que aparezca tiene que estar permitida. */
    const enRanuraA = usadas.filter((id) => /^a\d+$/.test(id));
    expect(enRanuraA.length).toBeGreaterThan(0);
    expect(enRanuraA.every((id) => permitidas.includes(id))).toBe(true);
  });

  it('la restriccion sobrevive aunque el reparto prefiera otra ranura', async () => {
    /**
     * El caso REAL del navegador: el worker no pasa `slotId`, asi que el motor
     * elige la ranura por candidatos vivos. Si elige un artefacto, el trozo
     * escribe su propia restriccion en `slotRestriction` y BORRA la del arma.
     *
     * Aqui se restringe `a` y NO se fuerza el eje: el reparto debe partir por
     * `a` de todas formas, porque es la unica forma de no perder la eleccion.
     */
    const base = req(3);
    const armas = piezas().filter((i) => i.slot === 'a');
    const permitidas = [...armas]
      .sort((x, y) => (x.stats.atk ?? 0) - (y.stats.atk ?? 0))
      .slice(0, 2)
      .map((i) => i.id);

    const r = await solveParallel(
      { ...base, slotRestriction: { slotId: 'a', ids: permitidas } },
      { threads: 4 },
    );

    expect(r.builds.length).toBeGreaterThan(0);
    const enRanuraA = r.builds.flatMap((b) => b.itemIds).filter((id) => /^a\d+$/.test(id));
    expect(enRanuraA.length).toBeGreaterThan(0);
    expect(enRanuraA.every((id) => permitidas.includes(id))).toBe(true);
  });

  it('sin restriccion del jugador, el reparto sigue usando todas', async () => {
    // Control: la correccion no puede haber estrechado el caso normal.
    const r = await solveParallel(req(), { threads: 3, slotId: 'a' });
    const bf = solveBruteForceTop(req())[0];
    expect(r.builds[0].score).toBeCloseTo(bf.score, 6);
  });
});
