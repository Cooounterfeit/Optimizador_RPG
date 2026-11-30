import { useEffect, useState } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { getProfileBaseRepository } from './repositories';

/**
 * Bases guardadas de todos los perfiles
 * =====================================
 * La pestana de personajes pintaba `template.baseProfiles`, que es la version
 * PUBLICADA: nivel 1, sin talentos, sin constelacion. Todo lo que el jugador
 * tiene en su cuenta —y que el GOOD trae— se quedaba fuera de la lista, y el
 * jugador veia sus personajes "sin nivel" aunque acabara de importarlos.
 *
 * Se lee de una vez con `list`: con 119 perfiles, uno por uno son 119 viajes a
 * IndexedDB para pintar una lista.
 *
 * `ready` existe porque mientras carga no se puede distinguir "este personaje no
 * tiene nada guardado" de "todavia no lo se", y pintar el primero como si fuera
 * el segundo ensena numeros equivocados.
 */
export function useAllProfileBases(
  gameId: string | undefined,
  template: GameTemplate | undefined,
): { bases: Record<string, Record<string, number>>; ready: boolean } {
  const [bases, setBases] = useState<Record<string, Record<string, number>>>({});
  const [ready, setReady] = useState(false);
  /** Identidad estable: el array de perfiles cambia en cada render. */
  const clave = (template?.baseProfiles ?? []).length;

  useEffect(() => {
    if (!gameId) {
      setBases({});
      setReady(true);
      return;
    }

    let alive = true;
    setReady(false);
    const repo = getProfileBaseRepository();
    /** Un repositorio inyectado por una prueba puede no tener `list`. */
    if (typeof repo.list !== 'function') {
      setBases({});
      setReady(true);
      return;
    }

    repo
      .list(gameId)
      .then((next) => {
        if (!alive) return;
        setBases(next);
        setReady(true);
      })
      .catch(() => {
        if (!alive) return;
        setBases({});
        setReady(true);
      });

    return () => {
      alive = false;
    };
  }, [gameId, clave]);

  return { bases, ready };
}
