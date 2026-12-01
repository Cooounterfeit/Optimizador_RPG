import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { setOptimizerRepository } from '../optimizer/optimizer-repository';
import { setGameRepository } from '../game/repositories';
import { fakeGameRepository, fakeOptimizerRepository } from '../game/testing';

import { MyOptimizers } from './MyOptimizers';

/**
 * La lista de optimizadores propios.
 *
 * Lo que protege estas pruebas es la razon por la que la lista existe: sin ella
 * un autor no sabe que subio, y si el navegador se limpia no puede volver a
 * tocar `published` de su propia fila.
 */

/**
 * El repositorio de juegos se dobla siempre.
 *
 * `toggle` marca tambien el `shared` del borrador local despues de que la nube
 * confirme. Sin este doble, la llamada iria a IndexedDB de verdad y el `toggle`
 * se cortaria en el `catch`, que es justo lo que hacia fallar la recarga.
 */
const juegoRepo = () => fakeGameRepository();
beforeEach(() => {
  setGameRepository(juegoRepo().repo);
});

const renderLista = () =>
  render(
    <MemoryRouter>
      <MyOptimizers />
    </MemoryRouter>,
  );

const repoReal = { ...fakeOptimizerRepository() };

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  setOptimizerRepository(fakeOptimizerRepository());
});

describe('MyOptimizers', () => {
  it('sin nada guardado lo dice, y no es un error', async () => {
    setOptimizerRepository(fakeOptimizerRepository({ listMine: async () => [] }));
    renderLista();
    expect(await screen.findByText(/Nothing in your account yet/i)).toBeTruthy();
  });

  it('lista nombre, juego y estado', async () => {
    setOptimizerRepository(
      fakeOptimizerRepository({
        listMine: async () => [
          {
            id: 'a',
            name: 'Hu Tao Vaporize',
            gameName: 'Un juego',
            published: true,
            updatedAt: '2026-01-01',
          },
          {
            id: 'b',
            name: 'Segunda build',
            gameName: 'Otro juego',
            published: false,
            updatedAt: '2026-01-02',
          },
        ],
      }),
    );
    renderLista();

    expect(await screen.findByText('Hu Tao Vaporize')).toBeTruthy();
    expect(screen.getByText('Segunda build')).toBeTruthy();
    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.getByText('Draft')).toBeTruthy();
  });

  it('publica un borrador y recarga la lista', async () => {
    let published = false;
    const calls: { id: string; value: boolean }[] = [];
    setOptimizerRepository(
      fakeOptimizerRepository({
        listMine: async () => [
          { id: 'a', name: 'Build', gameName: 'Juego', published, updatedAt: '2026-01-01' },
        ],
        setPublished: async (id, value) => {
          calls.push({ id, value });
          published = value;
        },
      }),
    );
    renderLista();

    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(calls).toEqual([{ id: 'a', value: true }]));
    // Tras publicar, la lista se relee: el estado mostrado es el del servidor.
    expect(await screen.findByRole('button', { name: 'Unpublish' })).toBeTruthy();
  });

  it('despublica uno publicado', async () => {
    const calls: boolean[] = [];
    let published = true;
    setOptimizerRepository(
      fakeOptimizerRepository({
        listMine: async () => [
          { id: 'a', name: 'Build', gameName: 'Juego', published, updatedAt: '2026-01-01' },
        ],
        setPublished: async (_id, value) => {
          calls.push(value);
          published = value;
        },
      }),
    );
    renderLista();

    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(calls).toEqual([false]));
  });

  it('si la nube falla, lo dice en vez de quedarse en blanco', async () => {
    setOptimizerRepository(
      fakeOptimizerRepository({
        listMine: async () => {
          throw new Error('sin red');
        },
      }),
    );
    renderLista();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('sin red');
  });

  it('enlaza cada fila al optimizador', async () => {
    setOptimizerRepository(
      fakeOptimizerRepository({
        listMine: async () => [
          { id: 'uuid-1', name: 'Build', gameName: 'Juego', published: true, updatedAt: 'x' },
        ],
      }),
    );
    renderLista();
    const link = await screen.findByRole('link', { name: 'Build' });
    expect(link.getAttribute('href')).toBe('/optimizer/uuid-1');
  });
});

describe('repo real', () => {
  it('el doble por defecto no lista nada', async () => {
    await expect(repoReal.listMine()).resolves.toEqual([]);
  });
});
