import { GameTemplateSchema } from '@zenith/shared-types';

import { db, type GameRow, type ZenithDatabase } from './db.js';
import { DataAccessError, toDataError } from './errors.js';
import { createEmitter } from './events.js';
import type { GameInput, GameRepository } from './ports.js';

const changes = createEmitter<string>();

/** Avisa que un juego se guardo o se borro. */
export const onGamesChanged = changes.subscribe;

const parseTemplate = (input: GameInput): GameRow => {
  const result = GameTemplateSchema.safeParse(input.template);
  if (!result.success) {
    throw new DataAccessError('La plantilla del juego no es valida.', { cause: result.error });
  }
  if (result.data.gameId !== input.id) {
    throw new DataAccessError(
      `El id del juego ("${input.id}") no coincide con el de la plantilla ("${result.data.gameId}").`,
    );
  }
  return {
    id: input.id,
    template: result.data,
    updatedAt: Date.now(),
    forkedFrom: input.forkedFrom,
    cloud: input.cloud,
    syncedAt: input.syncedAt,
    remoteId: input.remoteId,
    shared: input.shared,
  };
};

export function createGameRepository(database: ZenithDatabase = db): GameRepository {
  const table = database.games;

  return {
    async list() {
      try {
        const rows = await table.toArray();
        return rows.sort((a, b) => b.updatedAt - a.updatedAt);
      } catch (error) {
        throw toDataError(error, 'leer los juegos');
      }
    },

    async get(id) {
      try {
        return await table.get(id);
      } catch (error) {
        throw toDataError(error, 'leer el juego');
      }
    },

    async save(game) {
      const row = parseTemplate(game);
      try {
        const previous = await table.get(row.id);
        const merged: GameRow = {
          ...row,
          forkedFrom: row.forkedFrom ?? previous?.forkedFrom,
          cloud: row.cloud ?? previous?.cloud,
          syncedAt: row.syncedAt ?? previous?.syncedAt,
          // `??` y no `||`: una vez guardado en la cuenta, un guardado que no
          // mencione el vinculo no lo pierde, pero pasar `shared: false`
          // expresamente si lo cambia a privado.
          remoteId: row.remoteId ?? previous?.remoteId,
          shared: row.shared ?? previous?.shared,
        };
        await table.put(merged);
        changes.emit(merged.id);
        return merged;
      } catch (error) {
        throw toDataError(error, 'guardar el juego');
      }
    },

    async unlinkRemote(id) {
      try {
        const row = await table.get(id);
        if (!row) return;
        const { remoteId: _fuera, shared: _tambien, ...resto } = row;
        await table.put(resto);
        changes.emit(id);
      } catch (error) {
        throw toDataError(error, 'desvincular el optimizador de la cuenta');
      }
    },

    /**
     * Marca el borrador local por `remoteId`, sin tocar la plantilla.
     *
     * Hace falta porque publicar o despublicar desde "mis optimizadores" solo
     * conoce la fila de la nube: no tiene el borrador ni su `gameId`, pero la
     * cabecera del editor lee `shared` de aqui. Sin esto, la nube decia una
     * cosa y la cabecera local la contraria hasta recargar.
     *
     * Si no hay borrador local no se crea uno: la nube ya sabe su estado, y
     * fabricar una fila local sin plantilla no serviria para abrir el editor.
     */
    async setSharedByRemote(remoteId, shared) {
      try {
        const row = await table.where('remoteId').equals(remoteId).first();
        if (!row) return;
        await table.put({ ...row, shared });
        changes.emit(row.id);
      } catch (error) {
        throw toDataError(error, 'actualizar la visibilidad del borrador');
      }
    },

    async remove(id) {
      try {
        /**
         * Los datasets y las builds se borran ANTES que el juego y en la misma
         * transaccion.
         *
         * Si solo se borrara la fila del juego, sus datasets y sus builds
         * quedarian para siempre: sin `gameId` que los reclame nadie los
         * volveria a leer, y tampoco habria forma de encontrarlos desde la
         * interfaz. `buildRepository.removeByGame` existia y nadie lo llamaba,
         * asi que la fuga estaba abierta por esta puerta y por `clearLocalData`.
         */
        await database.transaction(
          'rw',
          [database.games, database.datasets, database.builds, database.teams],
          async () => {
            await database.datasets.where('gameId').equals(id).delete();
            await database.builds.where('gameId').equals(id).delete();
            await database.teams.where('gameId').equals(id).delete();
            await table.delete(id);
          },
        );
        changes.emit(id);
      } catch (error) {
        throw toDataError(error, 'borrar el optimizador de la cache');
      }
    },

    async clearLocalData(gameId) {
      try {
        await database.transaction(
          'rw',
          [
            database.local_inventory,
            database.equipment,
            database.profile_base,
            database.level_history,
            database.skills,
            database.images,
            database.datasets,
            database.builds,
            database.teams,
          ],
          async () => {
            await database.local_inventory.where('gameId').equals(gameId).delete();
            await database.equipment.where('gameId').equals(gameId).delete();
            await database.profile_base.where('gameId').equals(gameId).delete();
            await database.level_history.where('gameId').equals(gameId).delete();
            await database.skills.delete(gameId);
            await database.images.where('gameId').equals(gameId).delete();
            await database.datasets.where('gameId').equals(gameId).delete();
            await database.builds.where('gameId').equals(gameId).delete();
            await database.teams.where('gameId').equals(gameId).delete();
          },
        );
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'borrar tus datos del juego');
      }
    },
  };
}

export const gameRepository = createGameRepository();
