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

import { hidratarPerfiles, talentVarsOf, type TalentVar } from '@zenith/datasets';
import { inventoryRules, refreshItemStats } from '@zenith/inventory';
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
import { useInventoryCatalog } from '../../inventory/useInventoryCatalog';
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
  /**
   * Estado de la carga de los talentos.
   *
   * Solo se pide si la plantilla declara `talentVars`. Si falla, los objetivos
   * que dependen de un multiplicador caen a 0; la UI puede avisar en vez de
   * mostrar un dano de cero sin explicar por que.
   */
  talentsStatus: 'idle' | 'loading' | 'ready' | 'error';
  /**
   * Variables de talento de un personaje.
   *
   * Es una FUNCION y no un dato porque el personaje activo no vive aqui: lo
   * elige `OptimizerPage`. El provider solo tiene el dataset y la regla, que son
   * los dos ingredientes que no cambian al cambiar de personaje.
   *
   * Devuelve `null` cuando la plantilla no declara `talentVars`, el dataset no
   * llego o ese personaje no esta en el dataset.
   */
  talentVarsOfProfile: (nombre: string | null | undefined, perfilId?: string) => TalentVar[] | null;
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

  /**
   * El dataset de talentos solo se descarga si la plantilla declara `talentVars`.
   *
   * Un juego cuyos objetivos no dependen de multiplicadores de habilidad no paga
   * ninguna peticion: `null` deja el hook en `idle`.
   */
  const talentVarsRef = template?.talentVars
    ? (template.datasets?.[template.talentVars.dataset] ?? null)
    : null;
  const talentsDataset = useDataset(
    template?.gameId ?? '',
    talentVarsRef ? (template?.talentVars?.dataset ?? null) : null,
    talentVarsRef,
  );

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
     * Se guarda tal cual, sin tocar los `base`.
     *
     * Hubo un intento de quitarlos aqui para no reescribir los numeros que
     * vienen del dataset, y era peor: al crear un personaje en el editor, su
     * `base` recien escrito desaparecia al guardar. Se detecto con 4 tests en
     * rojo.
     *
     * Cuando de verdad se quiten los `base` de la plantilla, la hidratacion y el
     * guardado tendran que distinguir lo que vino del dataset de lo que escribio
     * el autor. Eso es una decision con su propia prueba, no un efecto colateral
     * de guardar.
     */
    await getGameRepository().save({ id: parsed.data.gameId, template: parsed.data });
    setEdited(parsed.data);
  }, []);
  /**
   * Las piezas guardadas conservan los stats del dia que se importaron. Con el
   * catalogo delante se recalculan al leerlas, asi una mejora del catalogo llega
   * a un inventario de 3.000 objetos sin pedirle a nadie que lo reimporte.
   * Solo se tocan las ARMAS: un artefacto guarda sus substats en la pieza.
   */
  const catalogoHook = useInventoryCatalog(plantilla);
  const catalogo = catalogoHook.status === 'ready' ? catalogoHook.catalog : null;
  const reglasInventario = useMemo(
    () => (plantilla ? inventoryRules(plantilla) : null),
    [plantilla],
  );
  const refrescarInventario = useCallback(
    (items: Item[]) =>
      catalogo && reglasInventario
        ? items.map((item) => refreshItemStats(item, catalogo, reglasInventario))
        : items,
    [catalogo, reglasInventario],
  );
  const inventory = useInventory(plantilla?.gameId, refrescarInventario);
  const { selection, save, status, error } = useSkillSelection(plantilla);

  /**
   * Variables de talento del personaje elegido.
   *
   * Se generan de la REGLA, no de una lista escrita: 138 personajes x ~22
   * parametros serian ~3.100 entradas en la plantilla, que es justo lo que se
   * quito de ahi.
   */
  const talentVarsOfProfile = useCallback(
    (nombre: string | null | undefined, perfilId?: string): TalentVar[] | null => {
      const regla = plantilla?.talentVars;
      if (!regla || !talentsDataset.content) return null;
      /**
       * El `base` del perfil entra aqui porque el ELEMENTO del golpe se deduce de
       * sus flags: `wt_catalyst` decide si su normal es fisico, y `sel_*` cual es
       * su elemento. Sin el, todos los golpes saldrian fisicos.
       *
       * OJO: se lee de `plantilla`, que es la HIDRATADA. La plantilla cruda no
       * lleva `base` (los numeros viven en `characters.json`), asi que leer de
       * ahi daria cero flags y cero elementos sin ningun error visible.
       */
      const perfil = plantilla?.baseProfiles?.find((p) => p.id === perfilId);
      const variables = talentVarsOf(talentsDataset.content, nombre, regla, {
        perfilId,
        scaling: plantilla?.statScaling,
        base: perfil?.base,
        infusions: plantilla?.infusions,
        alwaysElemental: plantilla?.alwaysElemental,
      });
      return variables.length ? variables : null;
    },
    [plantilla, talentsDataset.content],
  );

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
    talentsStatus: talentsDataset.status,
    talentVarsOfProfile,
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
