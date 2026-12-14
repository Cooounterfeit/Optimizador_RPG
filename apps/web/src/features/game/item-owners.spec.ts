import type { GameTemplate } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { ownerNamesOf } from './item-owners';

/**
 * El aviso de "equipada por" tiene que salir de un solo mapa.
 *
 * Si el inventario y el optimizador montaran cada uno el suyo, una pantalla
 * ensenaria la pieza libre y la otra ocupada, y el jugador se la quitaria a
 * alguien sin querer.
 */
const plantilla = {
  baseProfiles: [
    { id: 'Vodyanitsa', name: 'Vodyanitsa' },
    { id: 'Barbara', name: 'Barbara' },
  ],
} as unknown as GameTemplate;

describe('ownerNamesOf', () => {
  it('resuelve el nombre del personaje que lleva cada pieza', () => {
    const mapa = ownerNamesOf(
      {
        Barbara: { weapon: 'weapon_471', flower: 'artifact_1' },
        Vodyanitsa: { sands: 'artifact_529' },
      },
      plantilla,
    );

    expect(mapa.get('weapon_471')).toBe('Barbara');
    expect(mapa.get('artifact_1')).toBe('Barbara');
    expect(mapa.get('artifact_529')).toBe('Vodyanitsa');
  });

  it('ignora ranuras vacias', () => {
    const mapa = ownerNamesOf({ Barbara: { weapon: 'weapon_471', flower: null } }, plantilla);
    expect(mapa.size).toBe(1);
  });

  it('cae al id del perfil si no esta en la plantilla', () => {
    expect(ownerNamesOf({ desconocido: { weapon: 'w1' } }, plantilla).get('w1')).toBe('desconocido');
  });

  it('sin plantilla sigue devolviendo duenios', () => {
    expect(ownerNamesOf({ Barbara: { weapon: 'weapon_471' } }, undefined).get('weapon_471')).toBe(
      'Barbara',
    );
  });
});
