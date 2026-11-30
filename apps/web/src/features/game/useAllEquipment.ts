import { useEffect, useState } from 'react';

import type { Equipment, GameTemplate } from '@zenith/shared-types';

import { getEquipmentRepository } from './repositories';

/**
 * Todas las builds de un juego
 * ============================
 * El optimizador necesita saber que piezas lleva puesto ALGUIEN MAS antes de
 * buscar. Hasta ahora solo leia las de los aliados, y por eso mandaba al motor
 * tambien lo que llevaban los demas personajes: proponia builds que no se
 * pueden montar sin desnudar a alguien.
 *
 * Se lee de una vez con `list` en lugar de perfil por perfil: con 119 perfiles,
 * 119 viajes a IndexedDB para encontrar cuatro con algo puesto no se sostiene.
 *
 * Devuelve el mapa directo (no un envoltorio con `ready`) porque el único uso
 * es preguntar "quién lleva esta pieza", y mientras carga la respuesta honesta
 * es "nadie": no se puede excluir algo que todavía se está leyendo.
 */
export function useAllEquipment(
  gameId: string | undefined,
  template: GameTemplate | undefined,
): Record<string, Equipment> {
  const [builds, setBuilds] = useState<Record<string, Equipment>>({});
  /** Identidad estable: el array de perfiles cambia en cada render. */
  const clave = (template?.baseProfiles ?? []).length;

  useEffect(() => {
    if (!gameId) {
      setBuilds({});
      return;
    }

    let alive = true;
    const repo = getEquipmentRepository();
    /**
     * `list` puede no existir en un repositorio inyectado por una prueba o por
     * un consumidor viejo. Sin esta guarda, el fallo sube durante el efecto y
     * tumba la pantalla ENTERA —que es lo que paso: "Run search" desaparecio
     * porque el componente dejo de montar.
     */
    if (typeof repo.list !== 'function') {
      setBuilds({});
      return;
    }

    repo
      .list(gameId)
      .then((next) => {
        if (alive) setBuilds(next);
      })
      .catch(() => {
        if (alive) setBuilds({});
      });

    return () => {
      alive = false;
    };
  }, [gameId, clave]);

  return builds;
}
