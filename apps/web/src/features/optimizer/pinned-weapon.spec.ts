import type { Item } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { withPinned } from './inventory-filter';

/**
 * Fijar un arma manda sobre el filtro de inventario.
 *
 * El caso real: el selector ofrece la TTDS de Barbara (Lv. 90, la mejor copia),
 * el jugador la fija para comparar con GO, y el filtro por defecto la habia
 * dejado fuera del pool. Resultado: cero candidatas en la ranura de arma y la
 * app respondia "No feasible build".
 */
const pieza = (id: string) => ({ id, slot: 'weapon' }) as unknown as Item;

describe('withPinned', () => {
  const todas = [pieza('weapon_594'), pieza('weapon_471'), pieza('flower_1')];
  const permitidas = [pieza('weapon_594'), pieza('flower_1')];

  it('sin nada fijado deja el pool como estaba', () => {
    expect(withPinned(todas, permitidas, []).map((item) => item.id)).toEqual([
      'weapon_594',
      'flower_1',
    ]);
  });

  it('cola el arma fijada que el filtro habia descartado', () => {
    expect(withPinned(todas, permitidas, ['weapon_471']).map((item) => item.id)).toEqual([
      'weapon_594',
      'flower_1',
      'weapon_471',
    ]);
  });

  it('no duplica lo que ya estaba en el pool', () => {
    expect(withPinned(todas, permitidas, ['weapon_594']).map((item) => item.id)).toEqual([
      'weapon_594',
      'flower_1',
    ]);
  });

  it('ignora ids que no existen en el inventario', () => {
    expect(withPinned(todas, permitidas, ['fantasma']).map((item) => item.id)).toEqual([
      'weapon_594',
      'flower_1',
    ]);
  });

  it('devuelve siempre una lista nueva', () => {
    expect(withPinned(todas, permitidas, [])).not.toBe(permitidas);
  });
});
