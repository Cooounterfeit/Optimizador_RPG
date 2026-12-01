import { afterEach, describe, expect, it } from 'vitest';

import { createDb, type ZenithDatabase } from './db.js';
import { createGameRepository } from './games.repo.js';
import { createTeamRepository } from './team.repo.js';
import { nextTeamName, teamProblem, uniqueAllies, type Team } from './team.js';
import { emptyTemplate } from './template.js';

/**
 * Equipos guardados
 * =================
 * Dos cosas se fijan aqui, y la segunda es la que mas importa:
 *
 *  - el equipo guarda QUIEN va, no que lleva puesto, y se aisla por juego;
 *  - **borrar un juego borra sus equipos**. Si solo se borrara la fila del
 *    juego, los equipos quedarian para siempre sin `gameId` que los reclame, y
 *    nadie los encontraria desde la interfaz. Se comprueba por las DOS puertas
 *    (`remove` y `clearLocalData`), que es justo el agujero que ya se cerro una
 *    vez con datasets y builds y volveria a abrirse si esto se olvida.
 */

const abiertos: ZenithDatabase[] = [];
const nombres: string[] = [];

const abrir = (): ZenithDatabase => {
  const nombre = `test-teams-${crypto.randomUUID()}`;
  const db = createDb(nombre);
  abiertos.push(db);
  nombres.push(nombre);
  return db;
};

afterEach(async () => {
  for (const db of abiertos.splice(0)) db.close();
  for (const nombre of nombres.splice(0)) await indexedDB.deleteDatabase(nombre);
});

const nuevo = (extra: Partial<Parameters<ReturnType<typeof createTeamRepository>['create']>[0]> = {}) => ({
  gameId: 'g1',
  profileId: 'hero',
  name: 'Team 1',
  allyIds: ['ally-a'],
  ...extra,
});

describe('team · reglas puras', () => {
  it('un equipo con solo el lider es valido', () => {
    expect(teamProblem(nuevo({ allyIds: [] }))).toBeNull();
  });

  it('sin personaje o sin nombre no vale', () => {
    expect(teamProblem(nuevo({ profileId: '' }))).toBeTruthy();
    expect(teamProblem(nuevo({ name: '   ' }))).toBeTruthy();
  });

  it('un aliado vacio es un error de datos, no una decision', () => {
    expect(teamProblem(nuevo({ allyIds: ['a', ''] }))).toBeTruthy();
  });

  it('quita aliados repetidos conservando el orden', () => {
    expect(uniqueAllies(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
  });

  it('el nombre por defecto no repite los que ya existen', () => {
    const existentes = [{ name: 'Team 1' }, { name: 'team 2' }] as Team[];
    expect(nextTeamName(existentes)).toBe('Team 3');
  });
});

describe('TeamRepository', () => {
  it('guarda y relee un equipo', async () => {
    const repo = createTeamRepository(abrir());
    const creado = await repo.create(nuevo());

    expect(creado.id).toMatch(/^t_/);
    await expect(repo.get(creado.id)).resolves.toMatchObject({
      name: 'Team 1',
      allyIds: ['ally-a'],
    });
  });

  it('recorta el nombre y quita repetidos al crear', async () => {
    const repo = createTeamRepository(abrir());
    const creado = await repo.create(nuevo({ name: '  Mi equipo  ', allyIds: ['a', 'a', 'b'] }));

    expect(creado.name).toBe('Mi equipo');
    expect(creado.allyIds).toEqual(['a', 'b']);
  });

  it('lista solo los equipos de ESE personaje, mas recientes primero', async () => {
    const repo = createTeamRepository(abrir());
    const primero = await repo.create(nuevo({ name: 'Viejo' }));
    const segundo = await repo.create(nuevo({ name: 'Nuevo' }));
    await repo.create(nuevo({ profileId: 'otro', name: 'De otro' }));

    // Se fuerza el orden temporal para no depender de la resolucion del reloj.
    await repo.update(primero.id, {});

    const lista = await repo.list('g1', 'hero');
    expect(lista.map((t) => t.name)).toEqual(['Viejo', 'Nuevo']);
    expect(segundo.gameId).toBe('g1');
  });

  it('no mezcla equipos de dos juegos', async () => {
    const repo = createTeamRepository(abrir());
    await repo.create(nuevo({ gameId: 'g1', name: 'Uno' }));
    await repo.create(nuevo({ gameId: 'g2', name: 'Dos' }));

    await expect(repo.list('g1', 'hero')).resolves.toHaveLength(1);
    await expect(repo.list('g2', 'hero')).resolves.toHaveLength(1);
  });

  it('actualizar cambia aliados sin tocar id ni fecha de creacion', async () => {
    const repo = createTeamRepository(abrir());
    const creado = await repo.create(nuevo());

    const cambiado = await repo.update(creado.id, { allyIds: ['x', 'y', 'x'] });
    expect(cambiado.id).toBe(creado.id);
    expect(cambiado.createdAt).toBe(creado.createdAt);
    expect(cambiado.allyIds).toEqual(['x', 'y']);
  });

  it('actualizar a nombre vacio se rechaza', async () => {
    const repo = createTeamRepository(abrir());
    const creado = await repo.create(nuevo());

    await expect(repo.update(creado.id, { name: '  ' })).rejects.toThrow(/name/);
  });

  it('actualizar uno que no existe lo dice', async () => {
    const repo = createTeamRepository(abrir());
    await expect(repo.update('no-existe', { name: 'x' })).rejects.toThrow(/no longer exists/);
  });

  it('borrar uno no toca los demas', async () => {
    const repo = createTeamRepository(abrir());
    const a = await repo.create(nuevo({ name: 'A' }));
    const b = await repo.create(nuevo({ name: 'B' }));

    await repo.remove(a.id);

    await expect(repo.get(a.id)).resolves.toBeUndefined();
    await expect(repo.get(b.id)).resolves.toBeDefined();
  });

  it('`removeByGame` deja limpio solo ese juego', async () => {
    const repo = createTeamRepository(abrir());
    await repo.create(nuevo({ gameId: 'g1' }));
    await repo.create(nuevo({ gameId: 'g2' }));

    await repo.removeByGame('g1');

    await expect(repo.list('g1', 'hero')).resolves.toEqual([]);
    await expect(repo.list('g2', 'hero')).resolves.toHaveLength(1);
  });
});

describe('equipos · las dos puertas de fuga', () => {
  it('borrar el juego borra sus equipos', async () => {
    /**
     * Puerta 1: `gameRepository.remove(id)`. Sin esto, los equipos quedan para
     * siempre sin `gameId` que los reclame.
     */
    const db = abrir();
    const juegos = createGameRepository(db);
    const equipos = createTeamRepository(db);

    await juegos.save({ id: 'g1', template: emptyTemplate('g1') });
    await equipos.create(nuevo({ gameId: 'g1' }));

    await juegos.remove('g1');

    await expect(equipos.list('g1', 'hero')).resolves.toEqual([]);
  });

  it('borrar los datos del juego tambien borra sus equipos', async () => {
    // Puerta 2: `clearLocalData(gameId)`.
    const db = abrir();
    const juegos = createGameRepository(db);
    const equipos = createTeamRepository(db);

    await juegos.save({ id: 'g1', template: emptyTemplate('g1') });
    await equipos.create(nuevo({ gameId: 'g1' }));

    await juegos.clearLocalData('g1');

    await expect(equipos.list('g1', 'hero')).resolves.toEqual([]);
  });
});
