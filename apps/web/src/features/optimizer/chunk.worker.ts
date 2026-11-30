import { solve, type SolveHooks } from '@zenith/core-engine';
import type { SolveRequest, SolveResponse } from '@zenith/shared-types';

/**
 * Worker de trozo
 * ==============
 * Ejecuta UNA parte del reparto. No decide nada: recibe una peticion que ya
 * trae su `slotRestriction` y su `umbralInicial`, busca, y devuelve el podio.
 *
 * Existe para que el coordinador (`optimizer.worker.ts`) pueda repartir el
 * trabajo entre varios hilos sin que el motor sepa nada de `postMessage`.
 */

export type ChunkIn = {
  type: 'chunk';
  request: SolveRequest;
  deadlineMs?: number;
  umbralInicial?: number;
  /** Si este trozo debe reportar la forma del problema (solo el primero). */
  reportSetup?: boolean;
};

export type ChunkOut =
  | { type: 'chunkSetup'; setup: Parameters<NonNullable<SolveHooks['onSetup']>>[0] }
  | { type: 'chunkProgress'; evaluated: number; pruned: number; builds: number }
  | { type: 'chunkDone'; result: SolveResponse }
  | { type: 'chunkError'; message: string };

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ChunkIn>) => void) | null;
  postMessage: (message: ChunkOut) => void;
};

scope.onmessage = (event: MessageEvent<ChunkIn>) => {
  const message = event.data;
  if (message.type !== 'chunk') return;

  try {
    const hooks: SolveHooks = {
      deadlineMs: message.deadlineMs,
      umbralInicial: message.umbralInicial,
      onSetup: message.reportSetup
        ? (setup) => scope.postMessage({ type: 'chunkSetup', setup })
        : undefined,
      // El progreso de un trozo se resume: el coordinador lo acumula. Mandar
      // las builds de cada trozo seria mucho trafico para poco valor.
      onProgress: (p) => {
        scope.postMessage({
          type: 'chunkProgress',
          evaluated: p.evaluated,
          pruned: p.pruned,
          builds: p.builds.length,
        });
      },
    };
    const result = solve(message.request, hooks);
    scope.postMessage({ type: 'chunkDone', result });
  } catch (cause) {
    const text = cause instanceof Error ? cause.message : String(cause);
    scope.postMessage({ type: 'chunkError', message: text });
  }
};
