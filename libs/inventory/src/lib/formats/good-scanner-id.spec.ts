import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import type { InventoryCatalog } from '../catalog.js';
import { exportGood, importGood } from './good.js';

/**
 * Que `id` de GOOD se conserva y cual no
 * ======================================
 * Lo pide el plan (§2.3) y lo hace el proyecto de referencia: el `id` de un
 * *scanner* ajeno no se conserva.
 *
 * Por que importa: el `id` es la clave con la que se reconoce una pieza ya
 * importada. Un scanner genera ids en otro espacio de nombres —a veces
 * aleatorios, a veces reutilizados entre archivos— y conservarlos hace que el
 * segundo import DUPLIQUE el inventario en vez de actualizarlo.
 *
 * La regla NO puede ser "acepto el nombre del juego de referencia": nuestra
 * propia salida firma `<juego> (Zenith Optimizer)`, y una lista de nombres
 * descartaria los ids de nuestros exports. Se acepta de quien tenga un espacio
 * de nombres estable: un optimizador. Hay una prueba justo de eso.
 */

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test Game',
  description: '',
  stats: [
    { id: 'hp', name: 'HP', unit: 'flat' },
    { id: 'atk', name: 'Attack', unit: 'flat' },
  ],
  slots: [{ id: 'slot-a', name: 'Slot A' }],
  sets: [{ id: 'ember', name: 'Ember', tiers: [] }],
  derived: [],
  objectives: [{ id: 'dps', name: 'Dps', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
  constrainableStats: [],
  extensions: {
    inventory: {
      kind: 'inventory',
      catalogUrl: 'https://example.test/catalog.json',
      rules: {
        format: 'good',
        weaponSlot: 'weapon',
        slots: { 'slot-a': 'slot-a', weapon: 'weapon' },
        stats: { hp: 'hp', atk: 'atk' },
        rarities: [5],
        artifactLevelRange: { min: 0, max: 20 },
        itemLevelRange: { min: 1, max: 90 },
        ascensionLevels: [],
        mainStats: { hp: { '5': [[0, 100], [20, 900]] } },
        labels: {},
      },
    },
  },
};

const catalogo = { entries: [], curves: {} } as unknown as InventoryCatalog;

const archivo = (source: string | undefined) => ({
  format: 'GOOD',
  ...(source === undefined ? {} : { source }),
  version: 3,
  artifacts: [
    {
      setKey: 'ember',
      rarity: 5,
      level: 20,
      slotKey: 'slot-a',
      mainStatKey: 'hp',
      substats: [{ key: 'atk', value: 10 }],
      id: 'pieza-1',
    },
  ],
  weapons: [],
  characters: [],
});

const ids = (source: string | undefined) =>
  importGood(archivo(source), plantilla, catalogo).items.map((i) => i.id);

describe('ids de GOOD segun quien lo escribio', () => {
  it('un id de un optimizador se conserva', () => {
    expect(ids('Some Optimizer')).toEqual(['pieza-1']);
  });

  it('un id de SALIDA PROPIA se conserva', () => {
    // Nuestro export firma `<juego> (Zenith Optimizer)`. Si esto fallara, el
    // ida y vuelta de un archivo propio perderia los ids a cada vuelta.
    expect(ids('Test Game (Zenith Optimizer)')).toEqual(['pieza-1']);
  });

  it('un id de un scanner ajeno se DESCARTA', () => {
    const propios = ids('otro-scanner');
    expect(propios).toHaveLength(1);
    expect(propios[0]).not.toBe('pieza-1');
  });

  it('sin `source` se conserva: es lo probable en un GOOD escrito a mano', () => {
    expect(ids(undefined)).toEqual(['pieza-1']);
  });

  it('el id descartado es estable entre importaciones', () => {
    /**
     * Un id aleatorio por importacion tampoco vale: cada import crearia piezas
     * nuevas. Tiene que salir de algo que el archivo SI define —la posicion—,
     * para que dos lecturas del mismo archivo den lo mismo.
     */
    expect(ids('otro-scanner')).toEqual(ids('otro-scanner'));
  });

  it('un inventario de scanner ajeno NO se duplica al reimportar su export', () => {
    /**
     * El ciclo que el usuario hace de verdad: importa el GOOD de su scanner,
     * lo exporta desde Zenith y lo vuelve a importar. Si el id sintetico se
     * exportara como si fuera propio, la segunda lectura crearia una pieza
     * nueva y el inventario se duplicaria a cada vuelta.
     */
    const primero = importGood(archivo('otro-scanner'), plantilla, catalogo);
    const exportado = exportGood(primero.items, plantilla, [], {});
    const segundo = importGood(exportado.file, plantilla, catalogo);

    expect(segundo.items.map((i) => i.id)).toEqual(primero.items.map((i) => i.id));
  });

  it('un GOOD propio conserva sus ids en el ciclo completo', () => {
    // La otra cara: lo que SI es nuestro no debe perder nada.
    const primero = importGood(archivo('Test Game (Zenith Optimizer)'), plantilla, catalogo);
    const exportado = exportGood(primero.items, plantilla, [], {});
    const segundo = importGood(exportado.file, plantilla, catalogo);

    expect(segundo.items.map((i) => i.id)).toEqual(['pieza-1']);
  });
});
