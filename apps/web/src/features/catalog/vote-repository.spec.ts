import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { createSupabaseVoteRepository } from './vote-repository';

const clientWith = (error: { code?: string; message: string } | null) =>
  ({
    from: () => ({
      insert: async () => ({ error }),
    }),
  }) as unknown as SupabaseClient;

describe('votar desde el cliente', () => {
  it('un voto repetido ya es el estado deseado y no es un error', async () => {
    const repo = createSupabaseVoteRepository(
      clientWith({ code: '23505', message: 'duplicate key value' }),
    );

    await expect(repo.vote('optimizer')).resolves.toBeUndefined();
  });

  it('cualquier otro error si se propaga', async () => {
    const repo = createSupabaseVoteRepository(
      clientWith({ code: '42501', message: 'permission denied' }),
    );

    await expect(repo.vote('optimizer')).rejects.toThrow('permission denied');
  });
});
