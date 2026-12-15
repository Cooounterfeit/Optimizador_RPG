import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { currentLevel, withSkillBudget, teamContext } from '@zenith/core-engine';
import { talentsOf } from '@zenith/datasets';
import { slotsWithGroups } from '@zenith/shared-types';
import type {
  BuildResult,
  Constraint,
  EffectSelection,
  Equipment,
  Item,
  LayoutId,
  SolveRequest,
} from '@zenith/shared-types';

import { CharacterPickerDialog } from '../features/game/CharacterPicker';
import { useDataset } from '../features/datasets/useDataset';
import { gameCopy } from '../features/game/copy';
import { getInventoryRepository } from '../features/game/repositories';
import { useEquipment } from '../features/game/useEquipment';
import { withHitObjectives } from '../features/optimizer/hit-objectives';
import { useAllyEquipment } from '../features/game/useAllyEquipment';
import { useAllEquipment } from '../features/game/useAllEquipment';
import { useSavedBuilds } from '../features/game/useSavedBuilds';
import { nextBuildName } from '@zenith/data-access';
import {
  DEFAULT_INVENTORY_FILTER,
  itemsForSearch,
  ownersOf,
  withPinned,
  type InventoryFilter,
} from '../features/optimizer/inventory-filter';
import { useProfileBase } from '../features/game/useProfileBase';
import { buildSolveRequest } from '../features/optimizer/request';
import { equippedBuild, hasEquipped } from '../features/optimizer/equipped-build';
import { skillPoints } from '../features/optimizer/skill-points';
import { useOptimizer } from '../features/optimizer/useOptimizer';
import { computeConstraintImpact, type ConstraintImpact } from '../features/optimizer/constraints-impact';
import { evaluateObjectives, reevaluateBuilds, sameContext } from '../features/optimizer/reevaluate';
import {
  readPreferredLayout,
  resolveLayout,
  writePreferredLayout,
} from '../features/optimizer/layout-preference';
import { weaponRestriction, weaponSlotOf } from '../features/optimizer/weapon-choice';
import { resolveObjective } from '../features/optimizer/objective-list';
import { piecesFor } from '../features/optimizer/cockpit/TeamPicker';
import { SetupBar } from '../features/optimizer/cockpit/SetupBar';
import { SetupSheet } from '../features/optimizer/cockpit/SetupSheet';
import {
  EmptyInventoryPanel,
  RunningPanel,
  TemplateGapPanel,
} from '../features/optimizer/cockpit/ResultStates';
import { OptimizerResult } from '../features/optimizer/OptimizerResult';
import { useOptimizerWorkspace } from '../features/optimizer/workspace/OptimizerWorkspaceProvider';

/** Lista vacia estable: `inventory.items ?? []` crearia un array nuevo en cada render. */
const NO_ITEMS: Item[] = [];

const DEFAULT_RESULTS = '5';

const clampResults = (raw: string): number => {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return 5;
  return Math.min(10, Math.max(1, value));
};

/**
 * Seccion Optimize: la barra de setup pegada arriba y la lista de resultados.
 * Todo lo que se decide cabe en la barra; la hoja esconde lo que se edita poco
 * (personaje, equipo puesto y reglas completas).
 */
export function OptimizerPage() {
  const { id, template, sampleItems, inventory, skills, talentVarsOfProfile } =
    useOptimizerWorkspace();
  const inventoryForGame =
    template && inventory.loadedFor === template.gameId ? inventory.items : null;
  const { selection: skillSelection } = skills;
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [profileId, setProfileId] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [objectiveId, setObjectiveId] = useState('');
  const [constraints, setConstraints] = useState<Constraint[]>([]);
  /** Impacto por condicion ya medido; se descarta en cuanto cambian. */
  const [constraintImpact, setConstraintImpact] = useState<ConstraintImpact[] | null>(null);
  const handleConstraints = useCallback((next: Constraint[]) => {
    setConstraints(next);
    setConstraintImpact(null);
  }, []);
  const [deadlineSeconds, setDeadlineSeconds] = useState('0');
  /**
   * Hilos de busqueda. `''` = todos los del equipo, que es el defecto: lo que
   * duele es la espera, y una busqueda corta con el navegador ocupado gana a
   * una larga con el navegador fluido.
   */
  const [threads, setThreads] = useState('');
  const maxThreads = typeof navigator === 'undefined' ? 4 : (navigator.hardwareConcurrency || 4);
  const [resultsCount, setResultsCount] = useState(DEFAULT_RESULTS);
  /**
   * Contexto elegido por el jugador: enemigo, valores sueltos e interruptores.
   * Las claves son ids SIN prefijo; `buildSolveRequest` lo pasa tal cual y el
   * motor aplica los valores por defecto de lo que falte.
   */
  const [context, setContext] = useState<Record<string, number>>({});
  /**
   * Layout de presentacion elegido por el jugador para ESTE juego. Vive aparte
   * de la plantilla: cambiarlo no cambia la busqueda ni lo que ven los demas.
   */
  const [preferredLayout, setPreferredLayout] = useState<LayoutId | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    void readPreferredLayout(template?.gameId).then((saved) => {
      if (alive) setPreferredLayout(saved);
    });
    return () => {
      alive = false;
    };
  }, [template?.gameId]);

  const layout = useMemo(
    () => resolveLayout(template, preferredLayout),
    [template, preferredLayout],
  );

  /**
   * Plantilla con las ranuras de grupo expandidas segun el contexto actual.
   * Es la que se ensena: las builds traen un itemId por ranura efectiva.
   */
  const displayTemplate = useMemo(
    () => (template ? { ...template, slots: slotsWithGroups(template, context) } : undefined),
    [template, context],
  );

  const changeLayout = useCallback(
    (next: LayoutId) => {
      setPreferredLayout(next);
      void writePreferredLayout(template?.gameId, next);
    },
    [template?.gameId],
  );

  /**
   * Efectos activos: pociones, buffs, auras. Vacio = ninguno.
   *
   * Se guarda la eleccion, no su resultado: el motor los convierte en stats y
   * contexto en cada calculo. Cambiarlos invalida el resultado, igual que el
   * contexto, porque el podio viejo se calculo sin ellos.
   */
  const [effects, setEffects] = useState<EffectSelection[]>([]);
  /**
   * Armas marcadas para la busqueda. Vacio = todas.
   *
   * Una sola marcada significa "construye alrededor de esta"; varias, "dime
   * cual de estas gana". Las dos son la misma restriccion de ranura.
   */
  const [chosenWeapons, setChosenWeapons] = useState<string[]>([]);
  /**
   * La hoja de setup arranca ABIERTA.
   *
   * Antes se abria solo clicando la barra, y eso no lo descubre nadie: la
   * pantalla parecia no tener personaje, armas ni equipo hasta que alguien
   * acertaba a pulsar una zona que no dice que se puede pulsar. GO ensena esas
   * cuatro cosas de entrada; esto es lo mismo con otra piel.
   *
   * Se puede cerrar y la eleccion no se guarda: al volver a entrar se abre otra
   * vez, que es lo correcto para quien llega por primera vez.
   */
  const [sheetOpen, setSheetOpen] = useState(true);
  const [focusBlock, setFocusBlock] = useState<'character' | 'constraints' | 'weapons' | null>(null);
  const {
    phase,
    progress,
    result,
    ranFor,
    error: optimizerError,
    evaluation,
    evaluationError,
    run,
    evaluate,
    cancel,
    reset,
  } = useOptimizer();

  /**
   * Las builds ensenadas bajo el contexto ACTUAL, no bajo el de la busqueda.
   *
   * Cambiar de vista (critico, reaccion) no obliga a buscar otra vez: se
   * reevaluan las MISMAS builds con el contexto nuevo para ver cuanto harian
   * sin critico o con critico promedio. El orden de la busqueda no cambia; solo
   * los numeros.
   */
  const shownResult = useMemo(() => {
    if (!result || !ranFor) return result;
    if (sameContext(ranFor.context, context)) return result;
    try {
      return { ...result, builds: reevaluateBuilds(ranFor, context, result.builds) };
    } catch {
      return result;
    }
  }, [result, ranFor, context]);

  /**
   * Objetivos de la plantilla para una build abierta (panel de dano).
   *
   * Se cachea por build mientras el resultado y el contexto no cambien: sin
   * esto, cada re-render con la ficha abierta repetia la evaluacion entera.
   */
  const objectiveCache = useRef(new Map<string, Record<string, number>>());
  useEffect(() => {
    objectiveCache.current.clear();
  }, [ranFor, context]);
  const objectiveValues = useCallback(
    (build: BuildResult) => {
      if (!ranFor) return undefined;
      const key = build.itemIds.join('|');
      const cached = objectiveCache.current.get(key);
      if (cached) return cached;
      try {
        const values = evaluateObjectives(ranFor, context, build);
        objectiveCache.current.set(key, values);
        return values;
      } catch {
        return undefined;
      }
    },
    [ranFor, context],
  );

  const templateProfile =
    template?.baseProfiles.find((entry) => entry.id === profileId) ?? template?.baseProfiles[0];

  /**
   * Talentos del personaje activo, traducidos a lo que espera el motor.
   *
   * Solo se descarga si la plantilla declara ese dataset. Un juego que no lo
   * tenga —o una plantilla que no use `from`— no paga ninguna peticion: el hook
   * devuelve `idle` y `talentValues` queda `null`.
   */
  const talentsRef = template?.datasets?.['talents'] ?? null;
  const talentsDataset = useDataset(template?.gameId ?? '', talentsRef ? 'talents' : null, talentsRef);
  const talentValues = useMemo(
    () => talentsOf(talentsDataset.content, templateProfile?.name),
    [talentsDataset.content, templateProfile?.name],
  );

  /**
   * Variables de talento del personaje: una por parametro de sus habilidades.
   *
   * Las genera el provider desde la regla `talentVars` de la plantilla; aqui solo
   * se elige el personaje.
   */
  const talentVars = useMemo(
    () => talentVarsOfProfile(templateProfile?.name, templateProfile?.id),
    [talentVarsOfProfile, templateProfile?.name, templateProfile?.id],
  );

  /**
   * La plantilla que se calcula: con los objetivos de golpe del personaje.
   *
   * `talentValues` ya lleva los multiplicadores al motor, pero sin estos
   * objetivos nadie los nombra en una formula. Se generan de la regla
   * `talentVars` y se limitan al personaje con `scope`, para que el selector no
   * muestre los golpes de los otros 137.
   */
  const hitTemplate = useMemo(
    () => withHitObjectives(template ?? ({ objectives: [] } as never), talentVars, templateProfile?.id),
    [template, talentVars, templateProfile?.id],
  );
  const {
    base: profileBase,
    save: saveProfileBase,
    ready: profileBaseReady,
  } = useProfileBase(template?.gameId, templateProfile);
  const {
    equipment,
    save: saveEquipment,
    ready: equipmentReady,
  } = useEquipment(template?.gameId, templateProfile?.id, inventoryForGame);

  /**
   * Build de los aliados. Se lee aparte del equipo del personaje optimizado
   * porque el flujo "uno por uno" necesita a los demas ya resueltos.
   */
  const allyState = useAllyEquipment(template?.gameId, template);
  const allyEquipment = allyState.builds;
  /**
   * Aliados que el jugador lleva.
   *
   * Se guarda la eleccion y no se deriva de quien tiene build: estar en el
   * juego no es estar en el equipo. Un aliado con build pero no elegido no
   * aporta nada, y es lo correcto.
   *
   * Arranca con todos los declarados, que es el caso comun: una plantilla que
   * publica un equipo suele querer ese equipo entero.
   */
  const [chosenAllies, setChosenAllies] = useState<string[]>([]);
  useEffect(() => {
    const allies = template?.allies;
    if (!allies?.length) return;
    setChosenAllies((previo) =>
      previo.length ? previo : allies.slice(0, template?.team?.maxSize ?? 3).map((a) => a.profileId),
    );
  }, [template]);
  const [equipError, setEquipError] = useState<string | null>(null);

  const topN = clampResults(resultsCount);

  /**
   * Ranura de arma del juego y la restriccion que sale de lo marcado.
   *
   * Se calcula una vez y se usa en los DOS sitios que arman la peticion: la
   * busqueda y la evaluacion de lo que se ve. Si solo uno la aplicara, la
   * pantalla mostraria un numero calculado con todas las armas mientras la
   * busqueda usa las marcadas.
   */
  const weaponSlot = template ? weaponSlotOf(template) : undefined;

  /**
   * Al cambiar de personaje se descartan las armas marcadas que el nuevo no
   * puede empuñar.
   *
   * Si no, el jugador elige Ganyu, marca un arco, cambia a Bennett y la
   * restriccion sigue apuntando al arco: la busqueda no encontraria ninguna
   * combinacion y el motivo no estaria en pantalla.
   */
  useEffect(() => {
    if (!template || !templateProfile || !weaponSlot || chosenWeapons.length === 0) return;
    const validas = new Set(
      piecesFor(template, templateProfile.id, weaponSlot, inventory.items ?? NO_ITEMS).map(
        (i) => i.id,
      ),
    );
    const filtradas = chosenWeapons.filter((id) => validas.has(id));
    if (filtradas.length !== chosenWeapons.length) setChosenWeapons(filtradas);
  }, [template, templateProfile, weaponSlot, chosenWeapons, inventory.items]);
  /**
   * Memorizado a proposito: es un objeto nuevo en cada render, y las dos
   * peticiones son `useCallback` que dependen de el. Sin esto, cada render
   * invalidaria la peticion y las pantallas que dependen de ella entrarian en
   * un bucle de recalculo.
   */
  const restriction = useMemo(
    () => weaponRestriction(weaponSlot, chosenWeapons),
    [weaponSlot, chosenWeapons],
  );

  /**
   * Buffs del equipo.
   *
   * Se resuelven con la build que cada ALIADO tiene puesta, no con la del
   * personaje que se optimiza: un escudo depende del HP del que lo da.
   *
   * Solo cuentan los aliados ELEGIDOS: un personaje puede estar en el juego y
   * no en el equipo, y entonces sus buffs no aplican aunque tenga build.
   *
   * Devuelve tambien la plantilla con las variables de equipo DECLARADAS: el
   * motor solo compila formulas cuyas variables existen, y declararlas aqui
   * evita que el Maestro repita cada buff a mano.
   */
  const equipo = useMemo(() => {
    /** Hay equipo si la plantilla lo declara de cualquiera de las dos formas. */
    const hayEquipo = Boolean(template?.allies?.length || template?.allyBuffs?.length);
    if (!template || !hayEquipo || !inventory.items?.length) return undefined;
    const builds: Record<string, Record<string, string> | undefined> = {};
    /**
     * Con `allyBuffs` no hay lista fija: son aliados los perfiles que el jugador
     * eligio. Con `allies` se recorre la lista declarada.
     */
    const candidatos = template.allies?.length
      ? template.allies.map((a) => a.profileId)
      : chosenAllies;
    for (const profileId of candidatos) {
      // No elegido = no aporta, aunque tenga build puesta.
      if (!chosenAllies.includes(profileId)) continue;
      const build = allyEquipment[profileId];
      if (build) builds[profileId] = build;
    }
    if (Object.keys(builds).length === 0) return undefined;
    /**
     * Los ratios de talento de cada aliado: su burst declara `from` y sin la
     * serie la formula falla y el buff vale 0. Se resuelve por el NOMBRE del
     * perfil del aliado, igual que los del personaje activo.
     */
    const talentosDeAliado = (profileId: string) => {
      const perfil = template.baseProfiles.find((p) => p.id === profileId);
      /** El nombre visible lleva el arma pegada ("Bennett · Sword"): el dataset no. */
      const nombre = perfil?.name?.split('·')[0].trim() ?? profileId;
      /** `talentsOf` devuelve `null`; `teamContext` declara `undefined`. */
      return talentsOf(talentsDataset.content, nombre) ?? undefined;
    };
    const r = teamContext(template, inventory.items, builds, objectiveId, {}, { talentosDeAliado });
    return Object.keys(r.context).length ? r : undefined;
  }, [template, inventory.items, allyEquipment, objectiveId, chosenAllies, talentsDataset.content]);

  const partyContext = equipo?.context;
  /**
   * La plantilla con las variables de equipo declaradas, si hay equipo, y con
   * los objetivos de golpe del personaje.
   *
   * `hitTemplate` trae la plantilla hidratada mas los objetivos generados; de
   * ahi cuelga `equipo` para no perderlos al declarar los buffs del equipo.
   */
  const effectiveTemplate = equipo?.template ?? hitTemplate;

  /**
   * Peticion al motor con el estado completo del jugador. La usan la busqueda y
   * la evaluacion de la build actual: asi lo que se ve y lo que se calcula
   * salen del mismo sitio.
   */
  /**
   * Que piezas entran en la busqueda.
   *
   * Antes se mandaba el inventario entero, incluidas las piezas puestas en otro
   * personaje. Eso no daba un resultado incompleto: daba un resultado
   * INCORRECTO, porque proponia una build que no se puede montar sin desnudar a
   * alguien. Ahora se decide aqui y se dice cuantas quedan fuera.
   */
  const [pool, setPool] = useState<InventoryFilter>(DEFAULT_INVENTORY_FILTER);
  /**
   * Principal fijado por ranura: { slotId: statId }.
   *
   * No toca el inventario. Es una decision de ESTA busqueda: que principal
   * quiere el jugador en cada ranura. El motor descarta las piezas que no
   * cumplen antes de buscar, asi que ademas explora menos.
   */
  const [mainStatPin, setMainStatPin] = useState<Record<string, string | string[]>>({});

  /**
   * Quien lleva cada pieza. Se recalculan las builds de TODOS los perfiles que
   * tienen algo puesto, no solo de los aliados: una pieza puede estar en un
   * personaje que no es el equipo y ahi ya no esta disponible.
   *
   * `ready` entra en `canRun`: mientras se lee, el mapa esta vacio y el motor
   * propondria piezas que otro personaje lleva puestas. Se espera; repetir una
   * busqueda cuesta mas que esos milisegundos.
   */
  const allBuilds = useAllEquipment(template?.gameId, template);
  const ownersReady = allBuilds.ready;
  const owners = useMemo(
    () => ownersOf(allBuilds.builds, templateProfile?.id),
    [allBuilds.builds, templateProfile?.id],
  );

  /**
   * Las piezas que la busqueda puede tocar.
   *
   * El arma FIJADA se cuela aunque el filtro la descarte. Fijar un arma es una
   * decision explicita del jugador —"construye alrededor de esta"— y el filtro
   * por defecto esconde lo que llevan otros personajes. Sin esta excepcion, el
   * selector ofrecia la TTDS de Barbara, la fijaba, y la busqueda se quedaba con
   * cero armas: "No feasible build" cuando lo que pasaba es que el filtro habia
   * quitado justo el arma pedida.
   */
  const searchItems = useMemo(
    () =>
      withPinned(
        inventory.items ?? NO_ITEMS,
        itemsForSearch(inventory.items ?? NO_ITEMS, pool, owners),
        chosenWeapons,
      ),
    [inventory.items, pool, owners, chosenWeapons],
  );

  /**
   * Builds guardadas del personaje.
   *
   * Guardar no equipa, y equipar no guarda: son dos actos distintos. El jugador
   * espera poder guardar una prueba sin que cambie la build que lleva puesta.
   */
  const saved = useSavedBuilds(template?.gameId, templateProfile?.id);
  /** Builds marcadas para comparar. Como mucho dos, como en GO. */
  const [comparing, setComparing] = useState<string[]>([]);

  /**
   * Peticion al motor con el estado completo del jugador.
   *
   * La usan la busqueda, la evaluacion de la build actual y la hoja de
   * personaje: si cada pantalla armara la suya, lo que se ve y lo que se
   * calcula podrian separarse.
   */
  const buildRequest = useCallback((): SolveRequest | null => {
    if (!template || !templateProfile || !profileBaseReady) return null;

    return buildSolveRequest({
      // La plantilla con las variables de equipo ya declaradas, si hay equipo.
      template: effectiveTemplate ?? template,
      profileId: templateProfile.id,
      profileBase,
      items: searchItems,
      objectiveId,
      constraints,
      skills: skillSelection,
      topN,
      context,
      ...(effects.length ? { effects } : {}),
      ...(partyContext ? { partyContext } : {}),
      ...(restriction ? { slotRestriction: restriction } : {}),
      ...(Object.keys(mainStatPin).length ? { mainStatPin } : {}),
      /**
       * Los talentos del personaje. Sin esto, un objetivo con `from` cae a su
       * `default` (0) y el dano sale cero; con esto, cada personaje usa su
       * multiplicador real.
       */
      ...(talentValues ? { talentValues } : {}),
    });
  }, [
    template,
    effectiveTemplate,
    templateProfile,
    profileBaseReady,
    profileBase,
    searchItems,
    objectiveId,
    constraints,
    skillSelection,
    topN,
    context,
    effects,
    partyContext,
    restriction,
    mainStatPin,
    talentValues,
  ]);

  useEffect(() => {
    setProfileId('');
    setObjectiveId('');
    setConstraints([]);
    setMainStatPin({});
    setEffects([]);
    reset();
  }, [id, reset]);

  /**
   * El resultado pertenece a la peticion que lo produjo. Si cambia cualquiera de
   * las entradas de la busqueda, se descarta: mostrar el podio viejo junto a un
   * objetivo o un inventario nuevos es justo el bug de coherencia que se cierra.
   *
   * El inventario se compara por su contenido serializado (incluye stats y
   * nivel), no por identidad del array ni solo por ids: un objeto editado con el
   * mismo id tambien invalida. Cada `reload()` devuelve un array nuevo aunque
   * los objetos sean los mismos, y resetear en cada uno mataria una busqueda
   * recien lanzada (los avisos de escritura llegan con retraso).
   */
  const inventoryKey = useMemo(
    () => JSON.stringify(inventory.items ?? []),
    [inventory.items],
  );
  /**
   * El contexto tambien invalida el resultado: cambiarlo cambia los numeros, y
   * dejar el podio viejo junto a un enemigo nuevo seria mostrar una build
   * calculada contra otro enemigo. Se serializa con las claves ordenadas para
   * que el orden de insercion no dispare reinicios falsos.
   */
  const contextKey = useMemo(
    () =>
      JSON.stringify(
        Object.entries(context)
          .filter(([, value]) => Number.isFinite(value))
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      ),
    [context],
  );
  /**
   * Los efectos invalidan igual, y el ORDEN importa: en un grupo exclusivo gana
   * el primero, asi que reordenarlos puede cambiar el resultado. Se conserva.
   */
  const effectsKey = useMemo(
    () => JSON.stringify(effects.map(({ id, level }) => [id, level])),
    [effects],
  );
  useEffect(() => {
    reset();
  }, [profileId, objectiveId, constraints, inventoryKey, topN, contextKey, effectsKey, reset]);

  /**
   * "Mi build" se evalua sola cuando cambia el equipo, el perfil, el objetivo, la
   * base o el inventario. No se guardan sus numeros: se recalculan con las reglas
   * vigentes, igual que los del optimizador.
   */
  useEffect(() => {
    if (!equipmentReady) return;
    if (!hasEquipped(equipment)) return;
    const request = buildRequest();
    if (!request) return;
    evaluate(request, equipment);
  }, [equipment, equipmentReady, buildRequest, evaluate]);

  if (!template) return null;

  const profile = templateProfile ? { ...templateProfile, base: profileBase } : undefined;
  /**
   * Objetivo efectivo: el elegido si sigue disponible para este personaje, y
   * si no el primero de su lista. Se resuelve aqui y no solo en los
   * desplegables porque es este valor el que entra al motor: dejar que la
   * pantalla muestre uno y el calculo use otro es un desajuste invisible.
   */
  const objective = resolveObjective(template, templateProfile?.id, objectiveId);
  const resultObjective = ranFor
    ? template.objectives.find((entry) => entry.id === ranFor.objectiveId)
    : undefined;

  const items = inventory.items ?? NO_ITEMS;
  const inventoryLoaded = inventory.items !== null;

  /**
   * Guardar la build que se esta mirando.
   *
   * Se guarda tambien objetivo y contexto: sin ellos, el numero de la tarjeta no
   * se puede reproducir despues, porque el mismo personaje da otro resultado con
   * otro enemigo.
   */
  const saveBuild = (slots: Equipment, score?: number) => {
    void saved.save({
      name: nextBuildName(saved.builds),
      description: '',
      slots,
      ...(objective?.id ? { objectiveId: objective.id } : {}),
      ...(Object.keys(context).length ? { context } : {}),
      ...(effects.length ? { effects } : {}),
      ...(Object.keys(skillSelection).length ? { skills: skillSelection } : {}),
      ...(score === undefined ? {} : { score }),
    });
  };

  /**
   * Guardar una build del resultado.
   *
   * `BuildResult` trae `itemIds` (una por ranura, en el orden de la plantilla),
   * no un mapa ranura->pieza: hay que cruzarlo con `template.slots` antes de
   * guardar. Guardar el array tal cual dejaria una build que no se puede
   * equipar.
   */
  const saveResultBuild = (build: BuildResult) => {
    const slots: Equipment = {};
    template.slots.forEach((slot, i) => {
      const itemId = build.itemIds[i];
      if (itemId) slots[slot.id] = itemId;
    });
    saveBuild(slots, build.score);
  };

  /**
   * Marcar para comparar: como mucho dos.
   *
   * Con una tercera marcada se sustituye la mas antigua en vez de rechazarla:
   * el jugador que ya tiene dos y pulsa una tercera quiere comparar esa, no que
   * le digan que borre una antes.
   */
  const toggleCompare = (id: string) => {
    setComparing((previo) => {
      if (previo.includes(id)) return previo.filter((x) => x !== id);
      return previo.length >= 2 ? [previo[1], id] : [...previo, id];
    });
  };

  const templateGap =
    template.baseProfiles.length === 0 || template.objectives.length === 0;
  const canRun =
    items.length > 0 &&
    inventoryLoaded &&
    !loadingSamples &&
    profileBaseReady &&
    ownersReady &&
    Boolean(profile) &&
    Boolean(objective) &&
    phase !== 'running';

  const equipped =
    hasEquipped(equipment) && objective
      ? equippedBuild(template, equipment, evaluation, objective.id)
      : null;

  // Los puntos se derivan del nivel del perfil elegido; el presupuesto
  // declarado sigue siendo el tope duro (ver `withSkillBudget`).
  const points =
    template.skillTrees && template.skillTrees.length > 0
      ? skillPoints(
          withSkillBudget(template, profile ? currentLevel(template, profile) : null),
          skillSelection,
        )
      : undefined;

  const deadlineMs = (): number | undefined => {
    const seconds = Number.parseInt(deadlineSeconds, 10);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
  };

  /** Traduce las piezas de la build a ranuras y las guarda como equipo puesto. */
  const equip = async (build: BuildResult) => {
    if (!template || !profile) return;
    const slots: Equipment = {};
    template.slots.forEach((slot, index) => {
      slots[slot.id] = build.itemIds[index] ?? '';
    });

    setEquipError(null);
    try {
      await saveEquipment(slots);
    } catch (cause) {
      setEquipError(cause instanceof Error ? cause.message : gameCopy.cockpit.equipFailed);
    }
  };

  const loadSamples = async () => {
    if (!template || sampleItems.length === 0) return;
    setLoadingSamples(true);
    try {
      for (const item of sampleItems) {
        await getInventoryRepository().addItem(item, template.gameId);
      }
      await inventory.reload();
    } finally {
      setLoadingSamples(false);
    }
  };

  const start = (nextConstraints: Constraint[] = constraints) => {
    if (!template || !templateProfile || !profileBaseReady) return;
    /**
     * La hoja NO se cierra al buscar.
     *
     * Antes se cerraba, y dejaba al jugador sin ver al personaje ni al equipo
     * justo cuando sale el resultado — que es cuando quiere comprobar con quien
     * y con que arma se calculo. El resultado aparece debajo; no hace falta
     * hacerle sitio.
     */
    setFocusBlock(null);
    /**
     * Se reusa `buildRequest` en lugar de armar otra peticion aqui.
     *
     * Habia DOS sitios armando la misma peticion y ya se habian desincronizado
     * una vez (el contexto del enemigo se olvidaba en uno). Con las piezas de la
     * busqueda pasaba lo mismo: esta ruta mandaba `items`, el inventario entero,
     * mientras la evaluacion usaba lo filtrado. Una sola funcion hace imposible
     * que vuelvan a divergir.
     *
     * La unica diferencia es `constraints`, que llega como argumento: el boton
     * "Run without constraints" necesita buscar con la lista vacia sin borrar la
     * que el jugador tiene puesta.
     */
    const base = buildRequest();
    if (!base) return;
    const request = { ...base, constraints: nextConstraints };
    // `''` = todos; el worker lo resuelve contra `hardwareConcurrency`.
    run(request, deadlineMs(), threads === '' ? undefined : Number(threads));
  };

  const openSheet = (block: 'character' | 'constraints') => {
    setSheetOpen(true);
    setFocusBlock(block);
  };

  return (
    <div className="mx-auto max-w-[1560px] px-4 pb-10 pt-3">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1 pb-2">
        <p className="label-caps m-0">{gameCopy.eyebrow}</p>
        <h1 className="m-0 text-[16px] font-extrabold tracking-[-0.02em]">{template.name}</h1>
        {/*
          Checklist de preparacion: lo que falta se dice ANTES de pulsar Run, no
          se descubre cuando la busqueda no arranca.
        */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { ok: Boolean(objective), label: 'Target' },
            { ok: items.length > 0, label: 'Artifacts' },
            { ok: Boolean(templateProfile), label: 'Profile' },
          ].map((check) => (
            <span
              key={check.label}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] ${
                check.ok
                  ? 'border-line text-muted-foreground'
                  : 'border-[oklch(0.80_0.11_72)] text-[oklch(0.80_0.11_72)]'
              }`}
            >
              {check.ok ? '✓' : '!'} {check.label}
            </span>
          ))}
        </div>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
          {template.slots.length} slots · {template.sets.length} sets
        </span>
      </header>

      <SetupBar
        id={id}
        template={template}
        profile={profile}
        objectiveId={objective?.id ?? ''}
        onObjective={setObjectiveId}
        constraints={constraints}
        onConstraints={handleConstraints}
        skills={points}
        resultsCount={resultsCount}
        onResultsCount={setResultsCount}
        deadlineSeconds={deadlineSeconds}
        onDeadlineSeconds={setDeadlineSeconds}
        threads={threads}
        onThreads={setThreads}
        maxThreads={maxThreads}
        chosenWeapons={chosenWeapons}
        onOpenWeapons={
          weaponSlot
            ? () => {
                setSheetOpen(true);
                setFocusBlock('weapons');
              }
            : undefined
        }
        running={phase === 'running'}
        canRun={canRun}
        talentVars={talentVars}
        onRun={() => start()}
        onStop={cancel}
        sheetOpen={sheetOpen}
        onToggleSheet={() => {
          setFocusBlock(null);
          setSheetOpen((current) => !current);
        }}
        onChangeCharacter={() => setPickerOpen(true)}
      />

      <SetupSheet
        id={id}
        template={template}
        profile={profile}
        open={sheetOpen}
        focusBlock={focusBlock}
        objectiveId={objective?.id ?? ''}
        onObjective={setObjectiveId}
        constraints={constraints}
        onConstraints={handleConstraints}
        constraintImpact={constraintImpact}
        onComputeConstraintImpact={() => {
          const req = buildRequest();
          const base = result?.builds[0]?.score;
          if (!req || base === undefined) return;
          setConstraintImpact(computeConstraintImpact(req, base));
        }}
        weaponSlot={weaponSlot}
        chosenWeapons={chosenWeapons}
        onWeapons={setChosenWeapons}
        chosenAllies={chosenAllies}
        onAllies={setChosenAllies}
        allyBuilds={allyEquipment as Record<string, Equipment>}
        onAllyBuild={allyState.save}
        talents={
          template.skillTrees?.length
            ? { selection: skillSelection, onChange: (next) => void skills.save(next) }
            : undefined
        }
        pool={{
          filter: pool,
          onChange: setPool,
          owners,
          mainStatPin,
          onMainStatPin: setMainStatPin,
        }}
        saved={{
          builds: saved.builds,
          ready: saved.ready,
          error: saved.error,
          known: new Set(items.map((i) => i.id)),
          onEquip: (slots) => void saveEquipment(slots),
          onRename: (buildId, name) => void saved.rename(buildId, name),
          onDuplicate: (buildId) => void saved.duplicate(buildId),
          onRemove: (buildId) => void saved.remove(buildId),
          comparing,
          onCompare: toggleCompare,
          onSaveCurrent: () => saveBuild(equipment, result?.builds[0]?.score),
        }}
        equipment={equipment}
        items={items}
        equipmentReady={equipmentReady}
        evaluation={evaluation}
        skillsSelection={points ? skillSelection : undefined}
        skillPoints={points}
        running={phase === 'running'}
        onChangeCharacter={() => setPickerOpen(true)}
        context={context}
        onContext={setContext}
        effects={effects}
        onEffects={setEffects}
        onSaveBase={async (base) => {
          try {
            await saveProfileBase(base);
          } finally {
            reset();
          }
        }}
      />

      <div className="mt-2 flex min-w-0 flex-col gap-2.5">
        {optimizerError ? (
          <p
            role="alert"
            className="rounded-[2px] border border-[oklch(0.6_0.19_25)] px-3 py-2 text-[12px] text-[oklch(0.78_0.16_25)]"
          >
            {optimizerError}
          </p>
        ) : null}
        {equipError ? (
          <p
            role="alert"
            className="rounded-[2px] border border-[oklch(0.6_0.19_25)] px-3 py-2 text-[12px] text-[oklch(0.78_0.16_25)]"
          >
            {equipError}
          </p>
        ) : null}
        {phase === 'cancelled' ? (
          <p
            role="status"
            className="rounded-[2px] border border-line px-3 py-2 text-[12px] text-muted-foreground"
          >
            {gameCopy.cockpit.cancelled}
          </p>
        ) : null}
        {evaluationError ? (
          <p role="status" className="text-[12px] text-muted-foreground">
            {evaluationError}
          </p>
        ) : null}

        {templateGap ? (
          <TemplateGapPanel
            missingProfiles={template.baseProfiles.length === 0}
            missingObjectives={template.objectives.length === 0}
          />
        ) : phase === 'running' ? (
          <RunningPanel
            progress={progress}
            totalCombinations={result?.stats.totalCombinations}
            onStop={cancel}
          />
        ) : !inventoryLoaded ? (
          <p className="px-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {gameCopy.loading}
          </p>
        ) : items.length === 0 ? (
          <EmptyInventoryPanel
            id={id}
            canLoadSamples={sampleItems.length > 0}
            loadingSamples={loadingSamples}
            onLoadSamples={() => void loadSamples()}
          />
        ) : result && resultObjective ? (
          <OptimizerResult
            template={displayTemplate ?? template}
            objective={resultObjective}
            result={shownResult ?? undefined}
            items={items}
            equipment={equipment}
            onEquip={(build) => void equip(build)}
            onSave={saveResultBuild}
            equipped={equipped}
            constraints={ranFor?.constraints}
            profileName={profile?.name}
            expected={ranFor?.topN ?? topN}
            context={context}
            onContext={setContext}
            layout={layout.layout}
            allowedLayouts={layout.allowed}
            onLayoutChange={changeLayout}
            objectiveValues={objectiveValues}
            onRunWithoutConstraints={
              ranFor && (ranFor.constraints?.length ?? 0) > 0
                ? () => start([])
                : undefined
            }
            onEditConstraints={() => openSheet('constraints')}
          />
        ) : equipped && objective ? (
          <OptimizerResult
            template={displayTemplate ?? template}
            objective={objective}
            items={items}
            equipment={equipment}
            onEquip={(build) => void equip(build)}
            equipped={equipped}
            profileName={profile?.name}
            context={context}
            onContext={setContext}
            layout={layout.layout}
            allowedLayouts={layout.allowed}
            onLayoutChange={changeLayout}
          />
        ) : (
          <section className="rounded-[4px] border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="m-0 text-[16px] font-semibold tracking-[-0.01em]">
                {gameCopy.cockpit.bestBuilds}
              </h2>
            </div>
            <p className="mt-2 max-w-[62ch] text-[12.5px] text-muted-foreground">
              {gameCopy.cockpit.runToSee}
            </p>
          </section>
        )}
      </div>

      {profile ? (
        <CharacterPickerDialog
          template={template}
          currentId={profile.id}
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={(nextId) => {
            setProfileId(nextId);
            setPickerOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
