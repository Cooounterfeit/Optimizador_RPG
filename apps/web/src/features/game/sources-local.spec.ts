import { describe, expect, it, vi } from 'vitest';

/**
 * Las muestras de un juego integrado sobreviven a la cache local
 * =============================================================
 * Bug real encontrado en navegador, no en tests: `localSource` corre antes que
 * la fuente de los seeds y devolvia `sampleItems: []`. Como `useGame` cachea en
 * local todo lo que carga, la SEGUNDA visita al juego perdia las muestras y el
 * boton "cargar muestras" desaparecia sin explicacion. Se veia al pasar por el
 * editor y volver.
 */

const fila = vi.hoisted(() => ({
  data: undefined as { id: string; template: unknown } | undefined,
}));

const paquete = vi.hoisted(() => ({
  items: [{ id: 'pieza', slot: 'a', setId: null, name: 'P', level: 1, stats: { atk: 1 } }],
  falla: false,
}));

vi.mock('./repositories', () => ({
  getGameRepository: () => ({ get: async () => fila.data }),
}));

vi.mock('./builtin-games', () => ({
  findBuiltinGame: (id: string) =>
    id === 'integrado'
      ? {
          load: async () => {
            if (paquete.falla) throw new Error('sin red');
            return { template: {}, items: paquete.items };
          },
        }
      : undefined,
}));

const { localSource } = await import('./sources');

describe('localSource y las muestras', () => {
  it('un juego integrado cacheado sigue trayendo sus muestras', async () => {
    fila.data = { id: 'integrado', template: { gameId: 'integrado' } };
    paquete.falla = false;

    const found = await localSource.load('integrado');
    expect(found?.sampleItems).toHaveLength(1);
    expect(found?.sampleItems[0].id).toBe('pieza');
  });

  it('si el paquete no carga, la plantilla local se abre igual', async () => {
    // Preferible abrir sin muestras que no abrir.
    fila.data = { id: 'integrado', template: { gameId: 'integrado' } };
    paquete.falla = true;

    const found = await localSource.load('integrado');
    expect(found?.sampleItems).toEqual([]);
  });

  it('un juego propio no inventa muestras', async () => {
    fila.data = { id: 'mio', template: { gameId: 'mio' } };
    const found = await localSource.load('mio');
    expect(found?.sampleItems).toEqual([]);
  });

  it('sin fila local no devuelve nada, para que siga la siguiente fuente', async () => {
    fila.data = undefined;
    await expect(localSource.load('integrado')).resolves.toBeUndefined();
  });
});
