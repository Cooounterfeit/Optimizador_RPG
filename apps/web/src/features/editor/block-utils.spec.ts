import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { freeId, nameOr, removeById, replaceById, trimmed, usedIds } from './block-utils';
import { buildSkeleton } from './skeleton';

/**
 * Estas utilidades las usan los seis editores, asi que un fallo aqui aparece en
 * seis sitios a la vez. Se prueban como lo que son: funciones puras.
 */

describe('freeId', () => {
  it('deriva un id en camelCase del nombre', () => {
    expect(freeId('Weapon Slot', [])).toBe('weaponSlot');
  });

  it('quita acentos y puntuacion', () => {
    expect(freeId('Añadir daño', [])).toBe('anadirDano');
  });

  it('numera la raiz, no el resultado', () => {
    // `ring2` y no `ring_2`: el guion bajo final esta reservado por convencion.
    expect(freeId('Ring', ['ring'])).toBe('ring2');
    expect(freeId('Ring', ['ring', 'ring2'])).toBe('ring3');
  });

  it('nunca empieza por un numero', () => {
    expect(freeId('2 hands', [])).toBe('_2Hands');
  });

  it('no deja que un id choque con una funcion del lenguaje', () => {
    // `min` es una funcion del DSL: una variable con ese nombre no se podria
    // escribir nunca en una formula.
    expect(freeId('Min', [])).toBe('minId');
  });

  it('cae a un id usable cuando el nombre no deja nada', () => {
    expect(freeId('···', [])).toBe('item');
  });
});

describe('trimmed', () => {
  it('una cadena vacia se convierte en ausencia, no en cadena vacia', () => {
    // `group: ''` significaria "tiene grupo y no se llama nada", que no es lo
    // mismo que no tener grupo.
    expect(trimmed('   ')).toBeUndefined();
    expect(trimmed(' Offense ')).toBe('Offense');
  });
});

describe('removeById / replaceById', () => {
  const list = [{ id: 'a' }, { id: 'b' }];

  it('quita solo el que coincide', () => {
    expect(removeById(list, 'a')).toEqual([{ id: 'b' }]);
  });

  it('un id que no esta devuelve la misma lista', () => {
    expect(removeById(list, 'zzz')).toEqual(list);
  });

  it('reemplaza en el sitio, sin mover el orden', () => {
    /**
     * `replaceById` es generico sobre `T extends { id: string }`, asi que el
     * tipo del elemento lo fija la lista. Con una lista de solo `{ id }` no se
     * puede pasar un campo extra; se declara la lista con ese campo para
     * comprobar lo que el test quiere comprobar: que el reemplazo conserva los
     * datos nuevos y no mueve el orden.
     */
    const conExtra: { id: string; extra?: number }[] = [{ id: 'a' }, { id: 'b' }];
    expect(replaceById(conExtra, 'b', { id: 'b', extra: 1 })).toEqual([
      { id: 'a' },
      { id: 'b', extra: 1 },
    ]);
  });
});

describe('nameOr', () => {
  it('usa el id cuando el nombre esta vacio', () => {
    // Una fila en blanco no distingue "sin nombre" de "no cargó".
    expect(nameOr('  ', 'maxLife')).toBe('maxLife');
    expect(nameOr('Max life', 'maxLife')).toBe('Max life');
  });
});

describe('usedIds', () => {
  it('junta los ids de todos los bloques', () => {
    const template: GameTemplate = {
      ...buildSkeleton({ name: 'J' }, 'x'),
      stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
      slots: [{ id: 'weapon', name: 'Weapon' }],
      sets: [{ id: 'set1', name: 'Set', tiers: [] }],
      derived: [{ id: 'total', name: 'Total', formula: 'atk' }],
      objectives: [{ id: 'obj', name: 'Obj', description: '', kind: 'linear', formula: 'total' }],
      baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
    };
    const ids = usedIds(template);
    for (const id of ['atk', 'weapon', 'set1', 'total', 'obj', 'hero']) {
      expect(ids).toContain(id);
    }
  });
});
