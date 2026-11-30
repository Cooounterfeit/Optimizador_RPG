import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import type { InventoryCatalog } from '../catalog.js';
import { clampTalent, exportGood, importGood, TALENT_LIMITS } from './good.js';

/**
 * GOOD en las dos direcciones
 * ===========================
 * Lo que estas pruebas tienen que demostrar es que el ciclo CIERRA: importar,
 * exportar y volver a importar tiene que dar el mismo inventario. Importar sin
 * poder exportar seria un sumidero, y exportar perdiendo campos convertiria el
 * archivo de vuelta en uno distinto del que el usuario trajo.
 */

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test Game',
  description: '',
  stats: [
    { id: 'hp', name: 'HP', unit: 'flat' },
    { id: 'hp_', name: 'HP %', unit: 'percent' },
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'critRate_', name: 'Crit Rate', unit: 'percent' },
  ],
  slots: [
    { id: 'weapon', name: 'Weapon' },
    { id: 'flower', name: 'Flower' },
  ],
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
        slots: { flower: 'flower', weapon: 'weapon' },
        stats: { hp: 'hp', hp_: 'hp_', atk: 'atk', critRate_: 'critRate_' },
        rarities: [5],
        artifactLevelRange: { min: 0, max: 20 },
        itemLevelRange: { min: 1, max: 90 },
        ascensionLevels: [],
        mainStats: { hp: { '5': [[0, 717], [20, 4780]] } },
        labels: {},
      },
    },
  },
};

const catalogo: InventoryCatalog = {
  entries: [],
  curves: {},
} as unknown as InventoryCatalog;

const goodDeEjemplo = {
  format: 'GOOD',
  source: 'Amenoma Kageuchi',
  version: 3,
  artifacts: [
    {
      setKey: 'ember',
      slotKey: 'flower',
      rarity: 5,
      level: 20,
      mainStatKey: 'hp',
      substats: [
        { key: 'atk', value: 18 },
        { key: 'critRate_', value: 7.8 },
      ],
      id: 'scanner-1',
      location: 'Hero',
      lock: true,
      totalRolls: 9,
      unactivatedSubstats: [{ key: 'hp_', value: 4.1 }],
      // Campo propio del scanner, que el contrato no conoce.
      astralMark: true,
    },
  ],
  weapons: [],
  characters: [
    { key: 'Hero', level: 90, ascension: 6, constellation: 2, talent: { auto: 9, skill: 10, burst: 8 } },
  ],
};

describe('importGood: campos completos', () => {
  const result = importGood(goodDeEjemplo, plantilla, catalogo);

  it('conserva el stat principal por separado de las subestadisticas', () => {
    const item = result.items[0];
    expect(item.mainStatKey).toBe('hp');
    expect(item.sourceSubstats).toEqual([
      { key: 'atk', value: 18 },
      { key: 'critRate_', value: 7.8 },
    ]);
    // Y el total sigue plano para el motor.
    expect(item.stats.hp).toBe(4780);
  });

  it('conserva location, lock, tiradas y subestadisticas sin activar', () => {
    expect(result.items[0]).toMatchObject({
      location: 'Hero',
      lock: true,
      totalRolls: 9,
      unactivatedSubstats: [{ key: 'hp_', value: 4.1 }],
    });
  });

  it('guarda en `extra` los campos que el contrato no conoce', () => {
    expect(result.items[0].extra).toEqual({ astralMark: true });
  });

  it('devuelve los personajes, que es lo que habilita el dano por golpe', () => {
    expect(result.characters).toHaveLength(1);
    expect(result.characters[0]).toMatchObject({
      key: 'Hero',
      constellation: 2,
      talent: { auto: 9, skill: 10, burst: 8 },
    });
  });

  it('acepta versiones 1, 2 y 3 del formato', () => {
    for (const version of [1, 2, 3]) {
      const r = importGood({ ...goodDeEjemplo, version }, plantilla, catalogo);
      expect(r.items).toHaveLength(1);
    }
  });

  it('sin bloque characters devuelve una lista vacia, no falla', () => {
    const r = importGood({ format: 'GOOD', artifacts: [] }, plantilla, catalogo);
    expect(r.characters).toEqual([]);
  });
});

describe('exportGood', () => {
  it('devuelve la pieza a GOOD con el principal y las subestadisticas separados', () => {
    const imported = importGood(goodDeEjemplo, plantilla, catalogo);
    const exported = exportGood(imported.items, plantilla, imported.characters);

    expect(exported.artifacts).toBe(1);
    const artifact = exported.file.artifacts?.[0];
    expect(artifact).toMatchObject({
      setKey: 'ember',
      slotKey: 'flower',
      rarity: 5,
      level: 20,
      mainStatKey: 'hp',
      location: 'Hero',
      lock: true,
      totalRolls: 9,
    });
    expect(artifact?.substats).toEqual([
      { key: 'atk', value: 18 },
      { key: 'critRate_', value: 7.8 },
    ]);
  });

  it('devuelve los campos que el contrato no conoce', () => {
    const imported = importGood(goodDeEjemplo, plantilla, catalogo);
    const exported = exportGood(imported.items, plantilla);
    expect(exported.file.artifacts?.[0]).toMatchObject({ astralMark: true });
  });

  it('el ciclo completo da el mismo inventario', () => {
    const primero = importGood(goodDeEjemplo, plantilla, catalogo);
    const exportado = exportGood(primero.items, plantilla, primero.characters);
    const segundo = importGood(exportado.file, plantilla, catalogo);

    expect(segundo.items).toHaveLength(primero.items.length);
    // Lo que importa para el motor: los mismos stats tras el viaje redondo.
    expect(segundo.items[0].stats).toEqual(primero.items[0].stats);
    expect(segundo.items[0].slot).toEqual(primero.items[0].slot);
    expect(segundo.items[0].mainStatKey).toEqual(primero.items[0].mainStatKey);
    expect(segundo.characters[0].talent).toEqual(primero.characters[0].talent);
  });

  it('una pieza creada a mano se exporta con el principal deducido', () => {
    // Sin `mainStatKey`, se elige el stat de mayor valor: es lo unico deducible
    // de un `stats` plano, y queda declarado como aproximacion.
    const hecho: Item = {
      id: 'm1',
      slot: 'flower',
      setId: 'ember',
      name: 'Hecha a mano',
      stats: { hp: 4780, atk: 18 },
    };
    const r = exportGood([hecho], plantilla);
    const artifact = r.file.artifacts?.[0];
    expect(artifact?.mainStatKey).toBe('hp');
    expect(artifact?.substats).toEqual([{ key: 'atk', value: 18 }]);
  });

  it('las armas salen como armas, no como artefactos', () => {
    const arma: Item = {
      id: 'w1',
      slot: 'weapon',
      setId: null,
      name: 'Wolf Gravestone · Lv. 90',
      level: 90,
      stats: { atk: 608 },
      refinement: 3,
      extra: { key: 'WolfGravestone' },
    };
    const r = exportGood([arma], plantilla);
    expect(r.file.artifacts).toHaveLength(0);
    expect(r.file.weapons).toHaveLength(1);
    expect(r.file.weapons?.[0]).toMatchObject({
      key: 'WolfGravestone',
      level: 90,
      refinement: 3,
    });
  });

  it('declara el formato y la version para que otro lector lo acepte', () => {
    const r = exportGood([], plantilla);
    expect(r.file.format).toBe('GOOD');
    expect(r.file.version).toBe(3);
    expect(r.file.source).toContain('Zenith Optimizer');
  });
});

describe('clampTalent', () => {
  it('recorta al tope de la ascension', () => {
    // Con ascension 6 el tope es 10; un save que diga 13 se recorta.
    expect(clampTalent(13, 6)).toBe(10);
    expect(clampTalent(5, 0)).toBe(1);
    expect(clampTalent(4, 3)).toBe(4);
  });

  it('nunca baja de 1', () => {
    expect(clampTalent(0, 6)).toBe(1);
    expect(clampTalent(-5, 6)).toBe(1);
  });

  it('una ascension fuera de tabla usa el tope mas alto', () => {
    expect(clampTalent(10, 99)).toBe(10);
  });

  it('la tabla cubre todas las ascensiones, de la 0 a la 6 y mas alla', () => {
    // Ocho entradas: las ascensiones 0..6 mas una de respaldo. Una plantilla
    // puede declarar mas de las que esta tabla conoce; el respaldo cubre eso.
    expect(TALENT_LIMITS).toHaveLength(8);
    expect(TALENT_LIMITS[0]).toBe(1);
    expect(TALENT_LIMITS.at(-1)).toBe(10);
  });
});
