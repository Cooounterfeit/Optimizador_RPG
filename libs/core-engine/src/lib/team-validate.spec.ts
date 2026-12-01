import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { validateTemplate } from './validate.js';

/**
 * Validacion del equipo (fase 11)
 * ===============================
 * Los tres avisos existen porque cada uno rompe en SILENCIO: el optimizador
 * sigue calculando, pero sin el buff. El Maestro tiene que verlo al guardar.
 */

const base = (extra: Partial<GameTemplate> = {}): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 't',
    name: 'T',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'weapon', name: 'Arma' }],
    sets: [],
    derived: [{ id: 'totalAtk', name: 'ATK total', formula: 'base_atk + atk' }],
    objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'totalAtk' }],
    baseProfiles: [
      { id: 'main', name: 'Main', base: { atk: 100 } },
      { id: 'ally', name: 'Ally', base: { atk: 100 } },
    ],
    constrainableStats: [],
    ...extra,
  }) as unknown as GameTemplate;

const codigos = (t: GameTemplate) => validateTemplate(t).issues.map((i) => i.code);

describe('validacion de equipo', () => {
  it('una plantilla sin equipo no genera avisos de equipo', () => {
    const c = codigos(base());
    expect(c.some((x) => x.startsWith('E_ALIADO') || x.startsWith('W_EQUIPO') || x === 'W_ALIADO_FORMULA')).toBe(
      false,
    );
  });

  it('un aliado que no es un perfil es un ERROR', () => {
    const t = base({
      team: { maxSize: 3, stacking: 'max' },
      allies: [{ profileId: 'noExiste', buffs: [] }],
    } as never);
    expect(codigos(t)).toContain('E_ALIADO_PERFIL');
  });

  it('mas aliados de los que caben es un aviso', () => {
    const t = base({
      team: { maxSize: 1, stacking: 'max' },
      allies: [
        { profileId: 'ally', buffs: [] },
        { profileId: 'main', buffs: [] },
      ],
    } as never);
    expect(codigos(t)).toContain('W_EQUIPO_GRANDE');
  });

  it('una formula de buff con variable inexistente avisa', () => {
    const t = base({
      team: { maxSize: 3, stacking: 'max' },
      allies: [
        {
          profileId: 'ally',
          buffs: [{ id: 'x', label: 'X', target: 'team', formula: 'noExiste * 2', stack: 'sum' }],
        },
      ],
    } as never);
    expect(codigos(t)).toContain('W_ALIADO_FORMULA');
  });

  it('una formula de buff valida no avisa', () => {
    const t = base({
      team: { maxSize: 3, stacking: 'max' },
      allies: [
        {
          profileId: 'ally',
          buffs: [{ id: 'x', label: 'X', target: 'team', formula: '0.24 * totalAtk', stack: 'sum' }],
        },
      ],
    } as never);
    const c = codigos(t);
    expect(c).not.toContain('W_ALIADO_FORMULA');
    expect(c).not.toContain('E_ALIADO_PERFIL');
  });
});
