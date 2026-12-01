import { db, type DatasetRow, type ZenithDatabase } from './db.js';
import { toDataError } from './errors.js';
import { createEmitter } from './events.js';
import type { DatasetRepository, StoredDataset } from './ports.js';

const changes = createEmitter<string>();

/** Avisa que los datasets de un juego cambiaron (se guardo o se borro uno). */
export const onDatasetsChanged = changes.subscribe;

const aDominio = (row: DatasetRow): StoredDataset => ({ ...row });

/**
 * Cache local de datasets.
 *
 * Es la capa 3 del diseno: la plantilla solo trae el puntero, esto guarda el
 * contenido ya descargado para que la segunda visita —o la misma sin red— no
 * vuelva a pedirlo. No hay validacion aqui: el contenido entra ya validado por
 * `@zenith/datasets`, y repetir el esquema en dos capas acaba en dos verdades.
 */
export function createDatasetRepository(database: ZenithDatabase = db): DatasetRepository {
  const table = database.datasets;

  return {
    async get(gameId, datasetId) {
      try {
        const row = await table.get([gameId, datasetId]);
        return row ? aDominio(row) : undefined;
      } catch (error) {
        throw toDataError(error, 'leer el dataset guardado');
      }
    },

    async list(gameId) {
      try {
        const rows = await table.where('gameId').equals(gameId).toArray();
        return rows.sort((a, b) => a.datasetId.localeCompare(b.datasetId)).map(aDominio);
      } catch (error) {
        throw toDataError(error, 'leer los datasets guardados');
      }
    },

    async save(dataset) {
      try {
        // La clave es [gameId+datasetId]: una version nueva reemplaza la fila
        // entera, que es justo lo que se quiere al refrescar.
        await table.put({ ...dataset });
        changes.emit(dataset.gameId);
      } catch (error) {
        throw toDataError(error, 'guardar el dataset');
      }
    },

    async remove(gameId, datasetId) {
      try {
        await table.delete([gameId, datasetId]);
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'borrar el dataset');
      }
    },

    async removeByGame(gameId) {
      try {
        await table.where('gameId').equals(gameId).delete();
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'borrar los datasets del juego');
      }
    },
  };
}

export const datasetRepository = createDatasetRepository();
