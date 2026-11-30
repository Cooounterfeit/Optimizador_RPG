import { beforeEach, describe, expect, it } from 'vitest';

/**
 * Worker de trozo
 * ===============
 * Mismo enfoque que el coordinador: `globalThis` doblado y el modulo importado,
 * que registra su propio `onmessage`.
 *
 * Lo que importa comprobar es el CONTRATO con el coordinador: que solo responde
 * a `chunk`, que el setup se reporta solo si se pide, y que un fallo del motor
 * viaja como `chunkError` en vez de dejar la promesa colgada.
 */
const enviados: { type: string; [k: string]: unknown }[] = [];
let manejar: ((event: { data: unknown }) => void) | null = null;

const montar = async () => {
  const { vi } = await import('vitest');
  vi.resetModules();
  enviados.length = 0;
  Object.assign(globalThis, {
    onmessage: null,
    postMessage: (m: { type: string }) => enviados.push(m),
  });
  await import('./chunk.worker');
  manejar = (globalThis as unknown as { onmessage: typeof manejar }).onmessage;
  if (!manejar) throw new Error('no registro onmessage');
};

const peticion = () => ({
  template: {
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [{ id: 'weapon', name: 'Weapon' }],
    sets: [],
    derived: [],
    objectives: [{ id: 'dps', name: 'DPS', description: '', kind: 'linear', formula: 'atk' }],
    baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 10 } }],
    constrainableStats: [],
  },
  items: [{ id: 'w1', slot: 'weapon', setId: null, name: 'Sword', stats: { atk: 5 } }],
  profileId: 'hero',
  objectiveId: 'dps',
  constraints: [],
  topN: 1,
});

describe('chunk.worker', () => {
  beforeEach(async () => {
    await montar();
  });

  it('resuelve y devuelve `chunkDone` con el podio', () => {
    manejar?.({ data: { type: 'chunk', request: peticion() } });

    const tipos = enviados.map((e) => e.type);
    expect(tipos).toContain('chunkDone');
    const done = enviados.find((e) => e.type === 'chunkDone') as unknown as {
      result: { builds: unknown[] };
    };
    expect(done.result.builds.length).toBeGreaterThan(0);
  });

  it('con `reportSetup` manda la forma del problema', () => {
    manejar?.({ data: { type: 'chunk', request: peticion(), reportSetup: true } });
    expect(enviados.map((e) => e.type)).toContain('chunkSetup');
  });

  it('sin `reportSetup` no la manda: solo el primer trozo la necesita', () => {
    manejar?.({ data: { type: 'chunk', request: peticion() } });
    expect(enviados.map((e) => e.type)).not.toContain('chunkSetup');
  });

  it('un mensaje que no es `chunk` se ignora', () => {
    manejar?.({ data: { type: 'stop' } });
    expect(enviados).toEqual([]);
  });

  it('un fallo del motor viaja como `chunkError`, no como excepcion', () => {
    // Objetivo inexistente: el motor lanza al compilar la formula.
    manejar?.({
      data: { type: 'chunk', request: { ...peticion(), objectiveId: 'no-existe' } },
    });

    const tipos = enviados.map((e) => e.type);
    expect(tipos).toContain('chunkError');
    const error = enviados.find((e) => e.type === 'chunkError') as unknown as {
      message: string;
    };
    expect(error.message.length).toBeGreaterThan(0);
  });
});
