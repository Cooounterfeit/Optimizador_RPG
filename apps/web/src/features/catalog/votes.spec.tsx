import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AuthProvider } from '../auth/AuthProvider';
import { fakeAuthService, SAMPLE_USER } from '../auth/test-auth';

import { mockCatalogRepository, setCatalogRepository } from './catalog-repository';
import { HomePage } from './HomePage';
import type { CatalogOptimizer } from './types';
import { getVoteRepository, setVoteRepository, type VoteRepository } from './vote-repository';

const card = (id: string, authorId: string, score: number): CatalogOptimizer => ({
  id,
  name: `Optimizer ${id}`,
  gameName: 'Juego',
  description: '',
  author: { id: authorId, displayName: authorId },
  score,
  votesCount: score,
  createdAt: new Date().toISOString(),
  genres: [],
  published: true,
});

const ajeno = card('a', 'otra', 5);
const propio = card('b', SAMPLE_USER.id, 3);

const real = getVoteRepository();
let llamadas: string[] = [];

const repo = (overrides: Partial<VoteRepository> = {}): VoteRepository => ({
  mine: async () => [],
  vote: async (id) => {
    llamadas.push(`vote ${id}`);
  },
  unvote: async (id) => {
    llamadas.push(`unvote ${id}`);
  },
  ...overrides,
});

const renderHome = (user = SAMPLE_USER as typeof SAMPLE_USER | null) =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider service={fakeAuthService({ initialUser: user }).service}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );

const estrella = (name: RegExp) => screen.findByRole('button', { name });

beforeEach(() => {
  llamadas = [];
  setCatalogRepository({ list: async () => [ajeno, propio] });
  setVoteRepository(repo());
});

afterEach(() => {
  setCatalogRepository(mockCatalogRepository);
  setVoteRepository(real);
});

describe('votos en el catalogo', () => {
  it('votar suma al instante, antes de que conteste el servidor', async () => {
    /**
     * La promesa del test es "al instante": el contador sube SIN esperar al
     * servidor. Antes se comprobaba despues de que `vote()` ya habia resuelto,
     * asi que el test pasaba igual con una implementacion que esperase al
     * servidor: no distinguia lo que dice distinguir.
     *
     * Se retiene la respuesta a proposito y se comprueba el 6 mientras la
     * peticion sigue en vuelo. De paso quita el flake: ya no depende del orden
     * entre la recarga del catalogo y el re-render de la tarjeta.
     */
    let responder: (() => void) | undefined;
    setVoteRepository(
      repo({
        vote: async (id: string) => {
          llamadas.push(`vote ${id}`);
          await new Promise<void>((listo) => {
            responder = listo;
          });
        },
      }),
    );
    renderHome();
    fireEvent.click(await estrella(/Vote for Optimizer a \(5\)/));

    // El servidor todavia no contesto y la estrella ya cuenta 6 y esta marcada.
    const votado = await estrella(/Remove your vote from Optimizer a \(6\)/);
    expect(votado.getAttribute('aria-pressed')).toBe('true');
    expect(llamadas).toEqual(['vote a']);

    responder?.();
  });

  it('pulsar otra vez quita el voto', async () => {
    setVoteRepository(repo({ mine: async () => ['a'] }));
    renderHome();
    fireEvent.click(await estrella(/Remove your vote from Optimizer a \(5\)/));

    expect(await estrella(/Vote for Optimizer a \(4\)/)).toBeTruthy();
    expect(llamadas).toEqual(['unvote a']);
  });

  it('si el servidor lo rechaza se deshace y lo dice', async () => {
    setVoteRepository(
      repo({
        vote: async () => {
          throw new Error('rechazado');
        },
      }),
    );
    renderHome();
    fireEvent.click(await estrella(/Vote for Optimizer a \(5\)/));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(await estrella(/Vote for Optimizer a \(5\)/)).toBeTruthy();
  });

  it('el autor no puede votar el suyo, y se le explica', async () => {
    renderHome();
    const boton = await estrella(/You cannot vote for your own optimizer/);

    expect(boton.getAttribute('aria-disabled')).toBe('true');
    expect(boton.getAttribute('title')).toBe('You cannot vote for your own optimizer');
    fireEvent.click(boton);
    await waitFor(() => expect(llamadas).toEqual([]));
  });

  it('sin sesion lleva a iniciar sesion y no vota', async () => {
    renderHome(null);
    // Las dos tarjetas lo ofrecen: sin sesion no se sabe de quien es cada una.
    const [primera] = await screen.findAllByRole('button', { name: /Sign in to vote/ });
    fireEvent.click(primera);

    expect(await screen.findByText('Login page')).toBeTruthy();
    expect(llamadas).toEqual([]);
  });
});
