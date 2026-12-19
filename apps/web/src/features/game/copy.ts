export const gameCopy = {
  eyebrow: 'Optimizer',
  demoEyebrow: 'Demo optimizer',
  demoNote:
    'This is a demo card from the mock catalog. Its game template is not available in this build, so the optimizer cannot be opened. The built-in demo card does have a playable template.',
  loading: 'Loading optimizer…',
  errorTitle: 'Could not load this optimizer',
  retry: 'Try again',
  backToAll: 'All optimizers',
  backToOptimizer: 'Back to optimizer',
  viewAllItems: 'View all items',
  browseCatalog: 'Browse catalog',
  counts: {
    stats: 'Stats',
    slots: 'Slots',
    sets: 'Sets',
    objectives: 'Objectives',
    characters: 'Characters',
  },
  cockpit: {
    published: 'Published',
    draft: 'Draft',
    character: 'Character',
    characterHint: 'The build is calculated for this profile.',
    changeCharacter: 'Change',
    /**
     * Nombres visibles de las claves del perfil que no son estadisticas.
     *
     * Es un MAPA, no cuatro campos: las claves las declara la plantilla
     * (`profileKnobs`) y aqui solo hay texto por defecto para las que no traen
     * `labels`. Lo que no este se muestra con su clave cruda: inventarle un
     * nombre a un dato que no conocemos seria peor que ensenar `etapa`.
     */
    profileKeyLabels: {
      constellation: 'Constellation',
      talent_auto: 'Normal attack',
      talent_skill: 'Skill',
      talent_burst: 'Burst',
    } as Record<string, string>,
    /**
     * Nombre de cada grupo del selector de objetivos.
     *
     * La clave es la HABILIDAD que declara la plantilla (`talentVars.abilities`,
     * `TalentVar.ability`); lo que no este aqui se muestra con su id crudo. Asi
     * un juego con `combo`/`ultimate` ve sus propios nombres y no los de otro.
     */
    objectiveGroups: {
      general: 'General',
      labels: {
        normal: 'Normal attacks',
        skill: 'Elemental skill',
        burst: 'Elemental burst',
      } as Record<string, string>,
    },
    chooseCharacter: 'Characters',
    chooseCharacterHint: 'Pick who the build is calculated for. Only the choice is stored; the numbers are recalculated.',
    characterLevelsError: 'Saved character levels could not be loaded.',
    /**
     * Filtros del selector. Los nombres de los grupos son los del juego que los
     * declara; si un juego no tiene elementos, esas cadenas no se usan.
     */
    filter: {
      search: 'Search by name',
      element: 'Element',
      weapon: 'Weapon',
      rarity: 'Rarity',
      clear: 'Clear filters',
      showing: '{n} of {total}',
      none: 'No character matches these filters.',
    },
    close: 'Close',
    objective: 'Objective',
    objectiveHint: 'What the solver will maximize.',
    /**
     * Marca de un objetivo limitado a un personaje.
     *
     * Existe para que se entienda por que un objetivo aparece con un personaje
     * y no con otro: sin la marca parece que la lista cambia sola.
     */
    forCharacter: 'for this character',
    currentStats: 'Current stats',
    statsHint: 'Base values for the selected character.',
    noStats: 'This game has no stats for this profile.',
    futureLevel: 'Future level',
    chooseLevel: 'Choose a level',
    maxLevel: 'Already at max level',
    noLevel: 'No level',
    level: 'Level',
    current: 'Current',
    projected: 'Projected',
    stat: 'Stat',
    sortByValue: 'Sort by value',
    sortByName: 'Sort by name',
    levelsUnavailable: 'Levels are not available for this game or profile.',
    levelHistory: 'Level history',
    setLevel: 'Set level',
    characterLevel: 'Character level',
    setLevelHint: 'The base stats are recalculated from the game curves for that level.',
    levelSet: (level: number) => `Level ${level} saved.`,
    levelUnavailable: 'That level cannot be derived from the game curves.',
    levelPointsMode: 'This game spends points per level, so the level is raised from the level-up control.',
    levelHistoryHint: 'Recorded base stats by level. Level up to compare past, present and future.',
    recordCurrentLevel: 'Record current level',
    recordedLevel: 'Current level recorded.',
    historyFutureLevel: 'Future level to compare',
    levelUp: 'Level up',
    levelUpTo: (level: number) => `Level up to ${level}`,
    noHistory: 'No history yet. Record your current level or level up to start.',
    pastLevel: 'Past level',
    noPastLevels: 'No earlier levels recorded.',
    choosePast: 'Choose an earlier level to compare.',
    noFuture: 'Future simulation is not available.',
    chooseFuture: 'Choose a level to compare.',
    historyLoading: 'Loading level history…',
    leveledUp: (level: number) => `Level ${level} saved.`,
    past: 'Past',
    present: 'Present',
    future: 'Future',
    historyUnavailable: 'Level history is not available for this profile.',
    historyError: 'Could not save the level history.',
    compareBuilds: 'Compare builds',
    buildA: 'Build A',
    buildB: 'Build B',
    identicalBuilds: 'These builds are identical.',
    onlyOneBuild: 'Only one build was found; there is nothing to compare.',
    difference: 'Difference',
    equipment: 'Equipment',
    sameEquipment: 'Same equipment',
    piecesDiffer: (count: number, total: number) =>
      `${count} of ${total} piece${total === 1 ? '' : 's'} differ`,
    buildAShort: 'A',
    buildBShort: 'B',
    score: 'Score',
    scoreWip: 'Work in progress',
    scoreWipNote: 'The breakdown by stat is not wired yet.',
    target: 'Target',
    constraints: 'Constraints',
    constraintsHint: 'Optional minimum and maximum rules for the build.',
    constraintStat: 'Stat',
    constraintKind: 'Rule',
    constraintValue: 'Value',
    constraintMin: 'Minimum',
    constraintMax: 'Maximum',
    constraintLeast: 'at least',
    constraintMost: 'at most',
    addConstraint: 'Add constraint',
    addCondition: 'Add condition',
    removeConstraint: 'Remove constraint',
    pinConstraint: 'Pin constraint',
    unpinConstraint: 'Unpin constraint',
    run: 'Run search',
    runHint: 'Runs locally in a Web Worker.',
    resultsCount: 'Results',
    resultsUnit: '×',
    resultsRange: '1–10',
    skills: 'Skills',
    skillsPoints: 'pts',
    freePoints: (count: number) => `${count} free pt${count === 1 ? '' : 's'}`,
    pointsOverBudget: (spent: number, budget: number) =>
      `Selection uses ${spent} points but only ${budget} are available. The search will use ${budget}.`,
    editSkills: 'Edit',
    noSkills: 'No skills selected.',
    noLimit: '0 = no limit',
    howItWorks: 'How it works',
    showSetup: 'Show setup',
    hideSetup: 'Hide setup',
    baseStats: 'Base stats',
    pieces: 'Pieces',
    noCharacter: 'No character',
    currentBuildPieces: (pieces: number, sets: number) => `${pieces} pieces · ${sets} sets`,
    nothingEquipped: 'Nothing equipped yet. Pick pieces in Character.',
    equipPieces: 'Open Character',
    keptFromCharacter: 'Read from Character',
    optimal: 'Optimal',
    stopped: 'Stopped',
    hitTimeLimit: 'Time limit',
    bestFound: 'Best found',
    equippedRow: 'Equipped',
    baseline: 'Baseline',
    alreadyOn: (name: string) => `Already on ${name}`,
    possible: 'possible',
    prunedShare: 'pruned',
    evaluatedNow: 'evaluated',
    discardedByBound: 'discarded by bound',
    dominatedItems: 'dominated items',
    deltaEquipped: 'Δ equipped',
    conditions: 'Conditions',
    conditionMet: 'meets the condition',
    conditionMissed: 'misses the condition',
    searchingTitle: 'Searching',
    searchingBody:
      'The search runs in this browser and never sends your inventory anywhere. It prunes every branch that cannot beat the best build found so far.',
    bestSoFar: 'Best so far',
    stopAndKeep: 'Stop and keep best',
    emptyTitle: 'No items yet',
    emptyBody:
      'This game has an inventory, but nothing is loaded. Add pieces in Inventory, import a GOOD file, or start with the sample set to try the search.',
    openInventory: 'Open Inventory',
    noFeasibleTitle: 'No feasible build',
    noFeasibleBody:
      'The search finished and every combination was pruned. These are the conditions with which it ran:',
    runWithoutConstraints: 'Run without constraints',
    editConstraints: 'Edit constraints',
    showResults: 'Show results',
    rowsShown: (shown: number, total: number) => `${shown} of ${total}`,
    runToSee: 'Run the search to see the best combinations of the items you own.',
    ready: 'Run an optimization',
    readyBody:
      'This is the workspace the solver will read: one character, one objective and your inventory.',
    optimize: 'Optimize build',
    optimizeNote: 'Runs locally in a Web Worker.',
    running: 'Optimizing build…',
    stop: 'Stop',
    stopNote:
      'The search keeps running if you change tabs. Stopping keeps the best build found so far.',
    timeLimit: 'Time limit',
    timeLimitHint:
      'Seconds the search may spend. 0 means no limit: it stops only when it proves the best build.',
    threads: 'Threads',
    threadsHint:
      'How many parts of the search run at once. More threads finish sooner on a machine with more cores. Starting a thread costs about a quarter of a second, so a very short search can be slower with more of them.',
    threadsAll: 'All ({n})',
    timeUnit: 'seconds',
    weapons: {
      title: 'Weapons to choose from',
      /** Sin nada marcado se usan todas: el estado vacio NO es "ninguna". */
      all: 'All {n} in use',
      chosen: '{n} selected',
      hintAll: 'Tick one to build around that weapon, or several to find which of them wins.',
      hintSome: 'The search only tries the weapons ticked here. Untick all to use every one again.',
      /** Un arma que lleva otro personaje: se avisa antes de quitarsela. */
      inUseTitle: 'Weapon in use',
      takenBy: (name: string) => `is equipped by ${name}. Taking it changes their build.`,
      takeIt: 'Take it anyway',
      cancel: 'Cancel',
      search: 'Search weapons',
      clear: 'Use all',
      rarity: '{n}-star',
      empty: 'You have no weapons in this slot yet.',
      noMatches: 'No weapon matches that search.',
      /** Para la barra, donde no cabe una frase. */
      allShort: 'Any',
      chosenShort: '{n} fixed',
    },
    /**
     * El equipo del jugador. "Gear" y no "Build" a proposito: la build del
     * personaje que se optimiza saldra de la busqueda; al aliado hay que
     * vestirlo a mano porque solo importa lo que su buff aporta.
     */
    team: {
      title: 'Team',
      hint: 'Pick who comes with you. Their buffs count only if they are on the team, and the buff value comes from the gear you give them here.',
      noBuild: 'no gear yet',
      pieces: '{n} pieces',
      gear: 'Gear',
      hide: 'Hide',
      noBuffs: 'no buffs declared',
    },
    /**
     * Que piezas entran en la busqueda. "Pool" y no "filters" a proposito: no
     * filtra lo que se ve, decide sobre que se calcula.
     */
    pool: {
      title: 'Items in the search',
      usable: '{n} of {total} usable',
      useEquipped: 'Also use gear equipped on other characters',
      leavingOut: '({n} left out)',
      excluded: '{n} excluded by hand',
      clearExcluded: 'Include again',
      pinMain: 'Pin a main stat',
      anyMain: 'Any',
      minLevel: 'Min artifact level',
    },
    /**
     * Builds guardadas. "Saved" y no "Builds" porque es lo que las distingue de
     * la build puesta: unas se guardan, la otra se lleva.
     */
    saved: {
      title: 'Saved builds',
      empty: 'No saved build yet. Run a search and save one from the results.',
      nameLabel: 'Build name',
      renameHint: 'Click to rename',
      pieces: '{n} pieces',
      missing: '{n} missing',
      compare: 'Compare',
      comparing: "Comparing two. Their stats are shown side by side in the sheet.",
      equip: 'Equip',
      duplicate: 'Duplicate',
      remove: 'Delete',
      saveCurrent: 'Save current build',
      saveAs: 'Save as build',
    },
    emptyInventoryTitle: 'Your inventory is empty',
    emptyInventoryBody: 'Add at least one item before running the solver.',
    missingProfiles: 'This template has no characters yet, so the solver has no base to calculate from.',
    missingObjectives: 'This template has no objectives yet, so the solver does not know what to maximize.',
    noFeasible: 'No combination meets the constraints. Relax a minimum and try again.',
    provenOptimal: 'This is the best possible combination with your items.',
    stoppedByUser: 'You stopped the search. This is the best build found so far.',
    stoppedByTime: 'The search hit the time limit. A better build may exist.',
    stoppedNoBuild: 'You stopped the search before it found a build. Try again or add more items.',
    cancelled: 'Search cancelled before it produced a result. Run it again when you are ready.',
    bestBuilds: 'Best builds',
    damage: 'Damage',
    layouts: {
      cards: 'Cards',
      compact: 'Compact',
      grid: 'Grid',
      label: 'Layout',
    },
    currentBuild: 'My build',
    currentBuildTitle: 'Current build',
    currentBuildScore: 'Score',
    currentBuildLoading: 'Calculating this build…',
    currentBuildNoResult: 'Run an optimization to compare it with the best one.',
    currentBuildEmpty:
      'Nothing equipped yet. Equip a build to see its final stats and how it compares with the optimum.',
    equip: 'Equip',
    equipped: 'Equipped',
    equipFailed: 'Could not equip this build.',
    evaluated: 'combinations evaluated',
    bestScore: 'best',
    best: 'Best',
    tiesBest: 'Ties the best',
    vsBest: 'vs. best',
    emptySlot: 'Empty',
    steps: [
      {
        title: 'Pick a character and an objective',
        body: 'Both come from the game template, not from hardcoded screens.',
      },
      {
        title: 'Load your inventory',
        body: 'Items stay in this browser. Add them by hand or import a GOOD file.',
      },
      {
        title: 'Run the solver',
        body: 'Branch and bound will prove the best combination of the items you own.',
      },
    ],
    inventory: 'Inventory',
    inventoryEmpty: 'No items yet. Add them by hand or import a GOOD file.',
    items: (count: number) => `${count} item${count === 1 ? '' : 's'}`,
    templateNotes: 'Template notes and limitations',
  },
  /**
   * Equipos guardados. "Team" y no "Party": es la palabra que usa el jugador al
   * elegir a quien lleva, y no implica que todos luchen a la vez.
   *
   * Vive al nivel de `gameCopy`, no dentro de `cockpit`: tiene pantalla propia
   * en el rail, igual que `inventory`.
   */
  teams: {
    title: 'Saved teams',
    lede: 'A team remembers who you bring, not what they wear. Gear belongs to each character.',
    create: 'New team',
    empty: 'No saved teams yet. Create one and pick who comes along.',
    needCharacter: 'Pick a character first: teams belong to the one you are optimizing.',
    noAllies: 'This game does not declare allies, so there is no team to save.',
    allies: '{n} of {max} allies',
    nameLabel: 'Team name',
    remove: 'Delete team',
  },
  context: {
    opponent: 'Against',
    custom: 'Custom',
    title: 'Context',
    setEffects: 'Set effects',
    presets: (count: number) => `${count} preset${count === 1 ? '' : 's'}`,
  },
  /**
   * Efectos temporales (pociones, buffs). Los nombres y las etiquetas de nivel
   * salen de la plantilla; esto es solo el respaldo cuando no los declara.
   */
  effects: {
    title: 'Effects',
    level: 'Level',
    choose: 'Add effect',
    empty: 'No effects selected.',
    remove: (name: string) => `Remove ${name}`,
    noModeled: 'No modeled effect',
    active: (count: number) => `${count} active`,
    ignored: (by: string) => `Ignored while ${by} is active`,
  },
  errors: {
    missing: 'No optimizer was requested.',
    notFound: 'This optimizer does not exist or is not published.',
    invalid: 'The game template is not valid.',
    unknown: 'Something went wrong while loading the optimizer.',
  },
} as const;
