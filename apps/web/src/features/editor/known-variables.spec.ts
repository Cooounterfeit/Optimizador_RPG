import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { knownVariables } from './known-variables';
import { buildSkeleton } from './skeleton';

/**
 * La lista de nombres validos es la unica respuesta a "¿esta variable existe?"
 * cuando el autor escribe una formula. Si miente por defecto, deja pasar
 * formulas rotas; si miente por exceso, rechaza formulas correctas. Las dos
 * cosas se notan tarde, al optimizar.
 */
describe('knownVariables', () => {
  const base: GameTemplate = {
    ...buildSkeleton({ name: 'J' }, 'x'),
    stats: [
      { id: 'atk', name: 'Attack', unit: 'flat' },
      { id: 'crit', name: 'Crit', unit: 'percent' },
    ],
    slots: [{ id: 'weapon', name: 'Weapon' }],
    derived: [{ id: 'totalAtk', name: 'Total', formula: 'base_atk + atk' }],
    objectives: [{ id: 'dps', name: 'Dps', description: '', kind: 'linear', formula: 'totalAtk' }],
    baseProfiles: [
      { id: 'hero', name: 'Hero', base: { atk: 10, weaponType_bow: 1 } },
    ],
  };

  it('incluye cada estadistica y su base_', () => {
    const names = knownVariables(base);
    expect(names.has('atk')).toBe(true);
    expect(names.has('base_atk')).toBe(true);
    expect(names.has('crit')).toBe(true);
  });

  it('incluye los derivados', () => {
    expect(knownVariables(base).has('totalAtk')).toBe(true);
  });

  it('incluye base_ de claves del perfil que no son estadisticas', () => {
    // Un juego puede tener marcas que no son stats: tipo de arma, nivel, clase.
    const names = knownVariables(base);
    expect(names.has('base_weaponType_bow')).toBe(true);
  });

  it('incluye skill_ por cada nodo de habilidad', () => {
    const conArbol: GameTemplate = {
      ...base,
      skillTrees: [
        {
          id: 'tree',
          name: 'Tree',
          nodes: [{ id: 'golpeBrutal', name: 'Golpe brutal' }],
        },
      ],
    };
    expect(knownVariables(conArbol).has('skill_golpeBrutal')).toBe(true);
  });

  it('no incluye funciones del lenguaje: el parser las rechaza aparte', () => {
    const names = knownVariables(base);
    expect(names.has('min')).toBe(false);
    expect(names.has('clamp')).toBe(false);
  });

  it('no incluye ids de otras listas que no son variables', () => {
    // `weapon` es una ranura, y una ranura no es una variable de formula.
    expect(knownVariables(base).has('weapon')).toBe(false);
  });
});
