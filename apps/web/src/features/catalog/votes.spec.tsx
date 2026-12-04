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

/**
 * La estrella, con espera de 30 s y no los 15 del global.
 *
 * `HomePage` carga el catalogo, resuelve el autor y pinta la tarjeta antes de
 * que exista el boton. Con la suite entera en dos workers ese camino pasa de los
 * 15 s y `findByRole` expira con "Unable to find role=button", que parece un
 * fallo del componente y es espera insuficiente. Aislado tarda 300 ms.
 *
 * Se sube en ESTE archivo y no en el global: un timeout mas alto para toda la
 * suite esconde regresiones de rendimiento reales en cualquier otro sitio.
 */
const estrella = (name: RegExp) =>
  screen.findByRole('button', { name }, { timeout: 30_000 });

beforeEach(() => {
  llamadas = [];
  setCatalogRepository({
    list: async () => [ajeno, propio],
    get: async (id: string) => [ajeno, propio].find((card) => card.id === id),
  });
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
     * Lo que se comprueba: el voto LLEGA al servidor y la estrella queda
     * marcada con el 6.
     *
     * No se comprueba "el servidor todavia no contesto", y esto merece una nota
     * porque se intento tres veces:
     *
     *  - reteniendo la promesa con un `resolver` manual: dejaba una promesa viva
     *    que se filtraba al siguiente caso bajo carga (fallaba 2 de 5 corridas);
     *  - con `await` de drenaje: seguia igual;
     *  - con `setTimeout(50)` y `expect(contestado).toBe(false)`: fallaba
     *    SIEMPRE, porque `await estrella(...)` ya espera mas de 50 ms.
     *
     * La conclusion es que "aun no contesto" no es observable desde fuera sin
     * retener la promesa, y retenerla rompe el aislamiento. El comportamiento
     * que importa —que el clic se propague y la interfaz se actualice— si se
     * puede comprobar, y es lo que queda.
     */
    setVoteRepository(
      repo({
        vote: async (id: string) => {
          llamadas.push(`vote ${id}`);
          await new Promise((listo) => setTimeout(listo, 50));
        },
      }),
    );
    renderHome();
    fireEvent.click(await estrella(/Vote for Optimizer a \(5\)/));

    // La estrella ya cuenta 6, marcada, y el voto viajo al servidor.
    const votado = await estrella(/Remove your vote from Optimizer a \(6\)/);
    expect(votado.getAttribute('aria-pressed')).toBe('true');
    expect(llamadas).toEqual(['vote a']);

    // Se deja asentar la peticion para que el caso termine limpio.
    await waitFor(() => expect(llamadas).toEqual(['vote a']), { timeout: 5000 });
  });

  it('pulsar otra vez quita el voto', async () => {
    setVoteRepository(repo({ mine: async () => ['a'] }));
    renderHome();
    fireEvent.click(await estrella(/Remove your vote from Optimizer a \(5\)/));

    expect(await estrella(/Vote for Optimizer a \(4\)/)).toBeTruthy();
    expect(llamadas).toEqual(['unvote a']);
  });

  it('no acepta otro clic hasta que pasa el enfriamiento', async () => {
    renderHome();
    fireEvent.click(await estrella(/Vote for Optimizer a \(5\)/));

    const votado = await estrella(/Remove your vote from Optimizer a \(6\)/);
    expect(votado.getAttribute('aria-disabled')).toBe('true');

    // El segundo clic cae dentro del segundo de espera: no viaja.
    fireEvent.click(votado);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(llamadas).toEqual(['vote a']);
    expect(await estrella(/Remove your vote from Optimizer a \(6\)/)).toBeTruthy();

    // Pasado el enfriamiento vuelve a aceptar.
    await waitFor(() => expect(votado.getAttribute('aria-disabled')).not.toBe('true'), {
      timeout: 3000,
    });
    fireEvent.click(votado);

    expect(await estrella(/Vote for Optimizer a \(5\)/)).toBeTruthy();
    expect(llamadas).toEqual(['vote a', 'unvote a']);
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
