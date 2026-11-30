import { describe, expect, it } from 'vitest';

import { threadsFor } from './optimizer.worker';

/**
 * Cuantos hilos usa la busqueda
 * ============================
 * El defecto son TODOS los del equipo: el cuello de botella es el usuario
 * esperando, y una busqueda corta con el navegador ocupado gana a una larga con
 * el navegador fluido. Es lo que hace el optimizador de referencia.
 */

describe('threadsFor', () => {
  it('sin eleccion usa todos los nucleos', () => {
    expect(threadsFor(4)).toBe(4);
    expect(threadsFor(16)).toBe(16);
  });

  it('una eleccion explicita manda, dentro de los limites', () => {
    expect(threadsFor(8, 2)).toBe(2);
    expect(threadsFor(8, 1)).toBe(1);
  });

  it('no se pasa de los nucleos del equipo', () => {
    // Pedir 99 en una maquina de 4 crearia 4, no 99.
    expect(threadsFor(4, 99)).toBe(4);
  });

  it('nunca baja de 1', () => {
    expect(threadsFor(8, 0)).toBe(1);
    expect(threadsFor(8, -3)).toBe(1);
    expect(threadsFor(0, undefined)).toBe(1);
  });

  it('tapea en 16 aunque la maquina tenga mas', () => {
    /**
     * Crear decenas de workers tiene coste de arranque real y el rendimiento
     * deja de mejorar. 16 es el techo practico.
     */
    expect(threadsFor(64, undefined)).toBe(16);
    expect(threadsFor(64, 32)).toBe(16);
  });
});
