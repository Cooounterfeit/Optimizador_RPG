import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * Requisitos que no son estadisticas: tipo de arma
 * ===============================================
 * El plan (§1.6) lo da por hecho y por eso no se implemento nada: el motor ya
 * compara todo requisito que no sea un stat contra el perfil base, y cuenta lo
 * descartado en `requirementFiltered`.
 *
 * El caso real: un catalizador que solo sirve a un personaje de catalizador. El
 * perfil declara `catalyst: 1`; el arma declara `requires: { catalyst: 1 }`. Un
 * personaje con espada no puede llevarlo, y el optimizador no debe perder tiempo
 * considerandolo.
 *
 * Que nadie lo hubiera probado es el hueco: si el motor dejara de mirar los
 * requisitos no-stat, todas las demas pruebas seguirian en verde y el
 * optimizador empezaria a recomendar armas imposibles.
 */

const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'weapons',
  name: 'Weapons',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [
    // El perfil dice que tipo de arma puede llevar.
    { id: 'sword', name: 'Sword user', base: { atk: 10, sword: 1 } },
    { id: 'catalyst', name: 'Catalyst user', base: { atk: 10, catalyst: 1 } },
  ],
  constrainableStats: [],
});

const armas = (): Item[] => [
  // La espada da mas ataque, pero solo la puede llevar el de espada.
  { id: 'greatsword', slot: 'weapon', setId: null, name: 'Great', level: 1, stats: { atk: 100 }, requires: { sword: 1 } },
  { id: 'tome', slot: 'weapon', setId: null, name: 'Tome', level: 1, stats: { atk: 20 }, requires: { catalyst: 1 } },
  // Una sin requisitos: la puede llevar cualquiera.
  { id: 'plain', slot: 'weapon', setId: null, name: 'Plain', level: 1, stats: { atk: 5 } },
];

const correr = (profileId: string) =>
  solve({
    template: plantilla(),
    items: armas(),
    profileId,
    objectiveId: 'o',
    constraints: [],
    topN: 1,
  });

describe('el tipo de arma se respeta', () => {
  it('el de espada elige la espada, que da mas', () => {
    const r = correr('sword');
    expect(r.builds[0].itemIds).toEqual(['greatsword']);
  });

  it('el de catalizador NO puede llevar la espada', () => {
    // Si el motor ignorara el requisito, elegiria la espada (100 > 20).
    const r = correr('catalyst');
    expect(r.builds[0].itemIds).toEqual(['tome']);
  });

  it('lo descartado se cuenta, no desaparece en silencio', () => {
    // Dos armas descartadas para el de catalizador: la espada y... ninguna mas,
    // porque `plain` no exige nada. El numero tiene que ser 1, no 0.
    const r = correr('catalyst');
    expect(r.stats.requirementFiltered).toBe(1);
  });

  it('una pieza sin requisitos la lleva cualquiera', () => {
    const sinRequisitos: Item[] = [
      { id: 'solo', slot: 'weapon', setId: null, name: 'Solo', level: 1, stats: { atk: 5 } },
    ];
    const r = solve({
      template: plantilla(),
      items: sinRequisitos,
      profileId: 'sword',
      objectiveId: 'o',
      constraints: [],
      topN: 1,
    });
    expect(r.stats.requirementFiltered).toBe(0);
    expect(r.builds[0].itemIds).toEqual(['solo']);
  });
});
