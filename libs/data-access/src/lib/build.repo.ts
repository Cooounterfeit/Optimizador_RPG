import { db, type BuildRow, type ZenithDatabase } from './db.js';
import { DataAccessError, toDataError } from './errors.js';
import { createEmitter } from './events.js';
import type { BuildRepository } from './ports.js';
import { buildProblem, type NewSavedBuild, type SavedBuild } from './saved-build.js';

const changes = createEmitter<string>();

/** Avisa que cambiaron las builds de un juego. */
export const onBuildsChanged = changes.subscribe;

const nuevoId = (): string =>
  `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const aDominio = (row: BuildRow): SavedBuild => ({ ...row });

/**
 * Builds guardadas.
 *
 * Guardar NO equipa: son dos decisiones distintas. Una build es una foto que se
 * mira y se compara; equiparla es un acto aparte que cambia el personaje. GO lo
 * separa igual, y mezclarlo haria que guardar una prueba te cambiara la build
 * puesta.
 */
export function createBuildRepository(database: ZenithDatabase = db): BuildRepository {
  const table = database.builds;

  return {
    async list(gameId, profileId) {
      try {
        const rows = await table.where('[gameId+profileId]').equals([gameId, profileId]).toArray();
        // Mas recientes primero: lo ultimo que se guardo es lo que se busca.
        return rows.sort((a, b) => b.updatedAt - a.updatedAt).map(aDominio);
      } catch (error) {
        throw toDataError(error, 'leer las builds guardadas');
      }
    },

    async get(id) {
      try {
        const row = await table.get(id);
        return row ? aDominio(row) : undefined;
      } catch (error) {
        throw toDataError(error, 'leer la build');
      }
    },

    async create(build: NewSavedBuild) {
      const problema = buildProblem(build);
      if (problema) throw new DataAccessError(problema);
      const ahora = Date.now();
      const row: BuildRow = {
        ...build,
        id: nuevoId(),
        createdAt: ahora,
        updatedAt: ahora,
      };
      try {
        await table.put(row);
        changes.emit(row.gameId);
        return aDominio(row);
      } catch (error) {
        throw toDataError(error, 'guardar la build');
      }
    },

    async update(id, patch) {
      try {
        const actual = await table.get(id);
        if (!actual) throw new DataAccessError('Esa build ya no existe.');
        const siguiente: BuildRow = {
          ...actual,
          ...patch,
          // El id y la fecha de creacion no se tocan nunca: identifican la build.
          id: actual.id,
          createdAt: actual.createdAt,
          updatedAt: Date.now(),
        };
        if (!siguiente.name.trim()) throw new DataAccessError('A build needs a name.');
        await table.put(siguiente);
        changes.emit(siguiente.gameId);
        return aDominio(siguiente);
      } catch (error) {
        if (error instanceof DataAccessError) throw error;
        throw toDataError(error, 'actualizar la build');
      }
    },

    async duplicate(id) {
      try {
        const original = await table.get(id);
        if (!original) throw new DataAccessError('Esa build ya no existe.');
        const ahora = Date.now();
        const copia: BuildRow = {
          ...original,
          id: nuevoId(),
          name: `${original.name} (copy)`,
          createdAt: ahora,
          updatedAt: ahora,
        };
        await table.put(copia);
        changes.emit(copia.gameId);
        return aDominio(copia);
      } catch (error) {
        if (error instanceof DataAccessError) throw error;
        throw toDataError(error, 'duplicar la build');
      }
    },

    async remove(id) {
      try {
        const row = await table.get(id);
        await table.delete(id);
        if (row) changes.emit(row.gameId);
      } catch (error) {
        throw toDataError(error, 'borrar la build');
      }
    },

    async removeByGame(gameId) {
      try {
        await table.where('gameId').equals(gameId).delete();
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'borrar las builds del juego');
      }
    },
  };
}

export const buildRepository = createBuildRepository();
