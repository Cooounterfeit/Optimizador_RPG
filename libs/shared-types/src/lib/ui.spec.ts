import { describe, expect, it } from 'vitest';

import { UiSchema, GameTemplateSchema } from './game-template';
import { uiDefaults } from './ui';

describe('contrato ui', () => {
  it('acepta una plantilla sin bloque ui', () => {
    expect(UiSchema.safeParse({}).success).toBe(true);
    expect(GameTemplateSchema.shape.ui.safeParse(undefined).success).toBe(true);
  });

  it('acepta vistas con su contexto', () => {
    const r = UiSchema.safeParse({
      views: [{ id: 'crit', label: 'CRIT', group: 'crit', context: { crit_mode: 1 } }],
    });
    expect(r.success).toBe(true);
  });

  it('rechaza un layout desconocido', () => {
    const r = UiSchema.safeParse({ layout: { default: 'mosaico' } });
    expect(r.success).toBe(false);
  });

  it('rechaza vistas sin id ni label', () => {
    expect(UiSchema.safeParse({ views: [{ id: '', label: 'x' }] }).success).toBe(false);
    expect(UiSchema.safeParse({ views: [{ id: 'x', label: '' }] }).success).toBe(false);
  });

  it('uiDefaults aplica la regla automatica por numero de ranuras', () => {
    expect(uiDefaults(undefined, 6).layout).toBe('cards');
    expect(uiDefaults(undefined, 10).layout).toBe('compact');
    expect(uiDefaults(undefined, 20).layout).toBe('grid');
  });

  it('respeta el layout declarado y no ofrece los no permitidos', () => {
    const ui = { layout: { default: 'compact' as const, allowed: ['compact', 'grid'] as const } };
    expect(uiDefaults(ui, 6).layout).toBe('compact');
    expect(uiDefaults(ui, 6).allowed).toEqual(['compact', 'grid']);
  });

  it('si la plantilla declara default fuera de allowed, cae a la regla', () => {
    const ui = { layout: { default: 'cards' as const, allowed: ['compact'] as const } };
    expect(uiDefaults(ui, 6).layout).toBe('compact');
  });
});
