import { db, type TeamRow, type ZenithDatabase } from './db.js';
import { DataAccessError, toDataError } from './errors.js';
import { createEmitter } from './events.js';
import type { TeamRepository } from './ports.js';
import { teamProblem, uniqueAllies, type NewTeam, type Team } from './team.js';

const changes = createEmitter<string>();

/** Avisa que cambiaron los equipos de un juego. */
export const onTeamsChanged = changes.subscribe;

const nuevoId = (): string =>
  `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const aDominio = (row: TeamRow): Team => ({ ...row, allyIds: [...row.allyIds] });

/**
 * Equipos guardados.
 *
 * Guarda QUIEN va en cada equipo, no que lleva puesto: la build de un aliado
 * vive en `equipment` y es del personaje, no del equipo. Copiarla aqui haria que
 * vestir a alguien en un equipo no lo vistiera en otro.
 */
export function createTeamRepository(database: ZenithDatabase = db): TeamRepository {
  const table = database.teams;

  return {
    async list(gameId, profileId) {
      try {
        const rows = await table
          .where('[gameId+profileId]')
          .equals([gameId, profileId])
          .toArray();
        // Mas recientes primero: lo ultimo que se guardo es lo que se busca.
        return rows.sort((a, b) => b.updatedAt - a.updatedAt).map(aDominio);
      } catch (error) {
        throw toDataError(error, 'leer los equipos guardados');
      }
    },

    async get(id) {
      try {
        const row = await table.get(id);
        return row ? aDominio(row) : undefined;
      } catch (error) {
        throw toDataError(error, 'leer el equipo');
      }
    },

    async create(team: NewTeam) {
      /**
       * Se normalizan los aliados ANTES de validar: un `['a', 'a']` no es un
       * error del jugador, es un dato repetido que se colo. Un id vacio si lo es.
       */
      const limpio: NewTeam = { ...team, allyIds: uniqueAllies(team.allyIds) };
      const problema = teamProblem(limpio);
      if (problema) throw new DataAccessError(problema);

      const ahora = Date.now();
      const row: TeamRow = {
        ...limpio,
        name: limpio.name.trim(),
        id: nuevoId(),
        createdAt: ahora,
        updatedAt: ahora,
      };
      try {
        await table.put(row);
        changes.emit(row.gameId);
        return aDominio(row);
      } catch (error) {
        throw toDataError(error, 'guardar el equipo');
      }
    },

    async update(id, patch) {
      try {
        const actual = await table.get(id);
        if (!actual) throw new DataAccessError('Ese team no longer exists.');

        const siguiente: TeamRow = {
          ...actual,
          ...patch,
          // Id, juego y fecha de creacion no se tocan: identifican al equipo.
          id: actual.id,
          gameId: actual.gameId,
          createdAt: actual.createdAt,
          updatedAt: Date.now(),
          ...(patch.allyIds ? { allyIds: uniqueAllies(patch.allyIds) } : {}),
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        };
        const problema = teamProblem(siguiente);
        if (problema) throw new DataAccessError(problema);

        await table.put(siguiente);
        changes.emit(siguiente.gameId);
        return aDominio(siguiente);
      } catch (error) {
        if (error instanceof DataAccessError) throw error;
        throw toDataError(error, 'actualizar el equipo');
      }
    },

    async remove(id) {
      try {
        const row = await table.get(id);
        await table.delete(id);
        if (row) changes.emit(row.gameId);
      } catch (error) {
        throw toDataError(error, 'borrar el equipo');
      }
    },

    async removeByGame(gameId) {
      try {
        await table.where('gameId').equals(gameId).delete();
        changes.emit(gameId);
      } catch (error) {
        throw toDataError(error, 'borrar los equipos del juego');
      }
    },
  };
}

export const teamRepository = createTeamRepository();
