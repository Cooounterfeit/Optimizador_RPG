import { describe, expect, it } from 'vitest';

import { DatasetRefSchema, DatasetRefsSchema } from './datasets.js';
import { GameTemplateSchema } from './game-template.js';

const minimalTemplate = () => ({
  schemaVersion: '0.1',
  gameId: 'demo',
  name: 'Demo',
  description: 'Plantilla minima',
  stats: [{ id: 'atk', name: 'Ataque', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Arma' }],
  sets: [],
  derived: [],
  objectives: [
    {
      id: 'dano',
      name: 'Dano',
      description: 'Dano total',
      kind: 'linear',
      formula: 'atk',
    },
  ],
  baseProfiles: [{ id: 'base', name: 'Base', base: { atk: 10 } }],
  constrainableStats: ['atk'],
});

describe('DatasetRefSchema', () => {
  it('acepta un ref con kind, url y version', () => {
    const ref = { kind: 'codex', url: '/datasets/demo/codex.en.json', version: '1.0.0' };
    expect(DatasetRefSchema.safeParse(ref).success).toBe(true);
  });

  it('rechaza un ref sin url', () => {
    const result = DatasetRefSchema.safeParse({ kind: 'codex', version: '1.0.0' });
    expect(result.success).toBe(false);
  });

  it('rechaza un ref con url vacia', () => {
    expect(
      DatasetRefSchema.safeParse({ kind: 'codex', url: '', version: '1.0.0' }).success,
    ).toBe(false);
  });

  it('acepta sha256 y required opcionales', () => {
    const result = DatasetRefSchema.safeParse({
      kind: 'codex',
      url: '/c.json',
      version: '1',
      sha256: 'abc123',
      required: true,
    });
    expect(result.success).toBe(true);
  });
});

describe('DatasetRefsSchema', () => {
  it('valida un mapa por id y guarda el id elegido por el autor', () => {
    const parsed = DatasetRefsSchema.safeParse({
      codex: { kind: 'codex', url: '/codex.json', version: '1' },
      strings: { kind: 'locale', url: '/en.json', version: '1' },
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(Object.keys(parsed.data)).toEqual(['codex', 'strings']);
  });
});

describe('GameTemplateSchema con datasets y scope', () => {
  /**
   * La regresion que importa: `games.repo` valida con este esquema antes de
   * escribir, y zod descarta lo que no declara. Si `datasets` no estuviera
   * declarado, el puntero desapareceria al guardar SIN error.
   */
  it('conserva `datasets` al parsear la plantilla (no lo descarta)', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      datasets: { codex: { kind: 'codex', url: '/codex.json', version: '1' } },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.datasets?.codex?.url).toBe('/codex.json');
    }
  });

  it('una plantilla sin datasets ni scope sigue siendo valida', () => {
    expect(GameTemplateSchema.safeParse(minimalTemplate()).success).toBe(true);
  });

  it('rechaza un dataset mal formado en vez de descartarlo', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      datasets: { codex: { kind: 'codex', version: '1' } },
    });
    expect(result.success).toBe(false);
  });

  it('conserva el `scope` de un objetivo al parsear la plantilla', () => {
    const base = minimalTemplate();
    const result = GameTemplateSchema.safeParse({
      ...base,
      objectives: [{ ...base.objectives[0], scope: { profiles: ['furina'] } }],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.objectives[0]?.scope?.profiles).toEqual(['furina']);
    }
  });

  it('un objetivo sin scope queda global (scope indefinido)', () => {
    const result = GameTemplateSchema.safeParse(minimalTemplate());
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.objectives[0]?.scope).toBeUndefined();
  });
});
