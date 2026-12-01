import { describe, expect, it } from 'vitest';

import { readPackageFile } from './package-adoption';

/**
 * Un paquete de otro autor se puede leer antes de guardarlo.
 *
 * Lo que se fija aqui es que la vista previa distingue el caso que importa: si
 * el juego declara reglas de inventario o no. Sin ellas el archivo se abre pero
 * no se puede importar ninguna pieza, y quien lo adopta necesita saberlo ANTES
 * de darle a guardar, no al intentar importar su GOOD.
 */

const template = {
  schemaVersion: '0.1',
  gameId: 'outer',
  name: 'Outer',
  description: 'A test game',
  stats: [
    { id: 'atk', name: 'ATK', unit: 'flat' },
    { id: 'critRate', name: 'CRIT', unit: 'percent' },
  ],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [
    {
      id: 'sigil',
      name: 'Sigil',
      tiers: [{ pieces: 2, label: '2pc', effects: { atk: 10 } }],
    },
  ],
  objectives: [
    { id: 'dps', name: 'Damage', formula: 'atk', description: 'Hit', kind: 'linear' },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 100 } }],
  derived: [],
  constrainableStats: [],
};

const pkg = (extra: Record<string, unknown> = {}) => ({
  zenith: '0.1',
  exportedAt: '2026-01-01T00:00:00.000Z',
  template: { ...template, ...extra },
  items: [],
});

describe('readPackageFile', () => {
  it('resume un paquete valido', () => {
    const result = readPackageFile(pkg());

    expect('error' in result).toBe(false);
    if ('error' in result) return;

    expect(result.summary.name).toBe('Outer');
    expect(result.summary.stats).toBe(2);
    expect(result.summary.slots).toBe(1);
    expect(result.summary.sets).toBe(1);
    expect(result.summary.objectives).toBe(1);
    expect(result.summary.profiles).toBe(1);
    expect(result.summary.items).toBe(0);
    // Sin bloque de inventario: se puede abrir, pero no importar un archivo.
    expect(result.summary.declaresInventory).toBe(false);
  });

  it('detecta que el juego declara reglas de inventario', () => {
    const result = readPackageFile(
      pkg({
        extensions: {
          inventory: {
            kind: 'inventory',
            catalogUrl: '/catalog.json',
            rules: {
              format: 'good',
              slots: { weapon: 'weapon' },
              stats: { atk: 'atk' },
              rarities: [5],
              artifactLevelRange: { min: 0, max: 20 },
              itemLevelRange: { min: 1, max: 90 },
            },
          },
        },
      }),
    );

    expect('error' in result).toBe(false);
    if ('error' in result) return;
    expect(result.summary.declaresInventory).toBe(true);
  });

  it('rechaza un archivo que no es de Zenith', () => {
    const result = readPackageFile({ artifacts: [], format: 'GOOD' });

    expect('error' in result).toBe(true);
    if (!('error' in result)) return;
    expect(result.error).toMatch(/Zenith/i);
  });

  it('rechaza un paquete con una plantilla invalida', () => {
    const result = readPackageFile({
      zenith: '0.1',
      exportedAt: '2026-01-01T00:00:00.000Z',
      template: { name: 'sin lo obligatorio' },
      items: [],
    });

    expect('error' in result).toBe(true);
  });

  it('rechaza un paquete sin lista de objetos', () => {
    const result = readPackageFile({
      zenith: '0.1',
      exportedAt: '2026-01-01T00:00:00.000Z',
      template,
    });

    expect('error' in result).toBe(true);
  });
});
