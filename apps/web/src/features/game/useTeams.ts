import { useCallback, useEffect, useState } from 'react';

import { nextTeamName, type NewTeam, type Team } from '@zenith/data-access';

import { getTeamRepository } from './repositories';

/**
 * Equipos guardados de un personaje
 * =================================
 * Mismo patron que `useSavedBuilds`: cada operacion escribe y vuelve a leer del
 * repositorio en vez de parchear el estado local. Un equipo tiene id, fechas y
 * nombre, y adivinar como queda tras renombrarlo es la clase de cosa que se
 * desincroniza.
 *
 * Un equipo guarda QUIEN va, no que lleva puesto: la build de un aliado vive en
 * `equipment` y es del personaje. Por eso cargar un equipo solo cambia la
 * seleccion de aliados, no viste a nadie.
 */
export function useTeams(
  gameId: string | undefined,
  profileId: string | undefined,
): {
  teams: Team[];
  ready: boolean;
  error: string | null;
  save: (team: Pick<NewTeam, 'name' | 'allyIds'>) => Promise<Team | null>;
  rename: (id: string, name: string) => Promise<void>;
  setAllies: (id: string, allyIds: string[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** El nombre libre siguiente, para proponerlo al crear. */
  suggestedName: string;
  reload: () => void;
} {
  const [teams, setTeams] = useState<Team[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!gameId || !profileId) {
      setTeams([]);
      setReady(true);
      return;
    }

    let alive = true;
    setReady(false);
    /**
     * La llamada va dentro de un `try` ADEMAS del `.catch()`.
     *
     * `getTeamRepository()` o `.list()` pueden lanzar de forma SINCRONA (un
     * adaptador mal escrito, un doble de prueba). El `.catch()` no lo veria, la
     * excepcion subiria durante el efecto y React desmontaria la pantalla. Es el
     * mismo fallo que ya se corrigio en `useAllEquipment`; quedaba aqui.
     */
    try {
      getTeamRepository()
        .list(gameId, profileId)
        .then((next) => {
          if (!alive) return;
          setTeams(next);
          setReady(true);
        })
        .catch((cause) => {
          if (!alive) return;
          setError(cause instanceof Error ? cause.message : 'Could not load the saved teams.');
          setTeams([]);
          setReady(true);
        });
    } catch (cause) {
      if (alive) {
        setError(cause instanceof Error ? cause.message : 'Could not load the saved teams.');
        setTeams([]);
        setReady(true);
      }
    }

    return () => {
      alive = false;
    };
  }, [gameId, profileId, tick]);

  const mensaje = (cause: unknown, porDefecto: string) =>
    cause instanceof Error && cause.message ? cause.message : porDefecto;

  const guardar = useCallback(
    async (team: Pick<NewTeam, 'name' | 'allyIds'>) => {
      if (!gameId || !profileId) return null;
      setError(null);
      try {
        const creado = await getTeamRepository().create({ ...team, gameId, profileId });
        reload();
        return creado;
      } catch (cause) {
        setError(mensaje(cause, 'Could not save the team.'));
        return null;
      }
    },
    [gameId, profileId, reload],
  );

  const renombrar = useCallback(
    async (id: string, name: string) => {
      setError(null);
      try {
        await getTeamRepository().update(id, { name });
        reload();
      } catch (cause) {
        setError(mensaje(cause, 'Could not rename the team.'));
      }
    },
    [reload],
  );

  const cambiarAliados = useCallback(
    async (id: string, allyIds: string[]) => {
      setError(null);
      try {
        await getTeamRepository().update(id, { allyIds });
        reload();
      } catch (cause) {
        setError(mensaje(cause, 'Could not update the team.'));
      }
    },
    [reload],
  );

  const borrar = useCallback(
    async (id: string) => {
      setError(null);
      try {
        await getTeamRepository().remove(id);
        reload();
      } catch (cause) {
        setError(mensaje(cause, 'Could not delete the team.'));
      }
    },
    [reload],
  );

  return {
    teams,
    ready,
    error,
    save: guardar,
    rename: renombrar,
    setAllies: cambiarAliados,
    remove: borrar,
    suggestedName: nextTeamName(teams),
    reload,
  };
}
