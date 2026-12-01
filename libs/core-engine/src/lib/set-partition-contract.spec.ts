import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item, SolveRequest, SolveStats } from '@zenith/shared-types';

import { benchmarkFixture } from './benchmark-fixture.js';
import { repartoDelPlazo, solve } from './optimizer.js';

/**
 * El contrato de la particion, desde fuera
 * =======================================
 * La fase 12 partio la busqueda en N. Estas pruebas miran lo que un consumidor
 * del motor puede observar, no la implementacion:
 *
 *   - `deadlineMs` es un plazo para la PREGUNTA, no para cada trozo;
 *   - `stoppedBy: 'tiempo'` es cierto si se acabo el plazo;
 *   - las cifras que se muestran no pueden ser incoherentes (evaluadas <=
 *     combinaciones, porcentaje podado entre 0 y 100);
 *   - `provenOptimal` solo si TODAS las particiones demostraron su optimo.
 */

const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'limit',
  name: 'Limit',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ],
  sets: [
    { id: 'plain', name: 'Plain', tiers: [] },
    {
      id: 'p1',
      name: 'P1',
      tiers: [{ pieces: 2, label: '2', effects: {}, context: { one: 1 } }],
    },
    {
      id: 'p2',
      name: 'P2',
      tiers: [{ pieces: 2, label: '2', effects: {}, context: { two: 1 } }],
    },
  ],
  derived: [],
  objectives: [
    {
      id: 'o',
      name: 'O',
      description: '',
      kind: 'nonlinear',
      formula: '(base_atk + atk) * (1 + if(cond_one, 1, 0) + if(cond_two, 2, 0))',
    },
  ],
  baseProfiles: [{ id: 'p', name: 'P', base: { atk: 1 } }],
  constrainableStats: [],
  context: {
    values: {},
    conditionals: { one: { label: 'one', default: 0 }, two: { label: 'two', default: 0 } },
  },
});

/** Muchas piezas para que la busqueda tarde lo suficiente. */
const piezas = (): Item[] => {
  const out: Item[] = [];
  for (let i = 0; i < 60; i++) {
    out.push({ id: `a${i}`, slot: 'a', setId: i % 2 ? 'p1' : 'p2', name: `a${i}`, level: 1, stats: { atk: i % 7 } });
    out.push({ id: `b${i}`, slot: 'b', setId: i % 2 ? 'p1' : 'p2', name: `b${i}`, level: 1, stats: { atk: i % 5 } });
    out.push({ id: `c${i}`, slot: 'c', setId: i % 2 ? 'p1' : 'p2', name: `c${i}`, level: 1, stats: { atk: i % 3 } });
  }
  return out;
};

/**
 * Inventario que SI tarda, para que el plazo se note.
 *
 * Se parte del fixture de benchmark, que existe justo para esto: cinco stats,
 * derivados encadenados y piezas repartidas. Un inventario de juguete con dos
 * stats se poda hasta 4 candidatos por ranura y el reloj ni se mira, con lo que
 * una prueba de plazo no probaria nada.
 *
 * Se le anaden dos conjuntos condicionantes para que la particion este activa.
 */
const pesada = (perSlot: number): { template: GameTemplate; items: Item[] } => {
  const base = benchmarkFixture({ perSlot, seed: 11 });
  return {
    template: {
      ...base.template,
      sets: [
        { id: 'plain', name: 'Plain', tiers: [] },
        { id: 'pa', name: 'PA', tiers: [{ pieces: 2, label: '2', effects: {}, context: { one: 1 } }] },
        { id: 'pb', name: 'PB', tiers: [{ pieces: 2, label: '2', effects: {}, context: { two: 1 } }] },
      ],
      objectives: base.template.objectives.map((o) =>
        o.id === 'dps'
          ? { ...o, formula: `(${o.formula}) * (1 + if(cond_one, 0.1, 0) + if(cond_two, 0.2, 0))` }
          : o,
      ),
      context: {
        // `context` es opcional en el contrato; el fixture base no lo trae.
        values: base.template.context?.values ?? {},
        conditionals: { one: { label: 'one', default: 0 }, two: { label: 'two', default: 0 } },
      },
    },
    // La mitad de las piezas, al conjunto A; un cuarto, al B; el resto sueltas.
    items: base.items.map((it, i) => ({
      ...it,
      setId: i % 4 === 0 ? 'pa' : i % 4 === 1 ? 'pb' : null,
    })),
  };
};

const reqPesada = (extra: Partial<SolveRequest> = {}): SolveRequest => {
  const { template, items } = pesada(14);
  return {
    template,
    items,
    profileId: 'hero',
    objectiveId: 'dps',
    constraints: [],
    topN: 1,
    context: { enemyRes: 10, enemyDefRed: 0 },
    ...extra,
  } as SolveRequest;
};

const req = (extra: Partial<SolveRequest> = {}): SolveRequest =>
  ({
    template: plantilla(),
    items: piezas(),
    profileId: 'p',
    objectiveId: 'o',
    constraints: [],
    topN: 1,
    ...extra,
  }) as SolveRequest;

describe('plazo y cancelacion con particiones', () => {
  it('el plazo es para la pregunta entera, no para cada trozo', () => {
    /**
     * El bug: cada particion recibia el plazo ENTERO. Con cuatro particiones y
     * 400 ms, la respuesta podia tardar 1,6 s; el usuario habia pedido 400.
     *
     * Se prueba sobre el reparto, que es donde estaba el fallo, y no sobre el
     * tiempo total.
     *
     * La primera version de esta prueba miraba `elapsedMs < plazo * 2.5`, y NO
     * detectaba el bug: con el plazo agotado en la primera particion el bucle
     * corta (`optimizer.ts`, `if (reparto !== undefined && Date.now() - t0 >= plazo) break`)
     * y el reparto de las demas nunca llega a importar. Verificado
     * reintroduciendo el bug a proposito: los 7 casos seguian en verde.
     */
    // Primera particion de cuatro: le toca un cuarto de lo que queda.
    expect(repartoDelPlazo(400, 4)).toBe(100);
    expect(repartoDelPlazo(400, 1)).toBe(400);

    /**
     * La suma de los repartos no puede pasar del plazo. Si cada una recibiera el
     * entero, la suma seria 4 x 400: este es el invariante que se rompia.
     */
    const plazo = 400;
    let restante = plazo;
    let suma = 0;
    for (let quedan = 4; quedan >= 1; quedan--) {
      const suyo = repartoDelPlazo(restante, quedan);
      suma += suyo;
      // Se simula que la particion consume justo su parte (el peor caso).
      restante = Math.max(0, restante - suyo);
    }
    expect(suma).toBeLessThanOrEqual(plazo);

    // Y que el motor lo usa: con plazo, el numero de particiones es el que corta.
    const r = solve(reqPesada(), { deadlineMs: plazo });
    expect(r.stats.partition).toBeGreaterThan(1);
    expect(r.stats.stoppedBy === 'tiempo' || r.stats.elapsedMs <= plazo * 2.5).toBe(true);
  });

  it('agotar el plazo se informa como tiempo, no como exito', () => {
    /**
     * Cada particion que se queda sin tiempo devolvia `provenOptimal: false`
     * pero sin `stoppedBy`, asi que la interfaz lo pintaba como "encontrada"
     * en vez de "se acabo el tiempo". Es la diferencia entre "esta es la mejor"
     * y "esto es lo que me dio tiempo a mirar".
     *
     * Plazo 0 con `progressEvery: 1` agota el tiempo en el primer nodo de forma
     * determinista: con un inventario pequeno el reloj ni se miraria.
     */
    const r = solve(req(), { deadlineMs: 0, progressEvery: 1 });
    expect(r.stats.provenOptimal).toBe(false);
    expect(r.stats.stoppedBy).toBe('tiempo');
  });

  it('cancelar a mano se informa como usuario', () => {
    let calls = 0;
    const r = solve(req(), { shouldCancel: () => ++calls > 2, progressEvery: 1 });
    expect(r.stats.provenOptimal).toBe(false);
    expect(r.stats.stoppedBy).toBe('usuario');
  });

  it('las cifras que se muestran son coherentes con la particion', () => {
    /**
     * `evaluated` se suma entre particiones y `totalCombinations` no. Si cada
     * trozo evalua cerca del total, la suma lo supera y la interfaz muestra
     * mas hojas evaluadas que combinaciones existen (o un porcentaje podado
     * negativo, que se recorta a 0 y queda como si nada se hubiera podado).
     */
    const r = solve(req({ topN: 3 }));
    const s: SolveStats = r.stats;
    const piezasTotales = s.evaluated + s.pruned;
    expect(s.evaluated).toBeLessThanOrEqual(piezasTotales);
    // La cuenta que ve el usuario, tal cual la hace la interfaz.
    const share = 100 * (1 - s.evaluated / (s.totalCombinations || 1));
    expect(share).toBeGreaterThanOrEqual(0);
    expect(share).toBeLessThanOrEqual(100);
  });

  it('al agotarse el plazo se devuelve lo encontrado, no un podio vacio', () => {
    /**
     * Un plazo corto debe quedarse con lo que dio tiempo a mirar, no con nada:
     * para eso se pide un plazo. Y el resultado tiene que venir marcado como
     * incompleto, porque no ha recorrido todas las particiones.
     *
     * Plazo 0 no vale como prueba: no es una pregunta, es "no trabajes". Con 0
     * la particion base se corta en el primer nodo y el resto ni se intenta, que
     * es lo correcto.
     */
    const r = solve(reqPesada(), { deadlineMs: 30 });
    expect(r.stats.provenOptimal).toBe(false);
    expect(r.stats.stoppedBy).toBe('tiempo');
    expect(r.builds.length).toBeGreaterThan(0);
  });

  it('el progreso avanza y conserva podios entre particiones', () => {
    /**
     * Para quien mira la pantalla hay UNA busqueda. Si cada particion mandara
     * sus cifras desde cero, el contador retrocederia al empezar cada trozo y,
     * al cancelar, solo sobreviviria el podio de la ultima: se perderia el
     * trabajo de las anteriores.
     */
    const avisos: { evaluated: number; builds: number }[] = []
    solve(reqPesada({ topN: 3 }), {
      // Sin esto, con un inventario que se poda bien, el motor puede terminar
      // antes del primer aviso y la prueba no miraria nada.
      progressEvery: 40,
      onProgress: (p) => avisos.push({ evaluated: p.evaluated, builds: p.builds.length }),
    })

    expect(avisos.length).toBeGreaterThan(4)
    // Nunca retrocede.
    for (let i = 1; i < avisos.length; i++) {
      expect(avisos[i].evaluated).toBeGreaterThanOrEqual(avisos[i - 1].evaluated)
    }
    // Y en cuanto hay con que llenar el podio, se llena.
    expect(Math.max(...avisos.map((a) => a.builds))).toBe(3)
  });

  it('provenOptimal es cierto solo si todas las particiones demostraron', () => {
    // Sin limite, con este tamano, todas terminan: el global esta demostrado.
    const r = solve(req({ topN: 2 }));
    expect(r.stats.provenOptimal).toBe(true);
    expect(r.stats.stoppedBy).toBeUndefined();
  });
});
