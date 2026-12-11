import { useCallback, useEffect, useState } from 'react';

import { baseOf, type BaseProfile } from '@zenith/shared-types';

import { getProfileBaseRepository } from './repositories';

interface ProfileBaseState {
  profileId: string;
  base: Record<string, number>;
  ready: boolean;
}

export interface UseProfileBaseResult {
  base: Record<string, number>;
  save: (base: Record<string, number>) => Promise<void>;
  /** `true` cuando ya se mezclo la base guardada del jugador (o se sabe que no hay). */
  ready: boolean;
}

/**
 * Base efectiva de un perfil: la de la plantilla, salvo que el jugador haya
 * subido de nivel. El cambio se guarda en Dexie, no en la plantilla publicada.
 *
 * `ready` existe para que la pantalla no dispare una busqueda con la base de la
 * plantilla mientras la lectura de Dexie todavia esta en vuelo: lo que se ve
 * tiene que ser lo que se calcula.
 */
export function useProfileBase(
  gameId: string | undefined,
  profile: BaseProfile | undefined,
): UseProfileBaseResult {
  const [state, setState] = useState<ProfileBaseState | null>(null);

  useEffect(() => {
    if (!gameId || !profile) {
      setState(null);
      return;
    }

    let alive = true;
    /**
     * `profile.base` es opcional: la plantilla publicada no lo lleva y lo pone la
     * hidratacion. Se usa `baseOf` para que el estado tenga SIEMPRE un objeto; sin
     * esto el tipo dice `Record | undefined` y cada consumidor tiene que defenderse.
     */
    const basePublicada = baseOf(profile);
    setState({ profileId: profile.id, base: basePublicada, ready: false });

    getProfileBaseRepository()
      .get(gameId, profile.id)
      .then((saved) => {
        if (!alive) return;
        // Solo se aplica si el estado sigue sin resolver: un `save` puede llegar
        // antes que esta lectura y no debe quedar pisado por la base publicada.
        setState((prev) =>
          prev && prev.profileId === profile.id && !prev.ready
            ? {
                profileId: profile.id,
                base: saved ? { ...basePublicada, ...saved } : basePublicada,
                ready: true,
              }
            : prev,
        );
      })
      .catch(() => {
        if (!alive) return;
        setState((prev) =>
          prev && prev.profileId === profile.id && !prev.ready
            ? { profileId: profile.id, base: basePublicada, ready: true }
            : prev,
        );
      });

    return () => {
      alive = false;
    };
  }, [gameId, profile]);

  const save = useCallback(
    async (base: Record<string, number>) => {
      if (!gameId || !profile) return;
      setState({ profileId: profile.id, base, ready: true });
      await getProfileBaseRepository().save(gameId, profile.id, base);
    },
    [gameId, profile],
  );

  const base =
    state && state.profileId === profile?.id ? state.base : (profile?.base ?? {});
  const ready = state !== null && state.profileId === profile?.id ? state.ready : false;

  return { base, save, ready };
}
