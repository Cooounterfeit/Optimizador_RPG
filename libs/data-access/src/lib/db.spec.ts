import { afterEach, describe, expect, it } from 'vitest';

import { createBuildRepository } from './build.repo.js';
import { createDatasetRepository } from './datasets.repo.js';
import { createDb, type ZenithDatabase } from './db.js';
import { createGameRepository } from './games.repo.js';
import { createInventoryRepository } from './inventory.repo.js';
import { emptyTemplate } from './template.js';

describe('database (esquema, persistencia y concurrencia)', () => {
  const names: string[] = [];
  const opened: ZenithDatabase[] = [];

  const open = (name: string): ZenithDatabase => {
    const database = createDb(name);
    names.push(name);
    opened.push(database);
    return database;
  };

  afterEach(async () => {
    for (const database of opened.splice(0)) database.close();
    for (const name of names.splice(0)) await indexedDB.deleteDatabase(name);
  });

  it('usa los nombres de tabla que pide Jira, mas las tiendas de la app', () => {
    const database = open(`test-schema-${crypto.randomUUID()}`);
    const tables = database.tables.map((table) => table.name).sort();

    expect(tables).toEqual(
      ['builds', 'datasets', 'equipment', 'games', 'images', 'level_history', 'local_inventory', 'local_settings', 'profile_base', 'skills', 'teams'].sort(),
    );
  });

  it('conserva los datos al cerrar y reabrir la base', async () => {
    const name = `test-persist-${crypto.randomUUID()}`;
    const first = open(name);
    const repo = createInventoryRepository(first);
    await repo.addItem({ id: 'i1', slot: 'weapon', setId: null, name: 'Espada', stats: {} }, 'g1');
    first.close();

    const second = open(name);
    const reopened = createInventoryRepository(second);

    await expect(reopened.getById('i1')).resolves.toMatchObject({ id: 'i1', name: 'Espada' });
  });

  it('deja la ultima escritura cuando se escribe dos veces el mismo id', async () => {
    const database = open(`test-concurrent-${crypto.randomUUID()}`);
    const repo = createInventoryRepository(database);

    await repo.addItem({ id: 'i1', slot: 'weapon', setId: null, name: 'Primera', stats: {} }, 'g1');
    await Promise.all([
      repo.updateItem({ id: 'i1', slot: 'weapon', setId: null, name: 'Segunda', stats: {} }, 'g1'),
      repo.updateItem({ id: 'i1', slot: 'weapon', setId: null, name: 'Tercera', stats: {} }, 'g1'),
    ]);

    const all = await repo.getAll('g1');
    expect(all).toHaveLength(1);
    expect(['Segunda', 'Tercera']).toContain(all[0]?.name);
  });

  it('guarda solo la plantilla en games y los objetos en local_inventory', async () => {
    const database = open(`test-shape-${crypto.randomUUID()}`);
    await database.games.put({ id: 'g1', template: emptyTemplate('g1'), updatedAt: 1 });

    const row = await database.games.get('g1');
    expect(row).not.toHaveProperty('items');
    await expect(database.local_inventory.count()).resolves.toBe(0);
  });

  it('un dataset guardado sobrevive a cerrar y reabrir la base', async () => {
    const name = `test-datasets-${crypto.randomUUID()}`;
    const first = open(name);
    const repo = createDatasetRepository(first);
    await repo.save({
      gameId: 'g1',
      datasetId: 'codex',
      kind: 'codex',
      version: '1.0.0',
      content: { version: '1.0.0', profiles: { a: { title: 'A' } } },
      fetchedAt: 1,
    });
    first.close();

    const second = open(name);
    const reopened = createDatasetRepository(second);

    await expect(reopened.get('g1', 'codex')).resolves.toMatchObject({
      datasetId: 'codex',
      version: '1.0.0',
    });
  });

  it('guardar una version nueva reemplaza la fila, no la duplica', async () => {
    const repo = createDatasetRepository(open(`test-datasets-${crypto.randomUUID()}`));
    const base = { gameId: 'g1', datasetId: 'codex', kind: 'codex', content: {}, fetchedAt: 1 };

    await repo.save({ ...base, version: '1.0.0' });
    await repo.save({ ...base, version: '2.0.0' });

    const rows = await repo.list('g1');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.version).toBe('2.0.0');
  });

  it('clearLocalData borra tambien los datasets del juego', async () => {
    const database = open(`test-datasets-${crypto.randomUUID()}`);
    const games = createGameRepository(database);
    const datasets = createDatasetRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1') });
    await datasets.save({
      gameId: 'g1',
      datasetId: 'codex',
      kind: 'codex',
      version: '1',
      content: {},
      fetchedAt: 1,
    });

    await games.clearLocalData('g1');

    await expect(datasets.list('g1')).resolves.toEqual([]);
  });

  /**
   * La fuga de la otra puerta: `remove` borra el juego, no solo sus datos. Si
   * no borrase los datasets, quedarian en la base sin `gameId` que los reclame.
   */
  it('remove deja cero datasets de ese juego', async () => {
    const database = open(`test-datasets-${crypto.randomUUID()}`);
    const games = createGameRepository(database);
    const datasets = createDatasetRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1') });
    await datasets.save({
      gameId: 'g1',
      datasetId: 'codex',
      kind: 'codex',
      version: '1',
      content: {},
      fetchedAt: 1,
    });

    await games.remove('g1');

    await expect(datasets.list('g1')).resolves.toEqual([]);
    await expect(games.get('g1')).resolves.toBeUndefined();
  });

  it('borrar un juego NO toca los datasets de otro', async () => {
    const database = open(`test-datasets-${crypto.randomUUID()}`);
    const games = createGameRepository(database);
    const datasets = createDatasetRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1') });
    await games.save({ id: 'g2', template: emptyTemplate('g2') });
    await datasets.save({
      gameId: 'g2',
      datasetId: 'codex',
      kind: 'codex',
      version: '1',
      content: {},
      fetchedAt: 1,
    });

    await games.remove('g1');

    await expect(datasets.list('g2')).resolves.toHaveLength(1);
  });

  /**
   * La fuga de `builds`, la tercera tabla con `gameId` que nadie borraba.
   *
   * `buildRepository.removeByGame` existia y no se llamaba en produccion, asi
   * que borrar un juego dejaba sus builds guardadas para siempre: invisibles
   * (sin juego que las liste) y ocupando sitio. Misma puerta doble que los
   * datasets: `remove` y `clearLocalData`.
   */
  const guardarBuild = (database: ReturnType<typeof open>, gameId: string) =>
    createBuildRepository(database).create({
      gameId,
      profileId: 'p1',
      name: 'Build de prueba',
      description: '',
      // Una build sin piezas no es valida; con una basta para el caso.
      slots: { weapon: 'w1' },
    });

  it('remove deja cero builds de ese juego', async () => {
    const database = open(`test-builds-${crypto.randomUUID()}`);
    const games = createGameRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1') });
    await guardarBuild(database, 'g1');

    await games.remove('g1');

    await expect(database.builds.where('gameId').equals('g1').count()).resolves.toBe(0);
  });

  it('clearLocalData borra tambien las builds del juego', async () => {
    const database = open(`test-builds-${crypto.randomUUID()}`);
    const games = createGameRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1') });
    await guardarBuild(database, 'g1');

    await games.clearLocalData('g1');

    await expect(database.builds.where('gameId').equals('g1').count()).resolves.toBe(0);
  });

  it('borrar un juego NO toca las builds de otro', async () => {
    const database = open(`test-builds-${crypto.randomUUID()}`);
    const games = createGameRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1') });
    await games.save({ id: 'g2', template: emptyTemplate('g2') });
    await guardarBuild(database, 'g2');

    await games.remove('g1');

    await expect(database.builds.where('gameId').equals('g2').count()).resolves.toBe(1);
  });

  /**
   * `shared` del borrador, por `remoteId`.
   *
   * Lo usa "mis optimizadores", que solo conoce la fila de la nube. Sin esto,
   * publicar ahi dejaba la cabecera del editor diciendo lo contrario hasta
   * recargar la pagina.
   */
  it('setSharedByRemote encuentra el borrador por su fila remota', async () => {
    const database = open(`test-shared-${crypto.randomUUID()}`);
    const games = createGameRepository(database);

    await games.save({ id: 'g1', template: emptyTemplate('g1'), remoteId: 'r1', shared: false });

    await games.setSharedByRemote('r1', true);

    await expect(games.get('g1')).resolves.toMatchObject({ shared: true });
  });

  it('setSharedByRemote sin borrador local no crea filas', async () => {
    const database = open(`test-shared-${crypto.randomUUID()}`);
    const games = createGameRepository(database);

    await games.setSharedByRemote('no-existe', true);

    await expect(games.list()).resolves.toEqual([]);
  });
});
