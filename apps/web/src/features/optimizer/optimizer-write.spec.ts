import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import {
  defaultOptimizerRepository,
  toOptimizerWrite,
  type OptimizerDraft,
} from './optimizer-repository';

/**
 * Lo que se escribe en la nube.
 *
 * La pieza que mas importa aqui es el TITULO: `template.name` es el nombre del
 * JUEGO, y usarlo como titulo hacia que el hub mostrara lo mismo en las veinte
 * builds de ese juego. El respaldo tiene que seguir existiendo para no romper
 * los optimizadores que ya estan guardados.
 */

const plantilla = (name: string): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'g',
  name,
  description: 'desc',
  stats: [],
  slots: [],
  sets: [],
  derived: [],
  objectives: [],
  baseProfiles: [],
  constrainableStats: [],
});

const borrador = (over: Partial<OptimizerDraft> = {}): OptimizerDraft => ({
  template: plantilla('Mi Juego'),
  shared: true,
  ...over,
});

describe('toOptimizerWrite', () => {
  it('usa el titulo cuando lo hay', () => {
    const row = toOptimizerWrite(borrador({ title: 'Mi build' }), 'game-uuid');
    expect(row.name).toBe('Mi build');
  });

  it('cae al nombre del juego cuando no hay titulo', () => {
    // Es lo que habia antes: un optimizador guardado sin titulo sigue igual.
    expect(toOptimizerWrite(borrador(), 'game-uuid').name).toBe('Mi Juego');
  });

  it('un titulo vacio o de espacios no pisa al nombre del juego', () => {
    expect(toOptimizerWrite(borrador({ title: '   ' }), 'game-uuid').name).toBe('Mi Juego');
  });

  it('recorta espacios alrededor del titulo', () => {
    expect(toOptimizerWrite(borrador({ title: '  Mi build  ' }), 'game-uuid').name).toBe('Mi build');
  });

  it('los objetos del jugador no viajan nunca', () => {
    // La garantia es estructural: no hay campo por donde meterlos.
    expect(toOptimizerWrite(borrador(), 'game-uuid').sample_items).toEqual([]);
  });

  it('la visibilidad sale del borrador', () => {
    expect(toOptimizerWrite(borrador({ shared: false }), 'g').published).toBe(false);
    expect(toOptimizerWrite(borrador({ shared: true }), 'g').published).toBe(true);
  });

  it('el origen solo se escribe si existe', () => {
    expect(toOptimizerWrite(borrador(), 'g').forked_from).toBeUndefined();
    expect(toOptimizerWrite(borrador({ forkedFrom: 'uuid-x' }), 'g').forked_from).toBe('uuid-x');
  });
});

describe('defaultOptimizerRepository', () => {
  it('sin cuentas, listar devuelve vacio y no error', () => {
    // Una instalacion sin Supabase no tiene "mis optimizadores": no es un fallo.
    return expect(defaultOptimizerRepository.listMine()).resolves.toEqual([]);
  });

  it('sin cuentas, publicar si falla: no hay donde', async () => {
    await expect(defaultOptimizerRepository.setPublished('x', true)).rejects.toThrow();
  });

  it('sin cuentas, leer por id no encuentra nada', async () => {
    await expect(defaultOptimizerRepository.getOptimizer('x')).resolves.toBeUndefined();
  });
});
