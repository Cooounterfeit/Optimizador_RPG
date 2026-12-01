import Dexie, { type Table } from 'dexie';

import type { Equipment, GameTemplate, Item, SkillSelection } from '@zenith/shared-types';

/** Una pieza del inventario local, atada al juego al que pertenece. */
export interface InventoryRow extends Item {
  gameId: string;
  updatedAt: number;
}

/** Preferencia suelta (ZO-54: `local_settings` con key y value). */
export interface SettingRow {
  key: string;
  value: unknown;
}

/**
 * Cache local de un optimizador publicado. La fuente de verdad es Supabase
 * (`optimizers`); aca solo se guarda una copia para leer sin red.
 */
export interface GameRow {
  id: string;
  template: GameTemplate;
  updatedAt: number;
  forkedFrom?: string;
  cloud?: boolean;
  syncedAt?: number;
  /**
   * La fila de `optimizers` que corresponde a este borrador, si ya se guardo
   * en la cuenta. Sin esto cada clic en guardar dejaria un optimizador nuevo
   * en la nube, porque el id local es un slug y el de Supabase un uuid: no hay
   * forma de reconocer que son el mismo.
   */
  remoteId?: string;
  /**
   * Si la copia de la nube esta compartida con la comunidad. Se guarda aqui
   * para que la cabecera pueda decir en que estado esta sin consultar la red
   * cada vez que se abre la pantalla.
   */
  shared?: boolean;
}

/** Equipo puesto por un personaje (perfil) de un juego. */
export interface EquipmentRow {
  gameId: string;
  profileId: string;
  slots: Equipment;
  updatedAt: number;
}

/** Valores base de un perfil que el jugador cambio subiendo de nivel. */
export interface ProfileBaseRow {
  gameId: string;
  profileId: string;
  base: Record<string, number>;
  updatedAt: number;
}

/** Un nivel registrado del historial de estadisticas (SIM-03). */
export interface LevelRow {
  gameId: string;
  profileId: string;
  level: number;
  base: Record<string, number>;
  at: string;
}

/** Habilidades elegidas en un juego (SIM-05). */
export interface SkillsRow {
  gameId: string;
  selection: SkillSelection;
}

/** Imagen de un objeto o retrato, por juego y clave normalizada. */
export interface ImageRow {
  id: string;
  gameId: string;
  key: string;
  data: string;
  updatedAt: number;
}

/** Una build guardada con nombre. Ver `saved-build.ts` para el modelo. */
export interface BuildRow {
  id: string;
  gameId: string;
  profileId: string;
  name: string;
  description: string;
  slots: Equipment;
  objectiveId?: string;
  context?: Record<string, number>;
  skills?: SkillSelection;
  score?: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * Un equipo guardado con nombre.
 *
 * `allyIds` son los aliados ELEGIDOS, no todos los que tienen build: estar en el
 * juego no es estar en el equipo. El lider va aparte porque es el personaje que
 * se optimiza; `allyIds` son los que aportan.
 *
 * Los aliados son OPCIONALES: un equipo con solo el lider es valido (y es lo que
 * hay hoy la primera vez que se abre un personaje).
 */
export interface TeamRow {
  id: string;
  gameId: string;
  /** El personaje que se optimiza. */
  profileId: string;
  name: string;
  allyIds: string[];
  createdAt: number;
  updatedAt: number;
}

/**
 * Un dataset ya descargado y cacheado, para no volver a pedirlo sin red.
 *
 * `content` se guarda como OBJETO y no como string: IndexedDB lo estructura
 * igual, y asi la lectura no tiene que parsear cada vez que una pantalla pide
 * el dataset. El coste de espacio es el mismo.
 */
export interface DatasetRow {
  gameId: string;
  datasetId: string;
  kind: string;
  version: string;
  sha256?: string;
  content: unknown;
  fetchedAt: number;
}

/** Base local del navegador. Una sola instancia por nombre. */
export class ZenithDatabase extends Dexie {
  local_inventory!: Table<InventoryRow, string>;
  local_settings!: Table<SettingRow, string>;
  games!: Table<GameRow, string>;
  equipment!: Table<EquipmentRow, [string, string]>;
  profile_base!: Table<ProfileBaseRow, [string, string]>;
  level_history!: Table<LevelRow, [string, string, number]>;
  skills!: Table<SkillsRow, string>;
  images!: Table<ImageRow, string>;
  builds!: Table<BuildRow, string>;
  datasets!: Table<DatasetRow, [string, string]>;
  teams!: Table<TeamRow, string>;

  constructor(name = 'zenith') {
    super(name);
    this.version(1).stores({
      local_inventory: 'id, gameId, slot, updatedAt',
      local_settings: 'key',
      games: 'id, updatedAt',
      equipment: '[gameId+profileId], gameId',
      level_history: '[gameId+profileId+level], gameId',
      skills: 'gameId',
      images: 'id, gameId, key',
    });
    this.version(2).stores({
      profile_base: '[gameId+profileId], gameId',
    });
    /**
     * v3: builds con nombre.
     *
     * Indice por `[gameId+profileId]` para listar las de un personaje sin
     * recorrer la tabla: es la consulta que hace la pantalla cada vez que se
     * abre. El indice por `gameId` suelto sirve para borrar un juego entero.
     */
    this.version(3).stores({
      builds: 'id, gameId, [gameId+profileId]',
    });
    /**
     * v4: datasets descargados.
     *
     * Clave compuesta `[gameId+datasetId]` porque el id del dataset lo elige el
     * autor de la plantilla ("codex", "strings") y no es unico entre juegos.
     * El indice por `gameId` suelto sirve para borrar un juego entero.
     */
    this.version(4).stores({
      datasets: '[gameId+datasetId], gameId',
    });
    /**
     * v5: indice por `remoteId` en `games`.
     *
     * Publicar desde "mis optimizadores" solo conoce la fila de la nube, asi
     * que hay que encontrar el borrador local por su `remoteId`. Sin indice
     * eso es un recorrido completo de la tabla en cada cambio de visibilidad.
     *
     * Es una version nueva y no una edicion de la v1 a proposito: la v1 ya pudo
     * ejecutarse en navegadores reales, y Dexie no reaplica un esquema que ya
     * se aplico.
     */
    this.version(5).stores({
      games: 'id, updatedAt, remoteId',
    });
    /**
     * v6: equipos con nombre.
     *
     * El plan original decia "v5 para teams", y era falso: la v5 ya es el indice
     * por `remoteId`. Una version no se puede declarar dos veces con tiendas
     * distintas, asi que los equipos van en la siguiente.
     *
     * Indice `[gameId+profileId]` para listar los equipos de un personaje sin
     * recorrer la tabla; `gameId` suelto para borrar un juego entero.
     */
    this.version(6).stores({
      teams: 'id, gameId, [gameId+profileId]',
    });
  }
}

/** Fabrica de bases: las pruebas usan un nombre propio para no compartir estado. */
export const createDb = (name = 'zenith'): ZenithDatabase => new ZenithDatabase(name);

/** Instancia de la app. */
export const db = createDb();
