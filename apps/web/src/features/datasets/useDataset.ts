import type { StoredDataset } from '@zenith/data-access';
import { loadDataset } from '@zenith/datasets';
import type { DatasetRef } from '@zenith/shared-types';
import { useCallback, useEffect, useState } from 'react';

import { getDatasetRepository } from '../game/repositories';

export type DatasetState<T = unknown> =
  | { status: 'idle'; content: null; error: null }
  | { status: 'loading'; content: null; error: null }
  | { status: 'ready'; content: T; error: null }
  | { status: 'error'; content: null; error: string };

const messageOf = (cause: unknown): string =>
  cause instanceof Error && cause.message ? cause.message : 'Could not load the dataset.';

/** Un dataset local sirve si coincide la version y, cuando lo hay, el hash. */
const isFresh = (
  stored: StoredDataset | undefined,
  version: string,
  sha256?: string,
): stored is StoredDataset => {
  if (!stored) return false;
  if (stored.version !== version) return false;
  if (sha256 && stored.sha256 !== sha256) return false;
  return true;
};

/**
 * Devuelve el contenido de un dataset, de la base local si ya esta y de la red
 * si no.
 *
 * El orden importa: primero IndexedDB. Una segunda visita —o la misma sin
 * conexion— no debe gastar una descarga. Solo cuando la version guardada no es
 * la que pide el puntero se va a la red, y entonces se guarda lo que llego.
 *
 * `id` o `ref` nulos significan "este juego no declara ese dataset", que es un
 * estado `idle` y no un error.
 *
 * El efecto depende de los CAMPOS del ref, no del objeto: un llamante que arme
 * el ref en el render (lo normal) crea un objeto nuevo cada vez, y depende del
 * objeto volveria a lanzar la carga en cada render, en bucle.
 */
export function useDataset(gameId: string, id: string | null, ref: DatasetRef | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DatasetState>({
    status: id && ref ? 'loading' : 'idle',
    content: null,
    error: null,
  });

  const kind = ref?.kind;
  const url = ref?.url;
  const version = ref?.version;
  const sha256 = ref?.sha256;

  useEffect(() => {
    if (!id || !kind || !url || !version) {
      setState({ status: 'idle', content: null, error: null });
      return;
    }

    const target: DatasetRef = { kind, url, version, ...(sha256 ? { sha256 } : {}) };
    let alive = true;
    setState({ status: 'loading', content: null, error: null });

    (async () => {
      const repository = getDatasetRepository();
      const stored = await repository.get(gameId, id).catch(() => undefined);
      if (isFresh(stored, version, sha256)) return stored.content;

      const loaded = await loadDataset(id, target, { fetcher: fetch, gameId });
      await repository
        .save({
          gameId,
          datasetId: id,
          kind,
          version,
          ...(sha256 ? { sha256 } : {}),
          content: loaded.content,
          fetchedAt: Date.now(),
        })
        .catch(() => undefined);

      return loaded.content;
    })()
      .then((content) => {
        if (alive) setState({ status: 'ready', content, error: null });
      })
      .catch((cause) => {
        if (alive) setState({ status: 'error', content: null, error: messageOf(cause) });
      });

    return () => {
      alive = false;
    };
  }, [gameId, id, kind, url, version, sha256, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...state, retry };
}
