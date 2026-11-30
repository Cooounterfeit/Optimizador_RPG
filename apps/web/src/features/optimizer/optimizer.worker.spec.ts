import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El worker coordinador
 * =====================
 * Se prueba sin navegador: los workers reales solo existen en el hilo de un
 * `Worker`, asi que aqui se dobla `globalThis` con `onmessage`/`postMessage` y
 * se importa el modulo, que se registra solo.
 *
 * Lo que se cubre es la parte que decide QUE se manda a la interfaz: cuantos
 * hilos usar, un hilo contra varios, la evaluacion de la build puesta y que un
 * fallo llegue como mensaje y no como excepcion sin capturar.
 */

const enviados: unknown[] = [];
let manejar: ((event: { data: unknown }) => void) | null = null;

const montar = async () => {
  vi.resetModules();
  enviados.length = 0;
  Object.assign(globalThis, {
    onmessage: null,
    postMessage: (m: unknown) => enviados.push(m),
  });
  await import('./optimizer.worker');
  manejar = (globalThis as unknown as { onmessage: typeof manejar }).onmessage;
  if (!manejar) throw new Error('el worker no registro onmessage');
};

/** Peticion minima: plantilla de un stat, un perfil y un objetivo lineal. */
const peticion = () => ({
  template: {
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'weapon', name: 'Weapon' }],
    sets: [],
    derived: [],
    objectives: [{ id: 'dps', name: 'DPS', description: '', kind: 'linear', formula: 'atk' }],
    baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 10 } }],
    constrainableStats: [],
  },
  /**
   * Dos piezas en la ranura: repartir entre dos hilos exige al menos dos. Con
   * una sola pieza, `solveParallel` recorta los trozos a uno y no hay reparto
   * que probar —fue lo que delato que el test anterior era vacio—.
   */
  items: [
    { id: 'w1', slot: 'weapon', setId: null, name: 'Sword', stats: { atk: 5 } },
    { id: 'w2', slot: 'weapon', setId: null, name: 'Blade', stats: { atk: 7 } },
  ],
  profileId: 'hero',
  objectiveId: 'dps',
  constraints: [],
  topN: 1,
});

/**
 * Instala un `Worker` falso que responde como `chunk.worker`.
 *
 * Un worker real no existe en este entorno: cada instancia simulada contesta con
 * un setup, un aviso de progreso y su resultado final. Devuelve la clase para
 * poder mirar cuantos se crearon y si se cerraron.
 */
function instalarWorkersFalsos() {
  class WorkerFalso {
    static creados: WorkerFalso[] = [];
    static siguiente = 0;
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: ((e: { message: string }) => void) | null = null;
    terminado = false;

    constructor() {
      WorkerFalso.creados.push(this);
    }

    postMessage() {
      // Cada trozo encuentra algo distinto, para que el maximo acumulado se vea.
      WorkerFalso.siguiente += 10;
      const score = WorkerFalso.siguiente;
      setTimeout(() => {
        this.onmessage?.({ data: { type: 'chunkSetup', setup: { slots: [] } } });
        this.onmessage?.({ data: { type: 'chunkProgress', evaluated: 5, pruned: 1 } });
        this.onmessage?.({
          data: {
            type: 'chunkDone',
            result: {
              builds: [{ score, itemIds: [`w${score}`], finalStats: {}, activeSets: [] }],
              stats: {
                totalCombinations: 1,
                searchSpace: 1,
                boundFiltered: 0,
                evaluated: 5,
                pruned: 1,
                dominated: 0,
                candidatesPerSlot: [],
                elapsedMs: 1,
                feasible: true,
                provenOptimal: true,
                relevantStats: [],
                mergedDimensions: 0,
                requirementFiltered: 0,
                mode: 'exacto',
              },
            },
          },
        });
      }, 0);
    }

    terminate() {
      this.terminado = true;
    }
  }

  WorkerFalso.creados = [];
  WorkerFalso.siguiente = 0;
  vi.stubGlobal('Worker', WorkerFalso);
  return WorkerFalso;
}

describe('threadsFor', () => {
  it('sin pedir hilos usa todos los nucleos, con tope de 16', () => {
    // Se prueba por el modulo para no depender del registro del worker.
    return import('./optimizer.worker').then(({ threadsFor }) => {
      expect(threadsFor(4)).toBe(4);
      expect(threadsFor(64)).toBe(16);
      expect(threadsFor(0)).toBe(1);
    });
  });

  it('un numero pedido se recorta al rango disponible', () => {
    return import('./optimizer.worker').then(({ threadsFor }) => {
      expect(threadsFor(8, 3)).toBe(3);
      expect(threadsFor(8, 99)).toBe(8);
      expect(threadsFor(8, 0)).toBe(1);
      expect(threadsFor(8, 2.7)).toBe(2);
    });
  });
});

describe('mensajes del worker', () => {
  beforeEach(async () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
    await montar();
  });

  it('evalua la build puesta y devuelve el resultado, no un error', () => {
    manejar?.({
      data: { type: 'evaluate', request: peticion(), equipment: { weapon: 'w1' } },
    });

    expect(enviados).toHaveLength(1);
    const salida = enviados[0] as { type: string };
    expect(salida.type).toBe('evaluated');
  });

  it('un equipo que no se puede evaluar vuelve como mensaje, no como excepcion', () => {
    // Perfil inexistente: `evaluar` devuelve el motivo en texto.
    manejar?.({
      data: {
        type: 'evaluate',
        request: { ...peticion(), profileId: 'no-existe' },
        equipment: {},
      },
    });

    expect(enviados).toHaveLength(1);
    expect((enviados[0] as { type: string }).type).toBe('evaluateError');
  });

  it('con un solo hilo resuelve y manda `done`', () => {
    manejar?.({ data: { type: 'solve', request: peticion(), threads: 1 } });

    const tipos = enviados.map((e) => (e as { type: string }).type);
    expect(tipos).toContain('done');
    expect(tipos).not.toContain('error');
  });

  it('un mensaje que no reconoce no hace nada ni rompe', () => {
    manejar?.({ data: { type: 'otra-cosa' } });
    expect(enviados).toEqual([]);
  });

  it('`stop` termina sin mandar nada', () => {
    manejar?.({ data: { type: 'stop' } });
    expect(enviados).toEqual([]);
  });

  /**
   * Varios hilos: la rama que reparte por trozos.
   *
   * Se dobla `Worker` porque un worker real no existe en este entorno. Cada
   * instancia simulada responde como lo haria `chunk.worker`: un setup, un
   * progreso y el resultado final.
   */
  it('con varios hilos reparte y manda `done`', async () => {
    const WorkerFalso = instalarWorkersFalsos();

    manejar?.({ data: { type: 'solve', request: peticion(), threads: 2 } });

    await vi.waitFor(
      () => {
        expect(enviados.map((e) => (e as { type: string }).type)).toContain('done');
      },
      { timeout: 8000 },
    );

    /**
     * DOS workers de trozo, no "alguno": si el coordinador dejara de repartir y
     * usara un hilo, esta prueba seguiria en verde con `> 0`.
     */
    expect(WorkerFalso.creados.length).toBe(2);
    expect(WorkerFalso.creados.every((w) => w.terminado)).toBe(true);
  });

  it('el progreso multi-hilo lleva la mejor puntuacion real, no cero', async () => {
    /**
     * La interfaz pinta `bestScore` como "mejor hasta ahora". Estaba fijado a 0
     * en la ruta de varios hilos, asi que el panel mostraba cero toda la
     * busqueda. Con el `chunkDone` de cada trozo trayendo su puntuacion, el
     * progreso tiene que reflejar un maximo mayor que cero.
     */
    instalarWorkersFalsos();

    manejar?.({ data: { type: 'solve', request: peticion(), threads: 2 } });

    await vi.waitFor(
      () => {
        const progresos = enviados.filter((e) => (e as { type: string }).type === 'progress');
        expect(progresos.length).toBeGreaterThan(0);
        const maximo = Math.max(...progresos.map((p) => (p as { bestScore: number }).bestScore));
        expect(maximo).toBeGreaterThan(0);
      },
      { timeout: 8000 },
    );
  });

  it('un fallo de un worker de trozo llega como `error`', async () => {
    class WorkerRoto {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      onerror: ((e: { message: string }) => void) | null = null;
      postMessage() {
        setTimeout(() => {
          this.onmessage?.({ data: { type: 'chunkError', message: 'el trozo fallo' } });
        }, 0);
      }
      terminate() {
        /* nada */
      }
    }

    vi.stubGlobal('Worker', WorkerRoto);
    manejar?.({ data: { type: 'solve', request: peticion(), threads: 3 } });

    await vi.waitFor(
      () => {
        expect(enviados.map((e) => (e as { type: string }).type)).toContain('error');
      },
      { timeout: 8000 },
    );
  });
});
