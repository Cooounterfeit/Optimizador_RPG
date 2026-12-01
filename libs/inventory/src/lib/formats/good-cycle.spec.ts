import { describe, expect, it } from 'vitest';

// Relativo, no `@zenith/inventory`: un proyecto no se importa a si mismo a
// traves de su nombre de paquete (`@nx/enforce-module-boundaries`).
import { exportGood, importGood } from './good.js';
import type { InventoryCatalog } from '../catalog.js';
import type { GameTemplate } from '@zenith/shared-types';

/**
 * El ciclo del Consumidor, completo: GOOD entra, GOOD sale
 * =======================================================
 * Es la prueba que cierra la Fase 6 en lo que de verdad importa: que un archivo
 * que entro vuelva a salir equivalente. Y no solo las piezas —los talentos y la
 * constelacion viajan igual, porque son lo que hace posible calcular dano por
 * golpe sin teclear nada.
 */

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'g',
  name: 'Juego',
  description: '',
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'percent' },
  ],
  slots: [
    { id: 'weapon', name: 'Weapon' },
    { id: 'armor', name: 'Armor' },
  ],
  sets: [{ id: 'set-a', name: 'Set A', tiers: [] }],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [
    { id: 'hero', name: 'Hero', base: {} },
    { id: 'mage', name: 'Mage', base: {} },
  ],
  constrainableStats: [],
  extensions: {
    inventory: {
      kind: 'inventory',
      catalogUrl: 'https://x.test/c.json',
      rules: {
        format: 'good',
        weaponSlot: 'weapon',
        slots: { weapon: 'weapon', armor: 'armor' },
        stats: { atk: 'atk', crit: 'crit' },
        rarities: [5],
        artifactLevelRange: { min: 0, max: 20 },
        itemLevelRange: { min: 1, max: 90 },
        ascensionLevels: [],
        mainStats: { atk: { '5': [[0, 100], [20, 300]] } },
        labels: {},
      },
    },
  },
};

const catalog: InventoryCatalog = { entries: [], curves: {} } as unknown as InventoryCatalog;

const archivo = {
  format: 'GOOD',
  source: 'un escaner',
  version: 3,
  artifacts: [
    {
      setKey: 'set-a',
      slotKey: 'armor',
      rarity: 5,
      level: 20,
      mainStatKey: 'atk',
      substats: [{ key: 'crit', value: 12.4 }],
      id: 'scan-1',
      location: 'Hero',
      lock: true,
      totalRolls: 9,
      campoPropioDelEscaner: 'se conserva',
    },
  ],
  weapons: [],
  characters: [
    { key: 'hero', level: 90, ascension: 6, constellation: 4, talent: { auto: 10, skill: 9, burst: 8 } },
    { key: 'mage', level: 80, ascension: 5, constellation: 0, talent: { auto: 6, skill: 8, burst: 8 } },
  ],
};

describe('ciclo GOOD completo', () => {
  const primero = importGood(archivo, plantilla, catalog);

  it('el import trae las dos piezas y los dos personajes', () => {
    expect(primero.items).toHaveLength(1);
    expect(primero.characters).toHaveLength(2);
    expect(primero.characters[0]).toMatchObject({
      key: 'hero',
      constellation: 4,
      talent: { auto: 10, skill: 9, burst: 8 },
    });
  });

  it('el export devuelve piezas y personajes', () => {
    const salida = exportGood(primero.items, plantilla, primero.characters);
    expect(salida.artifacts).toBe(1);
    expect(salida.characters).toBe(2);
    expect(salida.file.characters).toHaveLength(2);
  });

  it('el viaje redondo conserva talentos y constelacion', () => {
    const salida = exportGood(primero.items, plantilla, primero.characters);
    const segundo = importGood(salida.file, plantilla, catalog);

    expect(segundo.characters).toHaveLength(2);
    for (const original of primero.characters) {
      const copia = segundo.characters.find((entry) => entry.key === original.key);
      expect(copia, `personaje ${original.key}`).toBeDefined();
      expect(copia?.constellation).toBe(original.constellation);
      expect(copia?.talent).toEqual(original.talent);
    }
  });

  it('el viaje redondo conserva las piezas', () => {
    const salida = exportGood(primero.items, plantilla, primero.characters);
    const segundo = importGood(salida.file, plantilla, catalog);

    expect(segundo.items).toHaveLength(1);
    expect(segundo.items[0].stats).toEqual(primero.items[0].stats);
    expect(segundo.items[0].mainStatKey).toBe(primero.items[0].mainStatKey);
    expect(segundo.items[0].location).toBe('Hero');
    expect(segundo.items[0].lock).toBe(true);
    expect(segundo.items[0].totalRolls).toBe(9);
    // Y el campo que el contrato no conoce sobrevive.
    expect(segundo.items[0].extra).toEqual({ campoPropioDelEscaner: 'se conserva' });
  });

  it('un personaje sin nada que contar no se exporta como cascaron', () => {
    const salida = exportGood(primero.items, plantilla, [{ key: 'hero' }]);
    // GOOD admite `characters` con solo `key`, pero un archivo lleno de entradas
    // vacias no le sirve a nadie; el export lo normaliza a talento 1.
    expect(salida.file.characters?.[0].talent).toEqual({ auto: 1, skill: 1, burst: 1 });
  });
});
