import type { SupabaseClient } from '@supabase/supabase-js';

import { isSupabaseConfigured, supabase } from '../../lib/supabase';

/**
 * Votos del catalogo (HUB-02). Un voto vale siempre +1: la tabla admite -1,
 * pero el producto solo tiene estrella, no "no me gusta".
 *
 * Las reglas viven en Postgres, no aqui: `votes_insert` rechaza el voto al
 * optimizador propio o no publicado, y un trigger recalcula `score` y
 * `votes_count`. El cliente solo evita pedir lo que sabe que se rechazara.
 */
export interface VoteRepository {
  /** Ids de los optimizadores que este usuario ya voto. */
  mine(userId: string): Promise<string[]>;
  vote(optimizerId: string): Promise<void>;
  unvote(optimizerId: string, userId: string): Promise<void>;
}

export function createSupabaseVoteRepository(client: SupabaseClient): VoteRepository {
  return {
    async mine(userId) {
      const { data, error } = await client
        .from('votes')
        .select('optimizer_id')
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return (data as { optimizer_id: string }[]).map((row) => row.optimizer_id);
    },
    async vote(optimizerId) {
      const { error } = await client.from('votes').insert({ optimizer_id: optimizerId, value: 1 });
      // Un voto repetido ya es el estado deseado. Pasa cuando un clic rapido
      // llega antes de que la fila anterior se confirme; no es un fallo.
      if (error && error.code !== '23505') throw new Error(error.message);
    },
    async unvote(optimizerId, userId) {
      const { error } = await client
        .from('votes')
        .delete()
        .eq('optimizer_id', optimizerId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
    },
  };
}

/** Sin Supabase no hay sesion, asi que el boton ni aparece; esto solo evita un null. */
const noVotes: VoteRepository = {
  mine: async () => [],
  vote: async () => undefined,
  unvote: async () => undefined,
};

let current: VoteRepository =
  isSupabaseConfigured && supabase ? createSupabaseVoteRepository(supabase) : noVotes;

export function getVoteRepository(): VoteRepository {
  return current;
}

export function setVoteRepository(next: VoteRepository): void {
  current = next;
}
