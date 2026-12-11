import { describe, expect, it } from 'vitest';

import { talentsOf } from './talents.js';

/**
 * Traducir el dataset al mapa que consume el motor.
 *
 * La clave es `${habilidad}.${nombre del parametro}`, que es EXACTAMENTE lo que
 * declara `context.values[].from.path` en la plantilla. Si los dos lados no
 * coinciden, el objetivo no encuentra su valor y cae a 0 sin avisar.
 */

const dataset = {
  entries: [
    {
      name: 'Hu Tao',
      abilities: {
        normal: {
          params: [
            { id: '1-Hit DMG', values: [0.5, 0.54] },
            { id: 'Charged Attack DMG', values: [1.3, 1.4] },
          ],
        },
        skill: { params: [{ id: 'Skill DMG', values: [0.6] }, { id: 'Sin valores', values: null }] },
      },
    },
  ],
};

describe('talentsOf', () => {
  it('produce la ruta habilidad.parametro', () => {
    const v = talentsOf(dataset, 'Hu Tao');
    expect(v).not.toBeNull();
    expect(v!['normal.Charged Attack DMG']).toEqual([1.3, 1.4]);
    expect(v!['skill.Skill DMG']).toEqual([0.6]);
  });

  /** El id de la plantilla pierde los espacios: `HuTao` vs el nombre visible. */
  it('encuentra al personaje aunque el id venga sin espacios', () => {
    expect(talentsOf(dataset, 'HuTao')).not.toBeNull();
  });

  it('no distingue mayusculas ni tildes', () => {
    expect(talentsOf(dataset, 'hu tao')).not.toBeNull();
  });

  it('descarta parametros sin valores', () => {
    const v = talentsOf(dataset, 'Hu Tao');
    expect(v!['skill.Sin valores']).toBeUndefined();
  });

  it('devuelve null si el personaje no esta', () => {
    expect(talentsOf(dataset, 'Furina')).toBeNull();
  });

  it('devuelve null si no hay nombre o dataset', () => {
    expect(talentsOf(dataset, null)).toBeNull();
    expect(talentsOf(null, 'Hu Tao')).toBeNull();
    expect(talentsOf({ entries: [] }, 'Hu Tao')).toBeNull();
  });

  /** Un dataset con todos los parametros vacios no aporta nada: se dice. */
  it('devuelve null si no hay ningun parametro con valores', () => {
    const vacio = { entries: [{ name: 'X', abilities: { a: { params: [{ id: 'y', values: null }] } } }] };
    expect(talentsOf(vacio, 'X')).toBeNull();
  });
});
