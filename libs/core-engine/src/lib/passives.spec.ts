import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * Pasivas de pieza
 * ================
 * Un arma no solo suma estadisticas: su pasiva cambia el dano bajo una
 * condicion. Lo que se fija aqui:
 *
 *  - una pasiva sin condicion se aplica siempre;
 *  - una condicionada solo cuando su interruptor esta encendido;
 *  - la dominancia NO tira un arma por tener los mismos stats que otra si sus
 *    pasivas difieren (es el fallo que haria inutil todo esto);
 *  - un condicional no declarado no silencia la pasiva (sumar de mas se ve;
 *    restar en silencio no).
 */

const plantilla = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'pasivas',
    name: 'Pasivas',
    description: '',
    stats: [
      { id: 'atk', name: 'ATK', unit: 'flat' },
      { id: 'dmg', name: 'DMG', unit: 'percent' },
    ],
    slots: [{ id: 'arma', name: 'Arma' }],
    sets: [],
    derived: [],
    objectives: [
      { id: 'o', name: 'O', description: '', kind: 'linear', formula: 'atk * (1 + dmg / 100)' },
    ],
    baseProfiles: [{ id: 'p', name: 'P', base: { atk: 100, dmg: 0 } }],
    constrainableStats: [],
    context: {
      values: {},
      conditionals: { encendido: { label: 'Encendido', default: 0 } },
    },
  }) as unknown as GameTemplate;

const arma = (id: string, stats: Record<string, number>, passives?: Item['passives']): Item =>
  ({
    id,
    slot: 'arma',
    setId: null,
    name: id,
    level: 1,
    stats,
    ...(passives ? { passives } : {}),
  }) as Item;

const correr = (items: Item[], context?: Record<string, number>) =>
  solve({
    template: plantilla(),
    items,
    profileId: 'p',
    objectiveId: 'o',
    constraints: [],
    topN: 1,
    ...(context ? { context } : {}),
  } as never) as never as { builds: { score: number; itemIds: string[] }[] };

describe('pasivas de pieza', () => {
  it('una pasiva sin condicion se aplica siempre', () => {
    const sin = correr([arma('a', { atk: 10 })]);
    const con = correr([arma('a', { atk: 10 }, [{ statId: 'dmg', value: 50 }])]);

    // 110 * 1.0 = 110 contra 110 * 1.5 = 165
    expect(sin.builds[0].score).toBeCloseTo(10, 6);
    expect(con.builds[0].score).toBeCloseTo(15, 6);
  });

  it('una pasiva condicionada solo cuenta con el interruptor encendido', () => {
    const item = arma('a', { atk: 10 }, [{ cond: 'encendido', statId: 'dmg', value: 50 }]);

    expect(correr([item], { encendido: 0 }).builds[0].score).toBeCloseTo(10, 6);
    expect(correr([item], { encendido: 1 }).builds[0].score).toBeCloseTo(15, 6);
  });

  it('sin contexto, la condicionada usa el defecto (apagada)', () => {
    const item = arma('a', { atk: 10 }, [{ cond: 'encendido', statId: 'dmg', value: 50 }]);
    expect(correr([item]).builds[0].score).toBeCloseTo(10, 6);
  });

  it('un condicional no declarado NO silencia la pasiva', () => {
    // Se suma de mas, que es visible; restar en silencio escondería un bono que
    // el jugador cree tener.
    const item = arma('a', { atk: 10 }, [{ cond: 'noExiste', statId: 'dmg', value: 50 }]);
    expect(correr([item]).builds[0].score).toBeCloseTo(15, 6);
  });

  it('la dominancia NO tira un arma con los mismos stats y pasiva distinta', () => {
    /*
     * Este es el fallo que haria inutil todo lo demas: dos armas con el mismo
     * `stats` pero pasivas distintas tienen que sobrevivir las dos. Si la clave
     * de dominancia no incluyera la pasiva, la segunda se descartaria y el
     * optimo podria quedarse fuera.
     */
    const items = [
      arma('sin', { atk: 100 }),
      arma('con', { atk: 100 }, [{ statId: 'dmg', value: 50 }]),
    ];
    const r = correr(items);

    expect(r.builds[0].itemIds[0]).toBe('con');
    expect(r.builds[0].score).toBeCloseTo(150, 6);
  });

  it('la pasiva solo puede mejorar, nunca empeorar', () => {
    const items = [arma('a', { atk: 50 }), arma('a', { atk: 50 }, [{ statId: 'dmg', value: 20 }])];
    const apagado = correr(items, { encendido: 0 }).builds[0].score;
    const encendido = correr(items, { encendido: 1 }).builds[0].score;

    expect(encendido).toBeGreaterThanOrEqual(apagado);
  });

  it('una pasiva negativa si puede empeorar (Rust reduce el cargado)', () => {
    // No es un fallo: es la unica forma de modelar un bono con penalizacion.
    const items = [arma('neg', { atk: 100 }, [{ statId: 'dmg', value: -50 }])];
    expect(correr(items).builds[0].score).toBeCloseTo(50, 6);
  });
});
