import { useCallback, useEffect, useState } from 'react';

import type { NewSavedBuild, SavedBuild } from '@zenith/data-access';

import { getBuildRepository } from './repositories';

/**
 * Builds guardadas de un personaje.
 *
 * Cada operacion escribe y refresca la lista desde el repositorio en vez de
 * parchear el estado local: una build tiene id, fechas y nombre, y adivinar
 * como queda tras duplicarla o editarla es la clase de cosa que se desincroniza.
 */
export function useSavedBuilds(
  gameId: string | undefined,
  profileId: string | undefined,
): {
  builds: SavedBuild[];
  ready: boolean;
  error: string | null;
  save: (build: Omit<NewSavedBuild, 'gameId' | 'profileId'>) => Promise<SavedBuild | null>;
  rename: (id: string, name: string, description?: string) => Promise<void>;
  duplicate: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Vuelve a leer del repositorio. */
  reload: () => void;
} {
  const [builds, setBuilds] = useState<SavedBuild[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!gameId || !profileId) {
      setBuilds([]);
      setReady(true);
      return;
    }

    let alive = true;
    setReady(false);
    // `try` ademas del `.catch()`: un adaptador que lance en sincrono no lo
    // veria el `.catch()` y tumbaria la pantalla desde dentro del efecto. Mismo
    // caso que `useAllEquipment` y `useTeams`.
    try {
      getBuildRepository()
        .list(gameId, profileId)
        .then((next) => {
          if (!alive) return;
          setBuilds(next);
          setReady(true);
        })
        .catch((cause) => {
          if (!alive) return;
          setError(cause instanceof Error ? cause.message : 'Could not load the saved builds.');
          setBuilds([]);
          setReady(true);
        });
    } catch (cause) {
      if (alive) {
        setError(cause instanceof Error ? cause.message : 'Could not load the saved builds.');
        setBuilds([]);
        setReady(true);
      }
    }

    return () => {
      alive = false;
    };
  }, [gameId, profileId, tick]);

  const guardar = useCallback(
    async (build: Omit<NewSavedBuild, 'gameId' | 'profileId'>) => {
      if (!gameId || !profileId) return null;
      setError(null);
      try {
        const creada = await getBuildRepository().create({ ...build, gameId, profileId });
        reload();
        return creada;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save the build.');
        return null;
      }
    },
    [gameId, profileId, reload],
  );

  const renombrar = useCallback(
    async (id: string, name: string, description?: string) => {
      setError(null);
      try {
        await getBuildRepository().update(id, {
          name,
          ...(description === undefined ? {} : { description }),
        });
        reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not rename the build.');
      }
    },
    [reload],
  );

  const duplicar = useCallback(
    async (id: string) => {
      setError(null);
      try {
        await getBuildRepository().duplicate(id);
        reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not duplicate the build.');
      }
    },
    [reload],
  );

  const borrar = useCallback(
    async (id: string) => {
      setError(null);
      try {
        await getBuildRepository().remove(id);
        reload();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not delete the build.');
      }
    },
    [reload],
  );

  return {
    builds,
    ready,
    error,
    save: guardar,
    rename: renombrar,
    duplicate: duplicar,
    remove: borrar,
    reload,
  };
}
