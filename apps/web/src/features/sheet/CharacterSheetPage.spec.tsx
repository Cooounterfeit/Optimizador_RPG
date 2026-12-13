import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EquipmentRepository, InventoryRepository } from '@zenith/data-access';
import type { Equipment, GameTemplate, Item } from '@zenith/shared-types';

import {
  setEquipmentRepository,
  setGameRepository,
  setInventoryRepository,
  setLevelHistoryRepository,
  setProfileBaseRepository,
  setSkillsRepository,
} from '../game/repositories';
import { setOptimizerRepository } from '../optimizer/optimizer-repository';
import type { WorkerIn, WorkerOut } from '../optimizer/optimizer.worker';
import {
  fakeEquipmentRepository,
  fakeGameRepository,
  fakeInventoryRepository,
  fakeOptimizerRepository,
  fakeProfileBaseRepository,
} from '../game/testing';
import { renderWorkspace } from '../optimizer/workspace/testing';
import { sheetCopy } from './copy';

class FakeWorker {
  static instances: FakeWorker[] = [];
  static reset() {
    FakeWorker.instances = [];
  }

  onmessage: ((event: MessageEvent<WorkerOut>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  sent: WorkerIn | null = null;
  terminated = false;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: WorkerIn) {
    this.sent = message;
  }

  terminate() {
    this.terminated = true;
  }

  emit(message: WorkerOut) {
    this.onmessage?.({ data: message } as MessageEvent<WorkerOut>);
  }
}

/** Ultimo worker que recibio una evaluacion (la hoja no corre busquedas). */
const evaluateWorker = (): FakeWorker | undefined =>
  FakeWorker.instances.filter((worker) => worker.sent?.type === 'evaluate').at(-1);

const workspaceRoot = (() => {
  const cwd = process.cwd();
  const candidates = [cwd, resolve(cwd, '..'), resolve(cwd, '../..'), resolve(cwd, '../../..')];
  const found = candidates.find((candidate) =>
    existsSync(resolve(candidate, 'apps/web/public/seeds/gacha-demo.zenith.json')),
  );
  if (!found) throw new Error('Workspace root not found');
  return found;
})();

const seed = JSON.parse(
  readFileSync(resolve(workspaceRoot, 'apps/web/public/seeds/gacha-demo.zenith.json'), 'utf8'),
) as { template: GameTemplate; items: Item[] };

const GAME_ID = '22222222-2222-4222-8222-222222222222';

/**
 * Los dobles vienen de `game/testing.ts` y no se declaran aqui.
 *
 * Estaban copiados en cada spec y se quedaban viejos: al crecer un puerto
 * (`removeMany`, `list`, `setSharedByRemote`) cada copia dejaba de compilar por
 * su cuenta. Un solo doble se arregla una vez.
 */
const inventoryRepo = (items: Item[]): InventoryRepository =>
  fakeInventoryRepository(items);

const saved: Equipment[] = [];

const equipmentRepo = (initial: Equipment = {}): EquipmentRepository =>
  fakeEquipmentRepository({ p1: initial } as Record<string, Equipment>, {
    get: async () => ({ ...initial }),
    save: async (_gameId: string, _profileId: string, slots: Equipment) => {
      saved.push({ ...slots });
    },
  });

const useTemplate = (
  template: GameTemplate = seed.template,
  items: Item[] = seed.items,
  equipment: Equipment = {},
): void => {
  setOptimizerRepository(
    fakeOptimizerRepository({
      getOptimizer: async () => ({
        id: GAME_ID,
        name: template.name,
        gameName: template.name,
        description: template.description,
        template,
        sampleItems: items,
        published: true,
      }),
    }),
  );
  setInventoryRepository(inventoryRepo(items));
  setGameRepository(fakeGameRepository().repo);
  setSkillsRepository({ load: async () => ({}), save: async () => undefined });
  setLevelHistoryRepository({
    list: async () => [],
    recordLevel: async () => [],
    removeLevel: async () => [],
    clear: async () => undefined,
  });
  setProfileBaseRepository(fakeProfileBaseRepository());
  setEquipmentRepository(equipmentRepo(equipment));
};

const renderPage = () => renderWorkspace(`/optimizer/${GAME_ID}/personaje`);

const evaluation = (overrides: Partial<Record<string, number>> = {}) => ({
  finalStats: { atk: 1, ...overrides },
  vars: new Map<string, number>(),
  objetivos: { damage: 123 },
  conjuntos: [],
});

beforeEach(() => {
  saved.length = 0;
  FakeWorker.reset();
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  FakeWorker.reset();
  setInventoryRepository(inventoryRepo([]));
  setEquipmentRepository(equipmentRepo());
  setSkillsRepository({ load: async () => ({}), save: async () => undefined });
  setLevelHistoryRepository({
    list: async () => [],
    recordLevel: async () => [],
    removeLevel: async () => [],
    clear: async () => undefined,
  });
  setProfileBaseRepository(fakeProfileBaseRepository());
});

describe('CharacterSheetPage', () => {
  it('muestra las ranuras y la pieza que el personaje tiene puesta', async () => {
    useTemplate(seed.template, seed.items, { weapon: 'sample-weapon-astral' });

    renderPage();

    expect(
      await screen.findByRole('button', { name: `Weapon: Astral Edge` }, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: `Flower: ${sheetCopy.emptySlot}` })).toBeTruthy();
  });

  it('muestra el nivel guardado y evalua con la base del jugador', async () => {
    useTemplate();
    setProfileBaseRepository(fakeProfileBaseRepository({ nivel: 90 }));

    renderPage();

    await waitFor(() => expect(screen.getByText(/Level 90/)).toBeTruthy());

    await waitFor(() => expect(evaluateWorker()).toBeTruthy());
    const sent = evaluateWorker()?.sent;
    if (sent?.type !== 'evaluate') throw new Error('Expected an evaluate message.');
    const base = sent.request.template.baseProfiles.find((entry) => entry.id === 'nova')?.base;
    expect(base?.nivel).toBe(90);
  });

  it('las pestanas las deriva la plantilla: equipo, niveles y sus arboles', async () => {
    useTemplate();
    renderPage();

    /**
     * Las pestanas se RE-CONSULTAN siempre; nunca se guarda un nodo.
     *
     * `findAllByRole` devuelve los nodos que habia en ese instante. Con la
     * corrida completa y cobertura, el worker de este archivo se queda sin turno
     * de CPU justo cuando la hoja ya esta montada: React vuelve a pintar por
     * detras y la referencia guardada deja de ser la que responde a los clics.
     * El sintoma medido fue exactamente ese: el nodo del `fireEvent` seguia en el
     * documento (`isConnected === true`, el mismo objeto), pero el clic no llegaba
     * a React y `aria-selected` se quedaba en `'false'` los 15 s del `waitFor`.
     * Aislada pasaba porque no habia esa ventana. Consultar por rol en cada uso
     * elimina la referencia obsoleta de la ecuacion.
     */
    const pestana = (label: string): HTMLElement => screen.getByRole('tab', { name: label });

    /**
     * La demo declara `leveling` y `skillTrees`, pero NO talentos ni rangos: la
     * ficha tiene tres pestanas y ni una mas. Antes eran cuatro literales y
     * "Constellations" se pintaba siempre.
     */
    expect((await screen.findAllByRole('tab')).map((p) => p.textContent)).toEqual([
      sheetCopy.tabs.equipment,
      sheetCopy.tabs.levels,
      sheetCopy.tabs.talents,
    ]);

    // La de equipo arranca seleccionada y es la unica con su panel visible.
    expect(pestana(sheetCopy.tabs.equipment).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: sheetCopy.tabs.equipment })).toBeTruthy();

    /**
     * El clic va FUERA del `waitFor`: un efecto dentro de su callback se repite
     * en cada reintento, que es lo que marca el analisis estatico y lo que
     * disimula un fallo real. El nodo se consulta de nuevo al pulsar y otra vez
     * al comprobar, asi que no hay referencia obsoleta que perder.
     */
    fireEvent.click(pestana(sheetCopy.tabs.levels));
    await waitFor(() =>
      expect(pestana(sheetCopy.tabs.levels).getAttribute('aria-selected')).toBe('true'),
    );
    expect(screen.getByRole('tabpanel', { name: sheetCopy.tabs.levels })).toBeTruthy();
  });

  it('una plantilla sin niveles ni arboles solo tiene la pestana de equipo', async () => {
    const { leveling: _niveles, skillTrees: _arboles, ...sinEsqueleto } = seed.template;
    useTemplate(sinEsqueleto as GameTemplate);
    renderPage();

    expect((await screen.findAllByRole('tab')).map((p) => p.textContent)).toEqual([
      sheetCopy.tabs.equipment,
    ]);
    expect(screen.queryByRole('tab', { name: sheetCopy.tabs.levels })).toBeNull();
    expect(screen.queryByRole('tab', { name: sheetCopy.tabs.talents })).toBeNull();
    expect(screen.queryByRole('tab', { name: sheetCopy.tabs.ranks })).toBeNull();
  });

  it('una plantilla que declara talentos los ofrece aunque no haya arboles', async () => {
    useTemplate({
      ...seed.template,
      skillTrees: [],
      talentVars: {
        dataset: 'talents',
        levelContext: 'talent_level',
        abilities: ['burst'],
        prefix: 't',
      },
    });
    renderPage();

    fireEvent.click(await screen.findByRole('tab', { name: sheetCopy.tabs.talents }));
    expect(screen.getByRole('tabpanel', { name: sheetCopy.tabs.talents })).toBeTruthy();
    expect(screen.getByText(sheetCopy.noTalents)).toBeTruthy();
  });

  /**
   * RANGOS: cuantos hay lo dice la plantilla.
   *
   * Seis `requires: {constellation: N}` en sus declaradas son seis rangos, no
   * siete botones fijos. Y el panel SOLO aparece si la plantilla declara rangos.
   */
  it('los rangos salen de las declaradas y solo se pintan si el perfil los trae', async () => {
    const conRangos = {
      ...seed.template,
      skillTrees: [],
      declaradas: {
        nova: [{ id: 'c1', name: 'First', requires: { constellation: 6 }, effects: [{ kind: 'stat', statId: 'atk', value: 1 }] }],
      },
    } as unknown as GameTemplate;
    useTemplate(conRangos);
    // El perfil NO declara la clave: se ve el panel, pero sin selector.
    setProfileBaseRepository(fakeProfileBaseRepository({ nivel: 90 }));

    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: sheetCopy.tabs.ranks }));

    expect(await screen.findByText(sheetCopy.ranks.unavailable)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'C1' })).toBeNull();
  });

  it('con la clave de rango en el perfil se pintan los rangos declarados', async () => {
    const conRangos = {
      ...seed.template,
      skillTrees: [],
      declaradas: {
        nova: [{ id: 'c1', name: 'First', requires: { constellation: 6 }, effects: [{ kind: 'stat', statId: 'atk', value: 1 }] }],
      },
    } as unknown as GameTemplate;
    useTemplate(conRangos);
    setProfileBaseRepository(fakeProfileBaseRepository({ nivel: 90, constellation: 3 }));

    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: sheetCopy.tabs.ranks }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'C3' }).getAttribute('aria-pressed')).toBe('true'),
    );
    expect(screen.getByRole('button', { name: 'C6' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'C7' })).toBeNull();
  });

  it('elegir una pieza en una ranura la guarda y vuelve a evaluar', async () => {
    useTemplate();

    renderPage();
    const slot = await screen.findByRole('button', { name: `Weapon: ${sheetCopy.emptySlot}` });
    // Las ranuras quedan deshabilitadas hasta que el equipo guardado termina de leerse.
    await waitFor(() => expect(slot).toHaveProperty('disabled', false));

    fireEvent.click(slot);
    expect(screen.getByText(sheetCopy.picker.title('Weapon'))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Astral Edge/ }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual({ weapon: 'sample-weapon-astral' });

    await waitFor(() => {
      const sent = evaluateWorker()?.sent;
      expect(sent?.type).toBe('evaluate');
      if (sent?.type === 'evaluate') {
        expect(sent.equipment).toEqual({ weapon: 'sample-weapon-astral' });
      }
    });
  });

  it('no ofrece piezas que no caben en la ranura', async () => {
    useTemplate();

    renderPage();
    await screen.findByRole('button', { name: `Weapon: ${sheetCopy.emptySlot}` });
    fireEvent.click(screen.getByRole('button', { name: `Weapon: ${sheetCopy.emptySlot}` }));

    expect(screen.getByRole('button', { name: /Astral Edge/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Astral Bloom/ })).toBeNull();
  });

  it('mueve una pieza que ya estaba en otra ranura', async () => {
    const template: GameTemplate = {
      ...seed.template,
      slots: [
        { id: 'weapon', name: 'Weapon' },
        { id: 'offhand', name: 'Offhand' },
      ],
      sets: [],
    };
    const items = [
      {
        id: 'dual',
        slot: 'weapon',
        slots: ['offhand'],
        setId: null,
        name: 'Dual Blade',
        rarity: 5,
        stats: { atk: 10 },
      },
    ] as unknown as Item[];
    useTemplate(template, items, { weapon: 'dual' });

    renderPage();
    await screen.findByRole('button', { name: 'Offhand: Empty' }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: 'Offhand: Empty' }));
    /**
     * Dentro del dialogo, no el boton del arma ya puesta.
     *
     * La misma pieza aparece dos veces: en la ranura que la tiene y en la
     * rejilla del selector. El `within` apunta al selector, que es donde hay
     * que pulsar para moverla.
     */
    const selector = screen.getByRole('dialog');
    fireEvent.click(within(selector).getByRole('button', { name: /Dual Blade/ }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual({ offhand: 'dual' });
  });

  it('quitar todo deja el equipo vacio', async () => {
    useTemplate(seed.template, seed.items, { weapon: 'sample-weapon-astral' });

    renderPage();
    await screen.findByRole('button', { name: `Weapon: Astral Edge` }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: sheetCopy.removeAll }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toEqual({});
  });

  it('avisa cuando el personaje no cumple el requisito de una pieza', async () => {
    useTemplate(seed.template, seed.items, { goblet: 'sample-goblet-void' });

    renderPage();

    expect(
      await screen.findByText('Void Goblet requires 60 CRIT DMG'),
    ).toBeTruthy();
  });

  it('avisa cuando el equipo se pasa del presupuesto', async () => {
    const template: GameTemplate = {
      ...seed.template,
      budgets: [{ statId: 'critRate', max: 1 }],
    };
    useTemplate(template);

    renderPage();
    await waitFor(() => expect(evaluateWorker()).toBeTruthy());
    act(() => evaluateWorker()?.emit({ type: 'evaluated', evaluation: evaluation({ critRate: 40 }) }));

    expect(await screen.findByText('CRIT Rate: 35 of 1')).toBeTruthy();
  });

  it('muestra el puntaje del equipo puesto', async () => {
    useTemplate();

    renderPage();
    await waitFor(() => expect(evaluateWorker()).toBeTruthy());
    act(() => evaluateWorker()?.emit({ type: 'evaluated', evaluation: evaluation() }));

    expect(await screen.findByText('123')).toBeTruthy();
  });

  it('invita a cargar piezas cuando el inventario esta vacio', async () => {
    useTemplate(seed.template, []);

    renderPage();

    expect(await screen.findByText(sheetCopy.emptyInventoryTitle)).toBeTruthy();
    expect(screen.getByRole('link', { name: sheetCopy.openInventory }).getAttribute('href')).toBe(
      `/optimizer/${GAME_ID}/inventario`,
    );
  });

  it('explica cuando el juego no define personajes', async () => {
    useTemplate({ ...seed.template, baseProfiles: [] });

    renderPage();

    expect(await screen.findByText(sheetCopy.noProfiles)).toBeTruthy();
  });
});
