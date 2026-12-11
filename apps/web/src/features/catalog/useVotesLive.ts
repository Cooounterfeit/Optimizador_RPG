import { useEffect, useRef } from 'react';
import type { RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';

/**
 * Cuanto se espera antes de volver a leer despues de una rafaga de votos.
 *
 * Un solo usuario votando quita y pone la estrella rapido; sin esta espera
 * cada clic seria una peticion. Con la espera, tres clics seguidos son un
 * refetch, y el resultado que se ve es el mismo.
 */
export const VOTE_REFRESH_MS = 400;

/** Lo minimo del evento que necesita el cliente: de quien y sobre que. */
export interface VoteChange {
  event: 'INSERT' | 'UPDATE' | 'DELETE';
  userId?: string;
  optimizerId?: string;
}

export interface VotesLiveOptions {
  /**
   * Cliente de Supabase, inyectado para poder probar el hook sin red.
   * `null` (instalacion sin cuentas, modo mock) deja el hook inerte.
   */
  client: SupabaseClient | null;
  /**
   * Filtro de Realtime. `postgres_changes` solo admite `eq` sobre una columna,
   * asi que el detalle filtra por `optimizer_id`; el hub escucha todo y
   * refetchea la lista (son 60 filas como maximo).
   */
  filter?: string;
  /**
   * Se llama cuando hay que releer los contadores. El cambio viaja para que la
   * pantalla pueda apagar la estrella si el voto retirado era el propio: el
   * contador se relee, pero "ya vote" no vive en el servidor de la vista.
   * En una reconexion o al volver el foco llega `undefined`.
   */
  onChange(change?: VoteChange): void;
}

function toChange(
  payload?: RealtimePostgresChangesPayload<Record<string, unknown>>,
): VoteChange {
  if (!payload) return { event: 'UPDATE' };
  const next = (payload.new ?? {}) as unknown as Record<string, unknown>;
  const previous = (payload.old ?? {}) as unknown as Record<string, unknown>;
  // En un DELETE la fila vive en `old`; el resto de eventos la traen en `new`.
  const row = next.optimizer_id ? next : previous;
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

  return {
    event: payload.eventType,
    userId: text(row.user_id),
    optimizerId: text(row.optimizer_id),
  };
}

/**
 * Mantiene los contadores al dia sin recargar la pagina.
 *
 * El evento invalida, no transporta el dato: sirve para saber que algo cambio,
 * y el numero se vuelve a pedir a la vista que mantienen los triggers. Derivar
 * el contador de los eventos se desincroniza en cuanto un voto propio tambien
 * llega por el canal.
 *
 * La reconexion del socket no dispara eventos de lo que se perdio mientras
 * estuvo caido, asi que al volver a `SUBSCRIBED` (solo si ya hubo conexion) y
 * al recuperar el foco de la pestaña se hace un refetch de puesta al dia.
 */
export function useVotesLive({ client, filter, onChange }: VotesLiveOptions): void {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!client) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: VoteChange | undefined;
    let connected = false;

    const schedule = (change: VoteChange) => {
      pending = change;
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        const last = pending;
        pending = undefined;
        onChangeRef.current(last);
      }, VOTE_REFRESH_MS);
    };

    const refreshNow = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      pending = undefined;
      onChangeRef.current();
    };

    const channel = client
      .channel(`votes:${filter ?? 'all'}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'votes',
          ...(filter ? { filter } : {}),
        },
        (payload) => schedule(toChange(payload)),
      )
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        // La primera suscripcion la cubre la carga inicial de cada pantalla.
        if (connected) refreshNow();
        connected = true;
      });

    const onFocus = () => refreshNow();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshNow();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      void client.removeChannel(channel);
    };
  }, [client, filter]);
}
