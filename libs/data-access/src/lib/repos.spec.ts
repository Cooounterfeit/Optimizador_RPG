import { afterEach, describe, expect, it } from 'vitest';

import { DataAccessError } from './errors.js';
import { createEquipmentRepository } from './equipment.repo.js';
import { createDb, type ZenithDatabase } from './db.js';
import { createProfileBaseRepository } from './profile-base.repo.js';

/**
 * Repositorios de equipo y base de perfil
 * =======================================
 * Los dos comparten forma: clave compuesta por `[gameId+profileId]`, lectura
 * que devuelve objeto vacio en vez de `undefined`, y borrado por juego. Lo que
 * se prueba aqui es que la validacion de entrada y el aislamiento entre juegos
 * se cumplen, que es lo que evita que un guardado mal formado llegue a Dexie.
 */

const abiertos: ZenithDatabase[] = [];
const nombres: string[] = [];

const abrir = (): ZenithDatabase => {
  const nombre = `test-repos-${crypto.randomUUID()}`;
  const db = createDb(nombre);
  abiertos.push(db);
  nombres.push(nombre);
  return db;
};

afterEach(async () => {
  for (const db of abiertos.splice(0)) db.close();
  for (const nombre of nombres.splice(0)) await indexedDB.deleteDatabase(nombre);
});

describe('EquipmentRepository', () => {
  it('sin nada guardado devuelve un mapa vacio, no undefined', async () => {
    const repo = createEquipmentRepository(abrir());
    await expect(repo.get('g1', 'p1')).resolves.toEqual({});
  });

  it('guarda y relee el equipo del personaje', async () => {
    const repo = createEquipmentRepository(abrir());
    await repo.save('g1', 'p1', { hand: 'w1', head: 'f1' });

    await expect(repo.get('g1', 'p1')).resolves.toEqual({ hand: 'w1', head: 'f1' });
  });

  it('`list` solo devuelve los perfiles que tienen algo puesto', async () => {
    const repo = createEquipmentRepository(abrir());
    await repo.save('g1', 'p1', { hand: 'w1' });
    // Guardar un equipo vacio no debe aparecer en la lista.
    await repo.save('g1', 'p2', {});

    const lista = await repo.list('g1');
    expect(Object.keys(lista)).toEqual(['p1']);
  });

  it('no mezcla el equipo de dos juegos', async () => {
    const repo = createEquipmentRepository(abrir());
    await repo.save('g1', 'p1', { hand: 'w1' });
    await repo.save('g2', 'p1', { hand: 'w2' });

    await expect(repo.get('g1', 'p1')).resolves.toEqual({ hand: 'w1' });
    await expect(repo.get('g2', 'p1')).resolves.toEqual({ hand: 'w2' });
  });

  it('rechaza un equipo que no es un mapa de ranura a texto', async () => {
    const repo = createEquipmentRepository(abrir());

    await expect(
      repo.save('g1', 'p1', { weapon: 5 } as unknown as Record<string, string>),
    ).rejects.toBeInstanceOf(DataAccessError);

    await expect(
      repo.save('g1', 'p1', [] as unknown as Record<string, string>),
    ).rejects.toBeInstanceOf(DataAccessError);
  });

  it('borrar el perfil deja el del otro intacto', async () => {
    const repo = createEquipmentRepository(abrir());
    await repo.save('g1', 'p1', { hand: 'w1' });
    await repo.save('g1', 'p2', { hand: 'w2' });

    await repo.removeProfile('g1', 'p1');

    await expect(repo.get('g1', 'p1')).resolves.toEqual({});
    await expect(repo.get('g1', 'p2')).resolves.toEqual({ hand: 'w2' });
  });

  it('`removeByGame` borra todo el equipo de ese juego y solo de ese', async () => {
    const repo = createEquipmentRepository(abrir());
    await repo.save('g1', 'p1', { hand: 'w1' });
    await repo.save('g2', 'p1', { hand: 'w2' });

    await repo.removeByGame('g1');

    await expect(repo.list('g1')).resolves.toEqual({});
    await expect(repo.get('g2', 'p1')).resolves.toEqual({ hand: 'w2' });
  });
});

describe('ProfileBaseRepository', () => {
  it('sin base guardada devuelve undefined', async () => {
    const repo = createProfileBaseRepository(abrir());
    await expect(repo.get('g1', 'p1')).resolves.toBeUndefined();
  });

  it('guarda y relee la base del perfil', async () => {
    const repo = createProfileBaseRepository(abrir());
    await repo.save('g1', 'p1', { nivel: 90, atk: 20 });

    await expect(repo.get('g1', 'p1')).resolves.toEqual({ nivel: 90, atk: 20 });
  });

  it('`list` devuelve la base de cada perfil, por id', async () => {
    const repo = createProfileBaseRepository(abrir());
    await repo.save('g1', 'p1', { nivel: 90 });
    await repo.save('g1', 'p2', { nivel: 40 });

    await expect(repo.list('g1')).resolves.toEqual({
      p1: { nivel: 90 },
      p2: { nivel: 40 },
    });
  });

  it('borrar un perfil no toca el de otro juego', async () => {
    const repo = createProfileBaseRepository(abrir());
    await repo.save('g1', 'p1', { nivel: 90 });
    await repo.save('g2', 'p1', { nivel: 40 });

    await repo.removeProfile('g1', 'p1');

    await expect(repo.get('g1', 'p1')).resolves.toBeUndefined();
    await expect(repo.get('g2', 'p1')).resolves.toEqual({ nivel: 40 });
  });

  it('`removeByGame` deja limpio solo ese juego', async () => {
    const repo = createProfileBaseRepository(abrir());
    await repo.save('g1', 'p1', { nivel: 90 });
    await repo.save('g2', 'p1', { nivel: 40 });

    await repo.removeByGame('g1');

    await expect(repo.list('g1')).resolves.toEqual({});
    await expect(repo.get('g2', 'p1')).resolves.toEqual({ nivel: 40 });
  });
});
