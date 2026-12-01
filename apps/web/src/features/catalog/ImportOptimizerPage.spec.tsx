import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setGameRepository, setImagesRepository, setInventoryRepository } from '../game/repositories';
import { fakeGameRepository, fakeInventoryRepository } from '../game/testing';

import { ImportOptimizerPage } from './ImportOptimizerPage';
import { copy } from './copy';

/**
 * Abrir un optimizador ajeno
 * ==========================
 * Lo que se comprueba es el circuito completo: elegir archivo, ver la vista
 * previa ANTES de guardar, y que un archivo roto diga por que sin dejar la
 * pantalla en blanco. Es el camino que el usuario recorre con el `.zenith.json`
 * que le pasan.
 */

const paquete = (declaraInventario: boolean) => ({
  zenith: '0.1',
  exportedAt: '2026-01-01T00:00:00.000Z',
  template: {
    schemaVersion: '0.1',
    gameId: 'juego-de-prueba',
    name: 'Juego de prueba',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'hand', name: 'Hand' }],
    sets: [],
    derived: [],
    objectives: [
      { id: 'dps', name: 'DPS', description: '', kind: 'linear', formula: 'atk' },
    ],
    baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 10 } }],
    constrainableStats: [],
    ...(declaraInventario
      ? {
          extensions: {
            inventory: {
              kind: 'inventory',
              catalogUrl: '/c.json',
              rules: {
                format: 'good',
                slots: { hand: 'hand' },
                stats: { atk: 'atk' },
                rarities: [5],
                artifactLevelRange: { min: 0, max: 20 },
                itemLevelRange: { min: 1, max: 90 },
              },
            },
          },
        }
      : {}),
  },
  items: [],
});

/**
 * Un `File` con `text()`, que es lo que usa el componente.
 *
 * El `File` de jsdom no implementa `.text()`: `await file.text()` lanza, el
 * componente lo trata como JSON invalido y la prueba falla con el mensaje
 * equivocado. Se dobla el archivo en vez de cambiar el componente: el navegador
 * real si lo tiene.
 */
const archivo = (contenido: string, nombre = 'juego.zenith.json') =>
  ({
    name: nombre,
    text: async () => contenido,
  }) as unknown as File;

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/abrir']}>
      <Routes>
        <Route path="/abrir" element={<ImportOptimizerPage />} />
        <Route path="/optimizer/:id/configuracion" element={<p>configuracion</p>} />
      </Routes>
    </MemoryRouter>,
  );

const elegir = (file: File) => {
  const input = screen.getByLabelText(copy.importFile) as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
};

describe('ImportOptimizerPage', () => {
  let juegos = fakeGameRepository();

  beforeEach(() => {
    juegos = fakeGameRepository();
    setGameRepository(juegos.repo);
    setInventoryRepository(fakeInventoryRepository());
    setImagesRepository({
      get: async () => ({}),
      set: async () => undefined,
      remove: async () => undefined,
      import: async () => 0,
      removeByGame: async () => undefined,
      copy: async () => undefined,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('muestra la vista previa antes de guardar, sin tocar la base', async () => {
    renderPage();
    elegir(archivo(JSON.stringify(paquete(true))));

    expect(await screen.findByText('Juego de prueba')).toBeTruthy();
    expect(screen.getByText('juego-de-prueba')).toBeTruthy();
    // Nada se guardo todavia: la vista previa es solo lectura.
    expect(juegos.saved).toEqual([]);
  });

  it('avisa de que el juego trae reglas de inventario', async () => {
    renderPage();
    elegir(archivo(JSON.stringify(paquete(true))));

    expect(await screen.findByText(copy.importHasInventory)).toBeTruthy();
  });

  it('avisa de que el juego NO trae reglas de inventario', async () => {
    renderPage();
    elegir(archivo(JSON.stringify(paquete(false))));

    expect(await screen.findByText(copy.importNoInventory)).toBeTruthy();
  });

  it('un archivo que no es JSON lo dice y no deja nada a medias', async () => {
    renderPage();
    elegir(archivo('esto no es json'));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(copy.importBadJson);
    // Sin vista previa no hay boton de importar habilitado.
    expect(screen.getByRole('button', { name: copy.importSubmit })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('un JSON que no es un paquete Zenith tambien se rechaza', async () => {
    renderPage();
    elegir(archivo(JSON.stringify({ hola: 'mundo' })));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(juegos.saved).toEqual([]);
  });

  it('importar guarda el juego y navega a la configuracion', async () => {
    renderPage();
    elegir(archivo(JSON.stringify(paquete(true))));
    await screen.findByText('Juego de prueba');

    fireEvent.click(screen.getByRole('button', { name: copy.importSubmit }));

    await waitFor(() => expect(juegos.saved).toHaveLength(1));
    expect(await screen.findByText('configuracion')).toBeTruthy();
  });

  it('limpiar la seleccion borra la vista previa', async () => {
    renderPage();
    elegir(archivo(JSON.stringify(paquete(true))));
    await screen.findByText('Juego de prueba');

    fireEvent.click(screen.getByRole('button', { name: copy.importClear }));

    await waitFor(() => expect(screen.queryByText('Juego de prueba')).toBeNull());
  });

  it('si guardar falla, se dice y no se navega', async () => {
    setGameRepository(
      fakeGameRepository([], {
        save: async () => {
          throw new Error('disco lleno');
        },
      }).repo,
    );
    renderPage();
    elegir(archivo(JSON.stringify(paquete(true))));
    await screen.findByText('Juego de prueba');

    fireEvent.click(screen.getByRole('button', { name: copy.importSubmit }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('configuracion')).toBeNull();
  });
});
