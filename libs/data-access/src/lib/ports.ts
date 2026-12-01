import type { Equipment, GameTemplate, Item, SkillSelection } from '@zenith/shared-types';

import type { GameRow } from './db.js';
import type { NewSavedBuild, SavedBuild } from './saved-build.js';
import type { NewTeam, Team } from './team.js';

/** Datos que se guardan de un juego. Las marcas de nube son opcionales. */
export interface GameInput {
  id: string;
  template: GameTemplate;
  forkedFrom?: string;
  cloud?: boolean;
  syncedAt?: number;
  /** La fila de `optimizers` que ya representa a este borrador. */
  remoteId?: string;
  /** Si esa fila esta compartida con la comunidad. */
  shared?: boolean;
}

/** Puerto de optimizadores. En F5 lo implementa Supabase; localmente es cache. */
export interface GameRepository {
  list(): Promise<GameRow[]>;
  get(id: string): Promise<GameRow | undefined>;
  save(game: GameInput): Promise<GameRow>;
  /**
   * Olvida la copia en la nube sin tocar el borrador.
   *
   * Existe como metodo propio porque `save` fusiona con `??`: pasarle
   * `remoteId: undefined` conserva el anterior, que es justo lo que hace falta
   * al guardar y justo lo contrario de lo que hace falta aqui.
   */
  unlinkRemote(id: string): Promise<void>;
  /**
   * Marca el borrador local que corresponde a una fila de la nube.
   *
   * Existe porque publicar desde "mis optimizadores" solo conoce la fila
   * remota: sin esto, el `shared` del borrador se queda como estaba y la
   * cabecera del editor muestra lo contrario de lo que dice la nube.
   *
   * No crea filas: si no hay borrador local, no hay nada que actualizar.
   */
  setSharedByRemote(remoteId: string, shared: boolean): Promise<void>;
  remove(id: string): Promise<void>;
  /** Borra el inventario, equipo, historial, habilidades e imágenes de un juego. */
  clearLocalData(gameId: string): Promise<void>;
}

/** CRUD del inventario local (ZO-55). */
export interface InventoryRepository {
  addItem(item: Item, gameId: string): Promise<void>;
  /**
   * Guarda muchas piezas de una vez.
   *
   * No es azucar: `addItem` hace una transaccion por pieza, y un inventario real
   * trae miles. Medido con 2594 artefactos, escribir de una en una tarda cerca
   * de tres minutos; en una sola transaccion es cuestion de segundos. Los ids
   * ya comprobados y renombrados los decide quien llama, que es quien conoce el
   * inventario existente.
   */
  addMany(items: Item[], gameId: string): Promise<void>;
  getAll(gameId?: string): Promise<Item[]>;
  getById(id: string): Promise<Item | undefined>;
  updateItem(item: Item, gameId: string): Promise<void>;
  removeItem(id: string): Promise<void>;
  /**
   * Borra varias de una vez.
   *
   * Existe por las acciones masivas: borrar 50 piezas una por una son 50
   * transacciones y 50 recargas de la lista, y el jugador ve la tabla parpadear
   * mientras tanto.
   */
  removeMany(ids: readonly string[]): Promise<void>;
  searchItems(query: string, gameId?: string): Promise<Item[]>;
  removeByGame(gameId: string): Promise<void>;
}

/** Equipo puesto, por juego y perfil (personaje). */
export interface EquipmentRepository {
  get(gameId: string, profileId: string): Promise<Equipment>;
  /**
   * Todas las builds del juego, por perfil.
   *
   * Existe para una pregunta concreta: que piezas lleva puesto ALGUIEN MAS. Sin
   * esto habria que preguntar perfil por perfil a sabiendas de que casi ninguno
   * tiene nada, y el optimizador necesita el mapa completo antes de buscar.
   */
  list(gameId: string): Promise<Record<string, Equipment>>;
  save(gameId: string, profileId: string, slots: Equipment): Promise<void>;
  removeProfile(gameId: string, profileId: string): Promise<void>;
  removeByGame(gameId: string): Promise<void>;
}

/** Builds guardadas con nombre. */
export interface BuildRepository {
  /** Las de un personaje, mas recientes primero. */
  list(gameId: string, profileId: string): Promise<SavedBuild[]>;
  get(id: string): Promise<SavedBuild | undefined>;
  create(build: NewSavedBuild): Promise<SavedBuild>;
  /**
   * Cambia nombre, descripcion o piezas. No toca `id` ni `createdAt`: son la
   * identidad de la build.
   */
  update(
    id: string,
    patch: Partial<Omit<SavedBuild, 'id' | 'gameId' | 'createdAt'>>,
  ): Promise<SavedBuild>;
  duplicate(id: string): Promise<SavedBuild>;
  remove(id: string): Promise<void>;
  removeByGame(gameId: string): Promise<void>;
}

/**
 * Equipos guardados con nombre.
 *
 * Guardan QUIEN va en el equipo, no que lleva puesto: eso vive en `equipment`.
 * Copiar las builds aqui daria dos verdades sobre el mismo personaje.
 */
export interface TeamRepository {
  /** Los de un personaje, mas recientes primero. */
  list(gameId: string, profileId: string): Promise<Team[]>;
  get(id: string): Promise<Team | undefined>;
  create(team: NewTeam): Promise<Team>;
  /** Cambia nombre o aliados. No toca `id`, `gameId` ni `createdAt`. */
  update(
    id: string,
    patch: Partial<Omit<Team, 'id' | 'gameId' | 'createdAt'>>,
  ): Promise<Team>;
  remove(id: string): Promise<void>;
  removeByGame(gameId: string): Promise<void>;
}

/** Valores base de un perfil modificados por el jugador (subir de nivel). */
export interface ProfileBaseRepository {
  get(gameId: string, profileId: string): Promise<Record<string, number> | undefined>;
  /**
   * Todas las bases del juego, por perfil.
   *
   * Existe por la pestaña de personajes: con 119 perfiles, preguntar uno por
   * uno son 119 viajes a IndexedDB para pintar una lista.
   */
  list(gameId: string): Promise<Record<string, Record<string, number>>>;
  save(gameId: string, profileId: string, base: Record<string, number>): Promise<void>;
  removeProfile(gameId: string, profileId: string): Promise<void>;
  removeByGame(gameId: string): Promise<void>;
}

/** Historial de estadisticas por nivel (SIM-03). */
export interface LevelHistoryRepository {
  list(gameId: string, profileId: string): Promise<LevelSnapshot[]>;
  recordLevel(
    gameId: string,
    profileId: string,
    level: number,
    base: Record<string, number>,
  ): Promise<LevelSnapshot[]>;
  removeLevel(gameId: string, profileId: string, level: number): Promise<LevelSnapshot[]>;
  clear(gameId: string, profileId: string): Promise<void>;
}

export interface LevelSnapshot {
  level: number;
  base: Record<string, number>;
  at: string;
}

/** Habilidades elegidas en un juego (SIM-05). */
export interface SkillsRepository {
  load(gameId: string): Promise<SkillSelection>;
  save(gameId: string, selection: SkillSelection): Promise<void>;
}

/** Imagenes de objetos y retratos. */
export interface ImagesRepository {
  get(gameId: string): Promise<ImageMap>;
  set(gameId: string, key: string, data: string): Promise<void>;
  remove(gameId: string, key: string): Promise<void>;
  import(gameId: string, images: ImageMap): Promise<number>;
  removeByGame(gameId: string): Promise<void>;
  copy(fromGameId: string, toGameId: string): Promise<void>;
}

export type ImageMap = Record<string, string>;

/** Preferencias sueltas (`local_settings`). */
export interface SettingsRepository {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Un dataset cacheado en la base local. */
export interface StoredDataset {
  gameId: string;
  datasetId: string;
  kind: string;
  version: string;
  sha256?: string;
  content: unknown;
  fetchedAt: number;
}

/**
 * Datasets descargados, para leerlos sin red.
 *
 * Es cache, no fuente de verdad: si falta o esta viejo se vuelve a descargar.
 * Por eso no hay `update`: `save` reemplaza la fila entera con la version nueva.
 */
export interface DatasetRepository {
  get(gameId: string, datasetId: string): Promise<StoredDataset | undefined>;
  list(gameId: string): Promise<StoredDataset[]>;
  save(dataset: StoredDataset): Promise<void>;
  remove(gameId: string, datasetId: string): Promise<void>;
  removeByGame(gameId: string): Promise<void>;
}
