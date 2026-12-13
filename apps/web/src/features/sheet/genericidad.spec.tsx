import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';
import { GameTemplateSchema } from '@zenith/shared-types';

import {
  setEquipmentRepository,
  setGameRepository,
  setImagesRepository,
  setInventoryRepository,
  setLevelHistoryRepository,
  setProfileBaseRepository,
  setSkillsRepository,
} from '../game/repositories';
import {
  fakeEquipmentRepository,
  fakeGameRepository,
  fakeInventoryRepository,
  fakeOptimizerRepository,
  fakeProfileBaseRepository,
} from '../game/testing';
import { ImportPanel } from '../inventory/ImportPanel';
import { CharacterPanel } from '../optimizer/CharacterPanel';
import { setOptimizerRepository } from '../optimizer/optimizer-repository';
import { renderWorkspace } from '../optimizer/workspace/testing';
import { sheetCopy } from './copy';

// jsdom no implementa File.text(); el navegador real si.
if (typeof File !== 'undefined' && typeof File.prototype.text !== 'function') {
  File.prototype.text = function text(this: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(this);
    });
  };
}

/**
 * GENERICIDAD DE LA FICHA: UNA PLANTILLA SIN ESQUELETO
 * ====================================================
 * Esta es la prueba que cierra la fase 3 del plan. La plantilla es de tipo
 * "Minecraft": NO declara `leveling`, ni `context`, ni `talentVars`, ni
 * `declaradas`, ni datasets. Con ella, la ficha no puede saber nada de otro
 * juego:
 *
 *   - una sola pestana, Equipo;
 *   - ningun panel de rangos (y ninguna escritura de la clave de rango);
 *   - ningun campo de talento ni de rango en el panel del personaje;
 *   - importar un GOOD (que trae talentos y rango siempre) funciona y NO
 *     inventa `talent_*` en la base del personaje.
 *
 * Todo lo que se afirme aqui se afirma contra el vocabulario de OTRO juego a
 * proposito: si la app vuelve a cablear `constellation` o `talent_auto`, esto se
 * pone en rojo.
 */

const GAME_ID = 'minecraft-demo';

const mina: GameTemplate = {
  schemaVersion: '0.1',
  gameId: GAME_ID,
  name: 'Minecraft',
  description: 'Cascos, pecheras y encantamientos. Sin niveles, talentos ni rangos.',
  stats: [
    { id: 'maxHealth', name: 'Max Health', unit: 'flat' },
    { id: 'armor', name: 'Armor', unit: 'flat' },
  ],
  slots: [{ id: 'helmet', name: 'Helmet' }],
  sets: [],
  derived: [{ id: 'ehp', name: 'Effective health', formula: 'base_maxHealth + maxHealth + armor' }],
  objectives: [
    {
      id: 'ehp',
      name: 'Survive physical damage',
      description: 'Vida efectiva con la armadura puesta.',
      kind: 'nonlinear',
      formula: 'ehp',
      monotonic: true,
    },
  ],
  baseProfiles: [{ id: 'player', name: 'Player', base: { maxHealth: 20 } }],
  constrainableStats: ['armor'],
  extensions: {
    inventory: {
      kind: 'inventory',
      catalogUrl: 'https://x.test/items.json',
      rules: {
        format: 'good',
        slots: { helmet: 'helmet' },
        stats: { armor: 'armor' },
        rarities: [1],
        artifactLevelRange: { min: 1, max: 1 },
        itemLevelRange: { min: 1, max: 5 },
        ascensionLevels: [],
        mainStats: {},
        labels: { entry: 'Item', entries: 'Items' },
      },
    },
  },
};

/**
 * Id del optimizador en la URL. Es un uuid a proposito: un id que no lo sea se
 * resuelve contra la copia local del juego, y esta prueba monta el workspace
 * desde el repositorio de optimizadores.
 */
const OPTIMIZER_ID = '33333333-3333-4333-8333-333333333333';

const useMinecraft = (): void => {
  setOptimizerRepository(
    fakeOptimizerRepository({
      getOptimizer: async () => ({
        id: OPTIMIZER_ID,
        name: mina.name,
        gameName: mina.name,
        description: mina.description,
        template: mina,
        sampleItems: [],
        published: true,
      }),
    }),
  );
  setInventoryRepository(fakeInventoryRepository([]));
  setGameRepository(fakeGameRepository().repo);
  setSkillsRepository({ load: async () => ({}), save: async () => undefined });
  setLevelHistoryRepository({
    list: async () => [],
    recordLevel: async () => [],
    removeLevel: async () => [],
    clear: async () => undefined,
  });
  setProfileBaseRepository(fakeProfileBaseRepository());
  setEquipmentRepository(fakeEquipmentRepository());
};

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage() {
    // La hoja solo evalua; aqui no hay nada que responder.
  }
  terminate() {
    // Nada que liberar en el doble.
  }
  constructor() {
    FakeWorker.instances.push(this);
  }
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })),
  );
});

afterEach(() => {
  FakeWorker.instances = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('una plantilla sin esqueleto en la ficha', () => {
  /** La plantilla de prueba es valida para el contrato: si no, no prueba nada. */
  it('la plantilla minima es valida', () => {
    const parsed = GameTemplateSchema.safeParse(mina);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });
  it('solo tiene la pestana de equipo: ni niveles, ni talentos, ni rangos', async () => {
    useMinecraft();

    renderWorkspace(`/optimizer/${OPTIMIZER_ID}/personaje`);

    expect((await screen.findAllByRole('tab')).map((tab) => tab.textContent)).toEqual([
      sheetCopy.tabs.equipment,
    ]);
    expect(screen.queryByRole('tab', { name: sheetCopy.tabs.levels })).toBeNull();
    expect(screen.queryByRole('tab', { name: sheetCopy.tabs.talents })).toBeNull();
    expect(screen.queryByRole('tab', { name: sheetCopy.tabs.ranks })).toBeNull();
  });

  it('no pinta el panel de rangos ni escribe la clave del rango', async () => {
    useMinecraft();
    const guardadas: Record<string, number>[] = [];
    setProfileBaseRepository(
      fakeProfileBaseRepository(undefined, {
        save: async (_gameId, _profileId, base) => {
          guardadas.push({ ...base });
        },
      }),
    );

    renderWorkspace(`/optimizer/${OPTIMIZER_ID}/personaje`);

    await screen.findAllByRole('tab');
    // Sin pestana de rangos no hay panel, ni boton de rango, ni texto de rangos.
    expect(screen.queryByText(sheetCopy.ranks.label)).toBeNull();
    expect(screen.queryByText(sheetCopy.ranks.unavailable)).toBeNull();
    expect(screen.queryByRole('button', { name: 'C1' })).toBeNull();
    expect(guardadas.filter((base) => 'constellation' in base)).toEqual([]);
  });

  it('el panel del personaje no ofrece talentos ni rangos', async () => {
    render(<CharacterPanel template={mina} profile={mina.baseProfiles[0]} onSaveBase={vi.fn()} />);

    // Ni un desplegable: no hay claves que la plantilla declare.
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(screen.queryByText('Constellation')).toBeNull();
    expect(screen.queryByText('Normal attack')).toBeNull();
  });

  it('importar un GOOD no inventa talent_* ni constellation', async () => {
    useMinecraft();
    setImagesRepository({
      get: async () => ({}),
      set: async () => undefined,
      remove: async () => undefined,
      import: async () => 0,
      removeByGame: async () => undefined,
      copy: async () => undefined,
    });
    const guardadas: Record<string, number>[] = [];
    setProfileBaseRepository(
      fakeProfileBaseRepository(undefined, {
        save: async (_gameId, _profileId, base) => {
          guardadas.push({ ...base });
        },
      }),
    );

    render(<ImportPanel template={mina} onImported={vi.fn()} />);

    // GOOD es el formato de otro juego: trae talentos y constelacion siempre.
    const good = {
      format: 'GOOD',
      artifacts: [
        { setKey: 'iron', rarity: 1, level: 1, slotKey: 'helmet', mainStatKey: 'armor' },
      ],
      characters: [
        {
          key: 'player',
          level: 90,
          ascension: 6,
          talent: { auto: 8, skill: 8, burst: 9 },
          constellation: 2,
        },
      ],
    };
    const file = new File([JSON.stringify(good)], 'good.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Inventory file'), { target: { files: [file] } });

    expect(await screen.findByText('Preview')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    await waitFor(() => expect(guardadas).toHaveLength(1));
    const [base] = guardadas;
    // Se guarda la base que el perfil ya tenia, y nada mas.
    expect(base).toEqual({ maxHealth: 20 });
    expect(Object.keys(base).some((key) => key.startsWith('talent_'))).toBe(false);
    expect(base).not.toHaveProperty('constellation');
  });
});
