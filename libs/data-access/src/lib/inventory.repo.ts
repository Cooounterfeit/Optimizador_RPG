import { ItemSchema, type Item } from '@zenith/shared-types';

import { db, type InventoryRow, type ZenithDatabase } from './db.js';
import { DataAccessError, toDataError } from './errors.js';
import { createEmitter } from './events.js';
import type { InventoryRepository } from './ports.js';
import { normalizeKey } from './text.js';

const changes = createEmitter<string>();

/** Avisa que el inventario de un juego cambio. */
export const onInventoryChanged = changes.subscribe;

const parseItem = (item: unknown): Item => {
  const result = ItemSchema.safeParse(item);
  if (!result.success) {
    throw new DataAccessError('El objeto no tiene un formato valido.', { cause: result.error });
  }
  return result.data;
};

/**
 * Fila guardada -> objeto de dominio.
 *
 * Se copia TODO menos las columnas propias de la tabla. Antes se enumeraban los
 * campos a mano y se perdian seis en el camino: `lock`, `mainStatKey`,
 * `sourceSubstats`, `refinement`, `passives` y `location`. Eso tenia dos efectos
 * visibles: el candado no se quedaba puesto, y EXPORTAR un GOOD devolvia piezas
 * sin stat principal ni subestadisticas, que el propio optimizador necesitaba.
 *
 * Copiar por omision es lo correcto aqui: el tipo `Item` es la fuente de verdad
 * y una lista a mano se queda corta cada vez que el contrato crece.
 */
const toItem = (row: InventoryRow): Item => {
  const { gameId: _gameId, updatedAt: _updatedAt, ...item } = row;
  return item as Item;
};

export function createInventoryRepository(database: ZenithDatabase = db): InventoryRepository {
  const table = database.local_inventory;

  return {
    async addItem(item, gameId) {
      const parsed = parseItem(item);
      try {
        const exists = await table.get(parsed.id);
        if (exists) throw new DataAccessError(`Ya existe un objeto con el id "${parsed.id}".`);
        await table.put({ ...parsed, gameId, updatedAt: Date.now() });
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'guardar el objeto');
      }
    },

    async addMany(items, gameId) {
      if (items.length === 0) return;
      // Se valida TODO antes de abrir la transaccion: una pieza mala a mitad
      // dejaria el inventario a medias sin decir cual fallo.
      const rows = items.map((item) => {
        const parsed = parseItem(item);
        return { ...parsed, gameId, updatedAt: Date.now() };
      });
      try {
        await table.bulkPut(rows);
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'guardar los objetos');
      }
    },

    async getAll(gameId) {
      try {
        const rows = gameId ? await table.where('gameId').equals(gameId).toArray() : await table.toArray();
        return rows.sort((a, b) => a.name.localeCompare(b.name)).map(toItem);
      } catch (error) {
        throw toDataError(error, 'leer el inventario');
      }
    },

    async getById(id) {
      try {
        const row = await table.get(id);
        return row ? toItem(row) : undefined;
      } catch (error) {
        throw toDataError(error, 'leer el objeto');
      }
    },

    async updateItem(item, gameId) {
      const parsed = parseItem(item);
      try {
        const exists = await table.get(parsed.id);
        if (!exists) throw new DataAccessError(`No existe un objeto con el id "${parsed.id}".`);
        await table.put({ ...parsed, gameId, updatedAt: Date.now() });
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'actualizar el objeto');
      }
    },

    async removeItem(id) {
      try {
        const row = await table.get(id);
        if (!row) return;
        await table.delete(id);
        changes.emit(row.gameId);
      } catch (error) {
        throw toDataError(error, 'eliminar el objeto');
      }
    },

    /**
     * Borrado masivo en UNA transaccion.
     *
     * Una por una serian N transacciones y N relecturas de la lista; con las
     * acciones masivas eso se nota como parpadeo. Se emite un solo aviso de
     * cambio, no uno por pieza.
     */
    async removeMany(ids) {
      if (ids.length === 0) return;
      try {
        const rows = await table.bulkGet([...ids]);
        const juegos = new Set(rows.map((r) => r?.gameId).filter(Boolean) as string[]);
        await table.bulkDelete([...ids]);
        for (const gameId of juegos) changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'eliminar los objetos');
      }
    },

    async searchItems(query, gameId) {
      const needle = normalizeKey(query);
      try {
        const rows = gameId ? await table.where('gameId').equals(gameId).toArray() : await table.toArray();
        if (!needle) return rows.sort((a, b) => a.name.localeCompare(b.name)).map(toItem);
        return rows
          .filter((row) => normalizeKey(row.name).includes(needle))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(toItem);
      } catch (error) {
        throw toDataError(error, 'buscar objetos');
      }
    },

    async removeByGame(gameId) {
      try {
        await table.where('gameId').equals(gameId).delete();
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'borrar el inventario del juego');
      }
    },
  };
}

/** Repositorio de la app. */
export const inventoryRepository = createInventoryRepository();
