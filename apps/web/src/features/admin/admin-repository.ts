import type { SupabaseClient } from '@supabase/supabase-js';

import { isSupabaseConfigured, supabase } from '../../lib/supabase';

/**
 * Lo que lee y toca el panel de administracion.
 *
 * Todo pasa por la RLS con la sesion del admin: `is_admin()` le deja ver los
 * reportes de todos y los optimizadores no publicados. Si alguien sin el rol
 * llegara a llamar esto, Postgres le devolveria solo lo suyo, no un error.
 *
 * Despublicar y borrar no estan aqui: ya los hace `optimizer-repository`, y la
 * politica `optimizers_update/delete` deja al admin hacerlo sobre cualquier fila.
 */
export type ReportStatus = 'open' | 'reviewed' | 'dismissed';

export interface AdminStats {
  users: number;
  optimizers: number;
  published: number;
  votes: number;
}

export interface AdminReport {
  id: string;
  reason: string;
  detail: string;
  createdAt: string;
  reporter: string;
  /** Null si el optimizador ya se borro: el reporte sobrevive como evidencia. */
  optimizer: { id: string; name: string; published: boolean } | null;
}

export interface AdminOptimizer {
  id: string;
  name: string;
  gameName: string;
  author: string;
  published: boolean;
  score: number;
  createdAt: string;
}

/** Fechas de alta crudas de los ultimos dias; el panel las agrupa (`insights.ts`). */
export interface AdminActivity {
  optimizers: string[];
  users: string[];
  votes: string[];
}

export interface AdminRepository {
  stats(): Promise<AdminStats>;
  activity(days: number): Promise<AdminActivity>;
  /** El juego de cada optimizador, uno por fila, para contarlos por juego. */
  optimizerGames(): Promise<string[]>;
  topOptimizers(limit: number): Promise<AdminOptimizer[]>;
  openReports(): Promise<AdminReport[]>;
  setReportStatus(id: string, status: ReportStatus): Promise<void>;
  recentOptimizers(limit?: number): Promise<AdminOptimizer[]>;
}

export function createSupabaseAdminRepository(
  client: SupabaseClient,
): AdminRepository {
  const count = async (table: string, published?: boolean) => {
    let query = client.from(table).select('*', { count: 'exact', head: true });
    if (published !== undefined) query = query.eq('published', published);
    const { count: total, error } = await query;
    if (error) throw new Error(error.message);
    return total ?? 0;
  };

  return {
    async stats() {
      const [users, optimizers, published, votes] = await Promise.all([
        count('profiles'),
        count('optimizers'),
        count('optimizers', true),
        count('votes'),
      ]);
      return { users, optimizers, published, votes };
    },

    async activity(days) {
      // shortcut: trae una fecha por fila y agrupa en el navegador; con miles de
      // filas por mes conviene una vista o RPC que agrupe en Postgres.
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const dates = async (table: string) => {
        const { data, error } = await client
          .from(table)
          .select('created_at')
          .gte('created_at', since);
        if (error) throw new Error(error.message);
        return (data as { created_at: string }[]).map((row) => row.created_at);
      };
      const [optimizers, users, votes] = await Promise.all([
        dates('optimizers'),
        dates('profiles'),
        dates('votes'),
      ]);
      return { optimizers, users, votes };
    },

    async optimizerGames() {
      // shortcut: una fila por optimizador; si el catalogo crece, agrupar en Postgres.
      const { data, error } = await client
        .from('optimizers')
        .select('game:game_id(name)');
      if (error) throw new Error(error.message);
      return (data as unknown as { game: { name: string } | null }[]).map(
        (row) => row.game?.name ?? '',
      );
    },

    async topOptimizers(limit) {
      return listOptimizers('score', limit);
    },

    async openReports() {
      const { data, error } = await client
        .from('reports')
        .select(
          'id, reason, detail, created_at, reporter:reporter_id(display_name), optimizer:optimizer_id(id, name, published)',
        )
        .eq('status', 'open')
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);

      return (data ?? []).map((row) => {
        const r = row as unknown as {
          id: string;
          reason: string;
          detail: string;
          created_at: string;
          reporter: { display_name: string } | null;
          optimizer: { id: string; name: string; published: boolean } | null;
        };
        return {
          id: r.id,
          reason: r.reason,
          detail: r.detail,
          createdAt: r.created_at,
          reporter: r.reporter?.display_name ?? '',
          optimizer: r.optimizer,
        };
      });
    },

    async setReportStatus(id, status) {
      // `reviewed_by` y `resolved_at` los pone el trigger, no el cliente.
      const { error } = await client
        .from('reports')
        .update({ status })
        .eq('id', id);
      if (error) throw new Error(error.message);
    },

    async recentOptimizers(limit = 50) {
      return listOptimizers('created_at', limit);
    },
  };

  async function listOptimizers(
    order: 'created_at' | 'score',
    limit: number,
  ): Promise<AdminOptimizer[]> {
    const { data, error } = await client
      .from('optimizers')
      .select(
        'id, name, published, score, created_at, author:author_id(display_name), game:game_id(name)',
      )
      .order(order, { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);

    return (data ?? []).map((row) => {
      const r = row as unknown as {
        id: string;
        name: string;
        published: boolean;
        score: number;
        created_at: string;
        author: { display_name: string } | null;
        game: { name: string } | null;
      };
      return {
        id: r.id,
        name: r.name,
        gameName: r.game?.name ?? '',
        author: r.author?.display_name ?? '',
        published: r.published === true,
        score: r.score ?? 0,
        createdAt: r.created_at,
      };
    });
  }
}

const empty: AdminRepository = {
  async stats() {
    return { users: 0, optimizers: 0, published: 0, votes: 0 };
  },
  async activity() {
    return { optimizers: [], users: [], votes: [] };
  },
  async optimizerGames() {
    return [];
  },
  async topOptimizers() {
    return [];
  },
  async openReports() {
    return [];
  },
  async setReportStatus() {
    throw new Error('Accounts are not configured in this build.');
  },
  async recentOptimizers() {
    return [];
  },
};

let current: AdminRepository =
  isSupabaseConfigured && supabase
    ? createSupabaseAdminRepository(supabase)
    : empty;

export const getAdminRepository = () => current;
export const setAdminRepository = (repository: AdminRepository) => {
  current = repository;
};
