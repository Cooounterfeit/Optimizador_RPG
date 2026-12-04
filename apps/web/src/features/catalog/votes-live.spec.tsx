import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/AuthProvider';
import { fakeAuthService, SAMPLE_USER } from '../auth/test-auth';

import { mockCatalogRepository, setCatalogRepository } from './catalog-repository';
import { HomePage } from './HomePage';
import type { CatalogOptimizer } from './types';
import { VOTE_REFRESH_MS } from './useVotesLive';
import { getVoteRepository, setVoteRepository } from './vote-repository';

/**
 * El hub escucha el canal real de Supabase, que en pruebas no existe. Se
 * reemplaza el modulo por un cliente falso que guarda los handlers: asi la
 * prueba dispara un voto ajeno exactamente como lo haria el servidor.
 */
const realtime = vi.hoisted(() => {
  const handlers: {
    change?: (payload?: unknown) => void;
    status?: (state: string) => void;
  } = {};
  const channel = {
    on: (_event: string, _filter: unknown, handler: (payload?: unknown) => void) => {
      handlers.change = handler;
      return channel;
    },
    subscribe: (handler: (state: string) => void) => {
      handlers.status = handler;
      return channel;
    },
  };
  return {
    handlers,
    client: { channel: () => channel, removeChannel: async () => 'ok' },
  };
});

vi.mock('../../lib/supabase', () => ({
  supabase: realtime.client,
  isSupabaseConfigured: true,
}));

const card = (score: number): CatalogOptimizer => ({
  id: 'vivo',
  name: 'Live optimizer',
  gameName: 'Juego',
  description: '',
  author: { id: 'otra', displayName: 'otra' },
  score,
  votesCount: score,
  createdAt: new Date().toISOString(),
  genres: [],
  published: true,
});

const realVotes = getVoteRepository();

afterEach(() => {
  setCatalogRepository(mockCatalogRepository);
  setVoteRepository(realVotes);
});

describe('hub en vivo', () => {
  it('un voto ajeno se refleja sin recargar la pagina', async () => {
    let score = 5;
    const list = vi.fn(async () => [card(score)]);
    setCatalogRepository({ list, get: async () => undefined });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider service={null}>
          <HomePage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Live optimizer')).toBeTruthy();
    expect(screen.getByTitle('Score').textContent).toContain('5');
    expect(list).toHaveBeenCalledTimes(1);

    // Otro usuario vota: el evento llega y el servidor ya tiene el 6.
    score = 6;
    await act(async () => {
      realtime.handlers.change?.();
      await new Promise((resolve) => setTimeout(resolve, VOTE_REFRESH_MS + 50));
    });

    expect(list).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.getByTitle('Score').textContent).toContain('6'));
  });

  it('el contador sube en vivo pero el orden queda congelado', async () => {
    const scores = { a: 10, b: 5 };
    const named = (id: string, name: string, score: number): CatalogOptimizer => ({
      ...card(score),
      id,
      name,
    });
    const list = vi.fn(async () => [named('a', 'Alpha', scores.a), named('b', 'Beta', scores.b)]);
    setCatalogRepository({ list, get: async () => undefined });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider service={null}>
          <HomePage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Alpha');
    const order = () =>
      screen.getAllByRole('article').map((article) => article.querySelector('h3')?.textContent);
    expect(order()).toEqual(['Alpha', 'Beta']);

    // Otro usuario vota: Beta pasa a 50, muy por encima de Alpha.
    scores.b = 50;
    await act(async () => {
      realtime.handlers.change?.();
      await new Promise((resolve) => setTimeout(resolve, VOTE_REFRESH_MS + 50));
    });

    await waitFor(() => expect(screen.getAllByTitle('Score')[1].textContent).toContain('50'));
    expect(order()).toEqual(['Alpha', 'Beta']);
  });

  it('un voto retirado desde otra pestaña apaga la estrella', async () => {
    setCatalogRepository({ list: async () => [card(5)], get: async () => undefined });
    setVoteRepository({
      mine: async () => ['vivo'],
      vote: async () => undefined,
      unvote: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider service={fakeAuthService({ initialUser: SAMPLE_USER }).service}>
          <HomePage />
        </AuthProvider>
      </MemoryRouter>,
    );

    const encendida = await screen.findByRole('button', {
      name: /Remove your vote from Live optimizer \(5\)/,
    });
    expect(encendida.getAttribute('aria-pressed')).toBe('true');

    // La otra pestaña retira el voto: el DELETE trae el user_id propio.
    await act(async () => {
      realtime.handlers.change?.({
        eventType: 'DELETE',
        new: {},
        old: { user_id: SAMPLE_USER.id, optimizer_id: 'vivo' },
      });
      await new Promise((resolve) => setTimeout(resolve, VOTE_REFRESH_MS + 50));
    });

    const apagada = await screen.findByRole('button', {
      name: /Vote for Live optimizer \(5\)/,
    });
    expect(apagada.getAttribute('aria-pressed')).toBe('false');
  });
});
