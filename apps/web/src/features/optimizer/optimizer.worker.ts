import { evaluar, solve, solveParallel, type Evaluacion, type SolveHooks } from '@zenith/core-engine';
import type { BuildResult, Equipment, SolveRequest, SolveResponse } from '@zenith/shared-types';

import type { ChunkIn, ChunkOut } from './chunk.worker';

/**
 * Worker coordinador
 * ==================
 * Recibe la peticion de la interfaz y decide cuantos hilos usar. Con un solo
 * hilo resuelve aqui mismo; con varios crea workers de trozo (`chunk.worker`)
 * y reparte por ranura.
 *
 * El motor no sabe nada de esto: `solveParallel` recibe un `runChunk` que manda
 * el trozo a un worker y espera su respuesta.
 */

/** Cifras que el motor conoce antes de empezar la busqueda. */
export type Setup = Parameters<NonNullable<SolveHooks['onSetup']>>[0];

export type WorkerIn =
  | {
      type: 'solve';
      request: SolveRequest;
      deadlineMs?: number;
      /** Cuantos trozos. 1 = sin reparto. */
      threads?: number;
    }
  /** Cancela la busqueda en curso y termina los hilos hijos. */
  | { type: 'stop' }
  /** Evalua el equipo puesto sin buscar: la "build actual" del jugador. */
  | { type: 'evaluate'; request: SolveRequest; equipment: Equipment };

export type WorkerOut =
  | { type: 'setup'; setup: Setup }
  | {
      type: 'progress';
      evaluated: number;
      pruned: number;
      elapsedMs: number;
      bestScore: number;
      builds: BuildResult[];
    }
  | { type: 'done'; result: SolveResponse }
  | { type: 'evaluated'; evaluation: Evaluacion }
  | { type: 'evaluateError'; message: string }
  | { type: 'error'; message: string };

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerIn>) => void) | null;
  postMessage: (message: WorkerOut) => void;
};

/**
 * Workers de trozo vivos, para poder cerrarlos al cancelar.
 *
 * Sin esto, matar el coordinador deja los hijos corriendo: siguen quemando
 * CPU y nadie lee su resultado.
 */
const hijos = new Set<Worker>();

/**
 * Rango de hilos que la app permite.
 *
 * Por defecto se usan TODOS los del equipo, como el optimizador de referencia:
 * el cuello de botella es el usuario esperando, y una busqueda corta con el
 * navegador ocupado es mejor negocio que una larga con el navegador fluido.
 */
export function threadsFor(nucleos: number, pedidos?: number): number {
  const max = Math.max(1, Math.min(nucleos, 16));
  if (pedidos === undefined) return max;
  return Math.max(1, Math.min(Math.floor(pedidos), max));
}

/** Ejecuta un trozo en un worker aparte y devuelve su resultado. */
function ejecutarEnWorker(
  request: SolveRequest,
  deadlineMs: number | undefined,
  umbralInicial: number | undefined,
  reportSetup: boolean,
  onProgress: (evaluated: number, pruned: number) => void,
  onSetup: (setup: Setup) => void,
): Promise<SolveResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
    hijos.add(worker);

    const terminar = () => {
      hijos.delete(worker);
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<ChunkOut>) => {
      const m = event.data;
      if (m.type === 'chunkSetup') {
        onSetup(m.setup);
        return;
      }
      if (m.type === 'chunkProgress') {
        onProgress(m.evaluated, m.pruned);
        return;
      }
      if (m.type === 'chunkDone') {
        terminar();
        resolve(m.result);
        return;
      }
      terminar();
      reject(new Error(m.message));
    };
    worker.onerror = (event) => {
      terminar();
      reject(new Error(event.message || 'Chunk worker failed.'));
    };

    const payload: ChunkIn = { type: 'chunk', request, deadlineMs, umbralInicial, reportSetup };
    worker.postMessage(payload);
  });
}

scope.onmessage = (event: MessageEvent<WorkerIn>) => {
  const message = event.data;

  if (message.type === 'stop') {
    /**
     * Matar el coordinador NO mata a sus workers hijos: cada uno es un hilo
     * propio y seguiria quemando CPU sin que nadie lea su resultado. Hay que
     * cerrarlos explicitamente.
     */
    for (const w of hijos) w.terminate();
    hijos.clear();
    return;
  }

  if (message.type === 'evaluate') {
    try {
      // La peticion ya trae la base efectiva del perfil: el motor no relee la plantilla.
      /**
       * `talentValues` y `context` HACEN FALTA aqui.
       *
       * Un objetivo que resuelve su multiplicador con `from` los necesita; sin
       * ellos cae a su `default` (0) y el golpe sale 0 sin ningun error. Ya
       * viajan en la peticion, solo habia que pasarlos.
       */
      const evaluation = evaluar(
        message.request.template,
        message.request.items,
        message.equipment,
        message.request.profileId,
        message.request.skills ?? {},
        {
          ...(message.request.talentValues ? { talentValues: message.request.talentValues } : {}),
          ...(message.request.context ? { context: message.request.context } : {}),
          ...(message.request.effects ? { effects: message.request.effects } : {}),
          // Solo el objetivo de la corrida: "Mi build" no necesita los ~100 objetivos de la plantilla.
          objectiveIds: [message.request.objectiveId],
        },
      );
      if (typeof evaluation === 'string') {
        scope.postMessage({ type: 'evaluateError', message: evaluation } satisfies WorkerOut);
      } else {
        scope.postMessage({ type: 'evaluated', evaluation } satisfies WorkerOut);
      }
    } catch (cause) {
      const messageText = cause instanceof Error ? cause.message : String(cause);
      scope.postMessage({ type: 'evaluateError', message: messageText } satisfies WorkerOut);
    }
    return;
  }

  if (message.type !== 'solve') return;

  const nucleos = navigator.hardwareConcurrency || 4;
  const threads = threadsFor(nucleos, message.threads);

  // Un solo hilo: lo mismo de siempre, sin coordinacion.
  if (threads === 1) {
    try {
      const result = solve(message.request, {
        deadlineMs: message.deadlineMs,
        onSetup: (setup) => {
          scope.postMessage({ type: 'setup', setup } satisfies WorkerOut);
        },
        onProgress: (progress) => {
          scope.postMessage({ type: 'progress', ...progress } satisfies WorkerOut);
        },
      });
      scope.postMessage({ type: 'done', result } satisfies WorkerOut);
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause);
      scope.postMessage({ type: 'error', message: text } satisfies WorkerOut);
    }
    return;
  }

  /**
   * Reparto: se crea un worker por trozo y `solveParallel` los orquesta.
   *
   * El progreso se ACUMULA por trozo y se reescribe, no se reinicia: para el
   * usuario hay UNA busqueda. Se guarda lo ultimo de cada trozo y se manda la
   * suma, igual que hace el propio motor con las particiones de conjunto.
   */
  const t0 = Date.now()
  const porTrozo = new Map<number, { evaluated: number; pruned: number }>()
  let enviado = 0
  /**
   * La mejor puntuacion vista hasta ahora, de cualquier trozo.
   *
   * El progreso no puede decir `bestScore: 0` fijo: la interfaz lo pinta como
   * "mejor hasta ahora" y en multi-hilo se quedaba en cero toda la busqueda.
   * Se toma de `onChunk`, que llega con las builds REALES de cada trozo.
   */
  let mejorScore = 0

  const anunciar = (forzar = false) => {
    /**
     * Se limita la frecuencia: un aviso por trozo y otro por progreso seria
     * demasiado trafico para lo que la interfaz puede pintar.
     *
     * `forzar` existe para el aviso de "mejor puntuacion nueva": es el unico dato
     * que el jugador mira, y perderlo por caer dentro de la ventana de 120 ms
     * seria justo el caso malo. No se hace poniendo `enviado = 0` (eso apaga el
     * limite para el siguiente aviso tambien): el limite se salta solo para
     * ESTE mensaje.
     */
    const ahora = Date.now()
    if (!forzar && ahora - enviado < 120) return
    enviado = ahora
    let ev = 0
    let pr = 0
    for (const v of porTrozo.values()) { ev += v.evaluated; pr += v.pruned }
    scope.postMessage({
      type: 'progress',
      evaluated: ev,
      pruned: pr,
      elapsedMs: ahora - t0,
      bestScore: mejorScore,
      builds: [],
    } satisfies WorkerOut)
  }

  void solveParallel(message.request, {
    threads,
    shareThreshold: true,
    onChunk: ({ builds }) => {
      const mejor = builds[0]?.score;
      if (mejor !== undefined && Number.isFinite(mejor) && mejor > mejorScore) {
        mejorScore = mejor;
        // Se anuncia aqui y no solo en el progreso: un trozo puede terminar sin
        // haber mandado un aviso despues de encontrar su mejor build, y entonces
        // la interfaz no se enteraria del nuevo maximo. Se fuerza: es el dato
        // que el jugador mira.
        anunciar(true)
      }
    },
    runChunk: (req, i) =>
      ejecutarEnWorker(
        req,
        message.deadlineMs,
        req.umbralInicial,
        // Solo el primer trozo reporta la forma del problema: es la misma para
        // todos, y la interfaz necesita UNA para mostrar cifras al cancelar.
        i === 0,
        (evaluated, pruned) => {
          porTrozo.set(i, { evaluated, pruned })
          anunciar()
        },
        (setup) => {
          scope.postMessage({ type: 'setup', setup } satisfies WorkerOut)
        },
      ),
  })
    .then((result) => {
      scope.postMessage({ type: 'done', result } satisfies WorkerOut);
    })
    .catch((cause: unknown) => {
      const text = cause instanceof Error ? cause.message : String(cause);
      scope.postMessage({ type: 'error', message: text } satisfies WorkerOut);
    });
};
