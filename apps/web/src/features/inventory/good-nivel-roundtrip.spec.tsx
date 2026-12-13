import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearInventoryCatalogCache, type InventoryCatalog } from '@zenith/inventory';
import type { GameTemplate, Item } from '@zenith/shared-types';

import { ExportGoodButton } from './ExportGoodButton';
import { ImportPanel } from './ImportPanel';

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
 * IDA Y VUELTA DEL NIVEL DEL PERSONAJE: IMPORTAR Y EXPORTAR USAN LA MISMA CLAVE.
 *
 * EL PROBLEMA
 * -----------
 * El importador escribe el nivel del GOOD en `template.leveling.levelKey` (el
 * nombre que declara la plantilla) y el exportador lo leia de `base['level']` a
 * pelo. Con una plantilla que llama `nivel` a esa clave, el archivo entraba con
 * nivel 90, se guardaba como `nivel: 90` y salia con `level: undefined` —que
 * GOOD escribe como 1—: el jugador veia su personaje de vuelta a nivel 1 solo
 * por exportar.
 *
 * Lo que se prueba aqui es la SIMETRIA, no cada lado por separado: se importa de
 * verdad con `ImportPanel` y se exporta de verdad con `ExportGoodButton`.
 */

const memorias = vi.hoisted(() => ({
  perfiles: {} as Record<string, Record<string, number>>,
  items: new Map<string, unknown>(),
  equipos: {} as Record<string, Record<string, string>>,
  descargas: [] as { name: string; data: unknown }[],
}));

vi.mock('@zenith/data-access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@zenith/data-access')>()),
  downloadJson: (name: string, data: unknown) => {
    memorias.descargas.push({ name, data });
  },
}));

/**
 * Repositorios en memoria. Se sustituyen EN BLOQUE: lo que se mide es el
 * acuerdo entre las dos pantallas, no el almacenamiento.
 */
vi.mock('../game/repositories', () => ({
  getProfileBaseRepository: () => ({
    get: async (_gameId: string, profileId: string) => memorias.perfiles[profileId],
    list: async () => memorias.perfiles,
    save: async (_gameId: string, profileId: string, base: Record<string, number>) => {
      memorias.perfiles[profileId] = base;
    },
    removeProfile: async () => undefined,
    removeByGame: async () => undefined,
  }),
  getEquipmentRepository: () => ({
    get: async (_gameId: string, profileId: string) => ({ slots: memorias.equipos[profileId] ?? {} }),
    list: async () => ({}),
    save: async (_gameId: string, profileId: string, slots: Record<string, string>) => {
      memorias.equipos[profileId] = slots;
    },
    removeProfile: async () => undefined,
    removeByGame: async () => undefined,
  }),
  getInventoryRepository: () => ({
    addItem: async (item: { id: string }) => memorias.items.set(item.id, item),
    addMany: async (listos: { id: string }[]) => {
      for (const item of listos) memorias.items.set(item.id, item);
    },
    getAll: async () => [...memorias.items.values()],
    getById: async (id: string) => memorias.items.get(id),
    updateItem: async (item: { id: string }) => memorias.items.set(item.id, item),
    removeItem: async (id: string) => memorias.items.delete(id),
    removeMany: async (ids: string[]) => {
      for (const id of ids) memorias.items.delete(id);
    },
    removeByGame: async () => memorias.items.clear(),
    searchItems: async () => [],
  }),
  getGameRepository: () => ({
    get: async () => undefined,
    list: async () => [],
    save: async () => undefined,
    remove: async () => undefined,
  }),
  getImagesRepository: () => ({
    get: async () => ({}),
    set: async () => undefined,
    remove: async () => undefined,
    import: async () => 0,
    removeByGame: async () => undefined,
    copy: async () => undefined,
  }),
  getDatasetRepository: () => ({
    get: async () => undefined,
    save: async () => undefined,
    remove: async () => undefined,
  }),
}));

const catalog: InventoryCatalog = {
  kind: 'inventory',
  entries: [
    {
      key: 'sable',
      name: 'Sable',
      rarity: 5,
      type: 'sword',
      slot: 'weapon',
      maxLevel: 90,
      stats: { weaponAtk: { base: 46, curve: 'growth', ascension: [0, 12, 24, 36, 48, 60, 72] } },
    },
  ],
  curves: { '1': { growth: 1 }, '90': { growth: 2.5 } },
};

/** La plantilla del caso: llama `nivel` a la clave del nivel. */
const plantilla = (levelKey?: string): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'juego-de-niveles',
    name: 'Juego de niveles',
    description: '',
    stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
    slots: [
      { id: 'weapon', name: 'Weapon' },
      { id: 'flower', name: 'Flower' },
    ],
    sets: [],
    derived: [],
    objectives: [{ id: 'score', name: 'Score', description: '', kind: 'linear', formula: 'atk' }],
    baseProfiles: [
      {
        id: 'hero',
        name: 'Hero',
        /**
         * `constellation` SI se declara: es lo que hace que el GOOD pueda
         * guardarla y devolverla (fase 3: solo se escribe lo que el perfil
         * declara). Los talentos, en cambio, no se declaran a proposito: el GOOD
         * los trae y el import NO debe inventarlos.
         */
        base: { atk: 100, constellation: 0, ...(levelKey ? { [levelKey]: 1 } : {}) },
      },
    ],
    constrainableStats: [],
    ...(levelKey
      ? { leveling: { levelKey, min: 1, max: 90, growth: {} } }
      : {}),
    extensions: {
      inventory: {
        kind: 'inventory',
        catalogUrl: '/test-catalog.json',
        rules: {
          format: 'good',
          weaponSlot: 'weapon',
          slots: { flower: 'flower' },
          stats: { atk: 'atk' },
          rarities: [5],
          artifactLevelRange: { min: 0, max: 20 },
          itemLevelRange: { min: 1, max: 90 },
          ascensionLevels: [],
          mainStats: {},
          labels: {},
        },
      },
    },
  }) as unknown as GameTemplate;

const good = {
  format: 'GOOD',
  artifacts: [
    {
      setKey: 'astral-core',
      rarity: 5,
      level: 20,
      slotKey: 'flower',
      mainStatKey: 'atk',
      substats: [],
    },
  ],
  weapons: [{ key: 'sable', level: 90 }],
  characters: [{ key: 'hero', level: 90, ascension: 1, constellation: 2, talent: { auto: 8, skill: 8, burst: 8 } }],
};

const subir = (data: unknown) => {
  const file = new File([JSON.stringify(data)], 'inventory.json', { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('Inventory file'), { target: { files: [file] } });
};

/** Importa el GOOD y devuelve las piezas que quedaron guardadas. */
const importar = async (template: GameTemplate): Promise<Item[]> => {
  const vista = render(<ImportPanel template={template} onImported={() => undefined} />);
  subir(good);
  await screen.findByText('Preview');
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
  await waitFor(() => expect(memorias.perfiles['hero']).toBeDefined());
  vista.unmount();
  return [...memorias.items.values()] as Item[];
};

/** Exporta y devuelve el personaje tal como sale en el archivo. */
const exportar = async (
  template: GameTemplate,
  items: Item[],
): Promise<{ level?: number; constellation?: number } | undefined> => {
  const vista = render(<ExportGoodButton template={template} items={items} />);
  fireEvent.click(screen.getByRole('button', { name: 'Export as GOOD' }));
  await waitFor(() => expect(memorias.descargas).toHaveLength(1));
  vista.unmount();
  const file = memorias.descargas[0].data as { characters: { level?: number; constellation?: number }[] };
  return file.characters[0];
};

describe('GOOD: ida y vuelta del nivel con la clave que declara la plantilla', () => {
  beforeEach(() => {
    memorias.perfiles = {};
    memorias.items = new Map();
    memorias.equipos = {};
    memorias.descargas = [];
    clearInventoryCatalogCache();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => catalog })),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('con `levelKey: nivel`, el nivel 90 sobrevive al viaje redondo', async () => {
    /**
     * Rojo antes del arreglo: el import guardaba `nivel: 90` y el export leia
     * `base['level']`, asi que el archivo salia con el nivel por defecto (1).
     */
    const template = plantilla('nivel');
    const items = await importar(template);
    expect(memorias.perfiles['hero']['nivel'], 'el import guarda el nivel en su clave').toBe(90);
    /**
     * El GOOD trae talentos, pero este perfil no los declara: no se escriben.
     * Solo entra lo que la plantilla dice que el personaje tiene.
     */
    expect(
      Object.keys(memorias.perfiles['hero']).filter((key) => key.startsWith('talent_')),
    ).toEqual([]);

    const personaje = await exportar(template, items);
    expect(personaje?.level, 'y el export lo lee de la misma clave').toBe(90);
    /** La constelacion nunca dependio de la clave de nivel: sigue saliendo. */
    expect(personaje?.constellation).toBe(2);
  });

  it('sin `leveling`, el export sigue leyendo `level`, como siempre', async () => {
    /**
     * Compatibilidad: una plantilla sin bloque `leveling` no declara clave de
     * nivel, y hasta hoy el export leia `base.level`. Ese comportamiento no
     * puede cambiar.
     */
    memorias.perfiles = { hero: { level: 87, constellation: 1 } };
    const pieza: Item = { id: 'w1', slot: 'weapon', setId: null, name: 'Sable', level: 90, stats: { atk: 10 } };
    const personaje = await exportar(plantilla(undefined), [pieza]);
    expect(personaje?.level).toBe(87);
    expect(personaje?.constellation).toBe(1);
  });
});
