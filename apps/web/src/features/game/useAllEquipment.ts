import { useEffect, useState, useSyncExternalStore } from 'react';

import type { Equipment, GameTemplate } from '@zenith/shared-types';

import { equipmentRevision, subscribeEquipment } from './equipment-events';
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
 * Devuelve tambien `ready`, y NO solo el mapa.
 *
 * Antes devolvia el mapa a secas y el comentario decia que "mientras carga la
 * respuesta honesta es nadie". No es honesto: es un resultado INCORRECTO. Si el
 * jugador pulsaba Run antes de que resolviera el `list`, el filtro veia el mapa
 * vacio y el motor proponia builds con piezas que otro personaje lleva puestas
 * —justo lo que esta libreria existe para evitar—. La corrida se bloquea hasta
 * que `ready` es cierto; una busqueda que hay que repetir es peor que una que
 * tarda 40 ms mas en arrancar.
 */
export interface AllEquipment {
  /** Quien lleva que pieza. Vacio mientras no este listo. */
  builds: Record<string, Equipment>;
  /** Si la lectura termino (con exito o no). Solo entonces se puede buscar. */
  ready: boolean;
}

export function useAllEquipment(
  gameId: string | undefined,
  template: GameTemplate | undefined,
): AllEquipment {
  const [estado, setEstado] = useState<AllEquipment>({ builds: {}, ready: false });
  /** Identidad estable: el array de perfiles cambia en cada render. */
  const clave = (template?.baseProfiles ?? []).length;
  /**
   * Equipar en otra pantalla tiene que verse aqui sin recargar el navegador.
   * La revision solo fuerza una relectura; la verdad sigue estando en Dexie.
   */
  const revision = useSyncExternalStore(subscribeEquipment, equipmentRevision);

  useEffect(() => {
    if (!gameId) {
      setEstado({ builds: {}, ready: true });
      return;
    }

    let alive = true;
    setEstado((previo) => ({ ...previo, ready: false }));
    const repo = getEquipmentRepository();
    /**
     * `list` puede no existir en un repositorio inyectado por una prueba o por
     * un consumidor viejo. Sin esta guarda, el fallo sube durante el efecto y
     * tumba la pantalla ENTERA —que es lo que paso: "Run search" desaparecio
     * porque el componente dejo de montar.
     */
    if (typeof repo.list !== 'function') {
      setEstado({ builds: {}, ready: true });
      return;
    }

    /**
     * La llamada va dentro de un `try` ADEMAS del `.catch()`.
     *
     * `repo.list()` puede lanzar de forma SINCRONA (un doble de prueba, un
     * adaptador mal escrito). El `.catch()` no lo veria, la excepcion subiria
     * durante el efecto, y `ready` se quedaria en `false` para siempre: "Run
     * search" no volveria a habilitarse nunca. Es el caso que el comentario de
     * abajo dice evitar, y antes solo cubria los rechazos.
     */
    try {
      repo
        .list(gameId)
        .then((next) => {
          if (alive) setEstado({ builds: next, ready: true });
        })
        .catch(() => {
          if (alive) setEstado({ builds: {}, ready: true });
        });
    } catch {
      // Se sigue con lo que se sabe, que es nada. Sin log: es un caso de borde
      // de un adaptador, no una condicion que el jugador pueda accionar.
      setEstado({ builds: {}, ready: true });
    }

    return () => {
      alive = false;
    };
  }, [gameId, clave, revision]);

  return estado;
}
