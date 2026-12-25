import { useCallback, useEffect, useState } from 'react';

import type { Ally, Equipment, GameTemplate } from '@zenith/shared-types';

import { notifyEquipmentChanged } from './equipment-events';
import { getEquipmentRepository } from './repositories';

/**
 * Equipo puesto de todos los aliados
 * ==================================
 * El flujo "uno por uno" necesita leer la build de VARIOS personajes a la vez:
 * el que se optimiza ve lo que aportan los otros, y esos otros ya estan
 * resueltos de una pasada anterior.
 *
 * Por eso no sirve `useEquipment`, que carga un solo perfil: aqui se leen todos
 * los aliados de la plantilla en una sola tanda.
 *
 * Un perfil sin equipo guardado simplemente no aparece en el mapa; el evaluador
 * de equipo lo trata como "no aporta" y lo avisa.
 *
 * Tambien deja VESTIR a un aliado (`save`). Sin eso el panel de equipo solo
 * podia informar de que a un aliado le falta la build: para darsela habia que
 * salir a la hoja de personaje y volver, y el jugador se quedaba sin saber que
 * el numero que acaba de ver no incluye a nadie.
 */
export function useAllyEquipment(
  gameId: string | undefined,
  template: GameTemplate | undefined,
): {
  builds: Record<string, Equipment>;
  ready: boolean;
  save: (profileId: string, slots: Equipment) => Promise<void>;
} {
  const [builds, setBuilds] = useState<Record<string, Equipment>>({});
  const [ready, setReady] = useState(false);

  const allies = template?.allies ?? [];
  /** Identidad estable: el array de la plantilla cambia en cada render. */
  const clave = allies.map((a: Ally) => a.profileId).join('|');

  useEffect(() => {
    if (!gameId || !clave) {
      setBuilds({});
      setReady(true);
      return;
    }

    let alive = true;
    setReady(false);

    const repo = getEquipmentRepository();
    const perfiles = clave.split('|');

    Promise.all(
      perfiles.map((profileId) =>
        repo
          .get(gameId, profileId)
          .then((eq) => [profileId, eq] as const)
          .catch(() => [profileId, undefined] as const),
      ),
    )
      .then((pares) => {
        if (!alive) return;
        const out: Record<string, Equipment> = {};
        for (const [profileId, eq] of pares) {
          if (eq && Object.keys(eq).length > 0) out[profileId] = eq;
        }
        setBuilds(out);
        setReady(true);
      })
      .catch(() => {
        if (!alive) return;
        setBuilds({});
        setReady(true);
      });

    return () => {
      alive = false;
    };
  }, [gameId, clave]);

  /**
   * Se actualiza el estado ANTES de escribir, para que el buff se recalcule en
   * cuanto el jugador elige el arma y no cuando termine Dexie. Si la escritura
   * falla, la excepcion sube: es preferible que la UI avise a que el numero
   * mostrado y el guardado se separen en silencio.
   */
  const save = useCallback(
    async (profileId: string, slots: Equipment) => {
      if (!gameId) return;
      setBuilds((previo) => {
        const siguiente = { ...previo };
        if (Object.keys(slots).length === 0) delete siguiente[profileId];
        else siguiente[profileId] = { ...slots };
        return siguiente;
      });
      await getEquipmentRepository().save(gameId, profileId, slots);
      notifyEquipmentChanged();
    },
    [gameId],
  );

  return { builds, ready, save };
}
