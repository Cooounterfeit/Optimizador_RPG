import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useParams } from 'react-router-dom';

import { hidratarPerfiles } from '@zenith/datasets';
import {
  GameTemplateSchema,
  type GameTemplate,
  type Item,
  type SkillSelection,
} from '@zenith/shared-types';

import { useDataset } from '../../datasets/useDataset';
import { gameCopy } from '../../game/copy';
import { getGameRepository } from '../../game/repositories';
import { isUuid } from '../../game/sources';
import { useGame, type GameState } from '../../game/useGame';
import {
  useInventory,
  type UseInventoryResult,
} from '../../inventory/useInventory';
import {
  useSkillSelection,
  type SkillSelectionStatus,
} from '../../skills/useSkillSelection';

export interface WorkspaceSkills {
  selection: SkillSelection;
  save: (next: SkillSelection) => Promise<void>;
  status: SkillSelectionStatus;
  error: string | null;
}

export interface OptimizerWorkspaceValue {
  /** Id del optimizador en la URL. */
  id: string;
  state: GameState;
  retry: () => void;
  template: GameTemplate | undefined;
  /**
   * Estado de la carga de `characters.json`.
   *
   * Los stats base de los personajes vienen de ese dataset. Si falla, el juego
   * sigue con lo que traiga la plantilla, pero la UI puede avisar en vez de
   * mostrar numeros vacios sin explicar por que.
   */
  charactersStatus: 'idle' | 'loading' | 'ready' | 'error';
  charactersError: string | null;
  sampleItems: Item[];
  /** Si el optimizador esta visible en el catalogo. */
  published: boolean;
  /**
   * Si un cambio guardado aqui se va a poder volver a leer. Vale false para un
   * optimizador abierto desde el catalogo: ver `saveTemplate`.
   */
  editable: boolean;
  /**
   * Guarda la plantilla y la deja aplicada en el acto, sin volver a cargar.
   *
   * Es el UNICO camino de escritura de la plantilla, y existe antes que
   * cualquier editor a proposito: los seis bloques que CFG-01 a CFG-11 van a
   * volver editables comparten este, en vez de que cada uno guarde a su manera.
   *
   * No pasa por `loading`: llamar a `retry` tras cada cambio vaciaria el
   * workspace entero y lo volveria a montar, un parpadeo por edicion.
   *
   * Lanza si la plantilla resultante no cumple el esquema. Quien edita decide
   * que hacer con el error; lo que no puede pasar es guardar algo que luego no
   * se pueda abrir.
   */
  saveTemplate: (next: GameTemplate) => Promise<void>;
  gameId: string;
  inventory: UseInventoryResult;
  skills: WorkspaceSkills;
}

const WorkspaceContext = createContext<OptimizerWorkspaceValue | null>(null);

/**
 * Datos que todas las secciones del workspace comparten.
 *
 * Vive aqui y no en cada pagina para que cambiar de seccion no vuelva a pedir
 * la plantilla ni a leer el inventario: es lo que hace que la navegacion no se
 * sienta como cargar una pagina. Solo cubre datos de lectura compartida; el
 * personaje elegido, el equipo puesto y el worker siguen viviendo en su
 * seccion.
 */
export function OptimizerWorkspaceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { id = '' } = useParams();
  const { state, retry } = useGame(id);
  const loaded = state.status === 'ready' ? state.template : undefined;

  /**
   * Lo editado en esta sesion, que manda sobre lo cargado hasta que llegue una
   * carga nueva. Una carga nueva siempre gana: viene del repositorio, donde ya
   * esta lo que se guardo.
   */
  const [edited, setEdited] = useState<GameTemplate | undefined>(undefined);
  useEffect(() => {
    setEdited(undefined);
  }, [loaded]);

  const template = edited ?? loaded;

  /**
   * Los stats base viven en `characters.json`, no en la plantilla.
   *
   * La plantilla es CONFIGURACION: lleva `id`, `name` y `assetKey` por personaje.
   * Los numeros (`hp`, `atk`, `def` y las curvas) son DATOS y se descargan.
   *
   * Se hidrata AQUI y no en cada pantalla por una razon medida: `teamContext`
   * hace `Object.entries(perfil?.base ?? {})` y revienta si el perfil no tiene
   * `base`. Un solo sitio donde se junta evita que una pantalla nueva se olvide
   * y reviente solo en produccion.
   *
   * Si el dataset no llega, la plantilla conserva lo que traiga: eso es
   * "tolerar y avisar". `charactersDataset.status` queda en `error` para que la
   * UI pueda decirlo.
   */
  const charactersRef = template?.datasets?.['characters'] ?? null;
  const charactersDataset = useDataset(
    template?.gameId ?? '',
    charactersRef ? 'characters' : null,
    charactersRef,
  );

  const hidratado = useMemo(() => {
    if (!template) return undefined;
    /**
     * Sin dataset —o sin perfiles— se devuelve la plantilla tal cual. Es
     * importante no crear un objeto nuevo en ese caso: el `template` se compara
     * por identidad en varios `useMemo` de abajo, y cambiarlo en cada render
     * los invalidaria todos.
     */
    if (!charactersDataset.content || !template.baseProfiles?.length) return template;
    return hidratarPerfiles(template, charactersDataset.content).template;
  }, [template, charactersDataset.content]);

  const plantilla = hidratado ?? template;
  const sampleItems = state.status === 'ready' ? state.sampleItems : [];
  const published = state.status === 'ready' ? state.published : false;

  /**
   * Se puede escribir cuando lo guardado se va a poder volver a leer por este
   * mismo id. `saveTemplate` guarda bajo `template.gameId` y `localSource` lee
   * por el id de la URL, asi que tienen que coincidir. Y el id no puede ser un
   * uuid, porque entonces `remoteSource` lo resuelve primero y taparia la copia
   * local con la version del servidor.
   *
   * Lo de arriba es otra forma de decir: un optimizador del catalogo todavia no
   * se edita aqui. Escribir en Supabase exige sesion, porque la politica RLS
   * cuelga de `auth.uid()`, y eso vive en la epica del hub.
   */
  const editable = plantilla !== undefined && id === plantilla.gameId && !isUuid(id);

  const saveTemplate = useCallback(async (next: GameTemplate) => {
    const parsed = GameTemplateSchema.safeParse(next);
    if (!parsed.success) throw new Error(gameCopy.errors.invalid);

    /**
     * Se guarda la plantilla SIN los `base` que vinieron del dataset.
     *
     * Si se guardara hidratada, el archivo local volveria a llevar los numeros
     * de los 138 personajes y se desharia la separacion en cada edicion. Los
     * `base` son datos y su sitio es `characters.json`.
     */
    const sinBase = {
      ...parsed.data,
      baseProfiles: parsed.data.baseProfiles?.map(({ base, ...resto }) => resto),
    } as GameTemplate;

    await getGameRepository().save({ id: parsed.data.gameId, template: sinBase });
    setEdited(sinBase);
  }, []);
  const inventory = useInventory(plantilla?.gameId);
  const { selection, save, status, error } = useSkillSelection(plantilla);

  const value: OptimizerWorkspaceValue = {
    id,
    state,
    retry,
    /**
     * Lo que consumen las pantallas es la plantilla HIDRATADA: con los stats
     * base puestos. Guardar sigue escribiendo la version ligera.
     */
    template: plantilla,
    charactersStatus: charactersDataset.status,
    charactersError: charactersDataset.error,
    sampleItems,
    published,
    editable,
    saveTemplate,
    gameId: plantilla?.gameId ?? '',
    inventory,
    skills: { selection, save, status, error },
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useOptimizerWorkspace(): OptimizerWorkspaceValue {
  const value = useContext(WorkspaceContext);
  if (!value) {
    throw new Error(
      'useOptimizerWorkspace must be used inside OptimizerWorkspaceProvider.',
    );
  }
  return value;
}
