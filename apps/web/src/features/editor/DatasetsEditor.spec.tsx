import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { setInventoryRepository } from '../game/repositories';
import { fakeInventoryRepository } from '../game/testing';
import { useGame } from '../game/useGame';
import { renderWorkspace } from '../optimizer/workspace/testing';

/**
 * Editor de datasets
 * ==================
 * Por el workspace real, igual que `ConfigurationPage`. Lo que se fija ademas de
 * guardar: la **previsualizacion de cobertura**, que es lo unico que evita
 * aplicar un dataset con ids que no existen en la plantilla. Ese fallo no se ve
 * — el texto no aparece y el autor cree que guardo mal.
 */

vi.mock('../game/useGame', () => ({ useGame: vi.fn() }));

const base = (extra: Partial<GameTemplate> = {}): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'hand', name: 'Hand' }],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
    constrainableStats: [],
    ...extra,
  }) as unknown as GameTemplate;

const montar = (template = base()) => {
  vi.mocked(useGame).mockReturnValue({
    state: { status: 'ready', template, sampleItems: [], published: false },
    retry: vi.fn(),
  });
  setInventoryRepository(fakeInventoryRepository());
  return renderWorkspace('/optimizer/g/configuracion');
};

/** Respuesta de `fetch` con un cuerpo JSON dado. */
const responder = (body: unknown, ok = true, status = 200) => {
  const fetchFalso = vi.fn(async () => ({ ok, status, json: async () => body }));
  vi.stubGlobal('fetch', fetchFalso);
  return fetchFalso;
};

const abrir = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Declare a dataset/i }));
};

const rellenar = (kind: string, url: string) => {
  fireEvent.change(screen.getByLabelText(/Kind/i), { target: { value: kind } });
  fireEvent.change(screen.getByLabelText(/^URL/i), { target: { value: url } });
};

beforeEach(() => {
  vi.mocked(useGame).mockReset();
});

describe('DatasetsEditor', () => {
  it('sin datasets lo dice', async () => {
    montar();
    // La configuracion monta todos los bloques: el texto puede salir mas de una vez.
    expect((await screen.findAllByText(/No datasets declared/i)).length).toBeGreaterThan(0);
  });

  it('abre el formulario al pulsar declarar', async () => {
    montar();
    await abrir();
    expect(screen.getByLabelText(/Kind/i)).toBeTruthy();
    expect(screen.getByLabelText(/^URL/i)).toBeTruthy();
  });

  it('sin kind no guarda y lo dice', async () => {
    montar();
    await abrir();
    rellenar('', '/d.json');
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('sin URL en un kind nuevo no guarda', async () => {
    montar();
    await abrir();
    rellenar('nuevo', '');
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('la previsualizacion cuenta los ids y marca los que no existen', async () => {
    responder({ profiles: { hero: {}, fantasma: {} } });
    montar();
    await abrir();
    rellenar('codex', '/d.json');

    fireEvent.click(screen.getByRole('button', { name: /Preview coverage/i }));

    expect(await screen.findByText(/2 ids found/i)).toBeTruthy();
    expect(screen.getByText(/fantasma/)).toBeTruthy();
  });

  it('una descarga fallida se dice con su estado', async () => {
    responder({}, false, 404);
    montar();
    await abrir();
    rellenar('codex', '/d.json');

    fireEvent.click(screen.getByRole('button', { name: /Preview coverage/i }));

    expect(await screen.findByText(/status 404/i)).toBeTruthy();
  });

  it('contenido sin ids no se presenta como cobertura valida', async () => {
    responder({ nada: 1 });
    montar();
    await abrir();
    rellenar('codex', '/d.json');

    fireEvent.click(screen.getByRole('button', { name: /Preview coverage/i }));

    expect(await screen.findByText(/does not look like a dataset/i)).toBeTruthy();
  });

  it('previsualizar sin URL avisa en vez de pedir nada', async () => {
    const fetchFalso = responder({});
    montar();
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: /Preview coverage/i }));

    expect(await screen.findByText(/needs a URL/i)).toBeTruthy();
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('cancelar cierra el formulario', async () => {
    montar();
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    await waitFor(() => expect(screen.queryByLabelText(/Kind/i)).toBeNull());
  });
});
