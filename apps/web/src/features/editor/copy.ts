export const editorCopy = {
  create: {
    title: 'New optimizer',
    lede: 'Name the game you want to optimize. Stats, slots and formulas come next. Nothing here is final.',
    name: 'Game name',
    nameHint: 'What players call it.',
    description: 'Description',
    descriptionHint: 'Optional. One line on what this optimizer is for.',
    category: 'Genre',
    categoryHint: 'Optional. Groups it in the catalog filters.',
    submit: 'Create optimizer',
    pending: 'Creating…',
    cancel: 'Cancel',
    nameRequired: 'Give the game a name.',
    nameTooLong: 'The name cannot be longer than 100 characters.',
    nameChars:
      'The name can only contain letters, numbers, spaces and underscores.',
    nameTaken: 'You already have an optimizer with that name.',
    failed: 'Could not create the optimizer.',
    draftNote: 'It is saved in this browser only. Publishing it comes later.',
  },
  /**
   * Guardar en la cuenta.
   *
   * Dos guardados distintos conviven en esta pantalla y la copia tiene que
   * dejarlos claros, porque confundirlos hace perder trabajo: el del navegador
   * es automatico y privado, y el de la cuenta es a boton y puede ser publico.
   */
  save: {
    heading: 'This optimizer',
    first: 'Save to my account',
    again: 'Save changes',
    saving: 'Saving…',
    signIn: 'Sign in to save',
    signInWhy:
      'Saving needs an account, so the optimizer stays yours: only you and the admins can change or delete it.',
    unavailable: 'This install has no accounts set up, so there is nowhere to save.',
    whatTravels:
      'Only the optimizer travels: the attributes, the formulas and the rules. Your items stay in this browser, and you import them by JSON or add them by hand.',
    visibility: 'Choose how to save it',
    /**
     * Titulo del optimizador, para la fila de la nube.
     *
     * Se conserva de la otra rama: sin el, todos los optimizadores de un juego
     * salen en el catalogo con el nombre del juego.
     */
    titleLabel: 'Name in the catalog',
    titleHint:
      'What this optimizer is called. The game name is the fallback, which is fine when a game has only one.',
    privateLabel: 'Save for me',
    privateNote: 'It stays in your account and nobody else can open it.',
    sharedLabel: 'Make it public',
    sharedNote: 'It shows up in the catalog. Anyone can open it, and only you and the admins can change it.',
    explain: 'What does “{label}” do?',
    cancel: 'Cancel',
    savedPrivate: 'Saved in your account, visible only to you.',
    savedShared: 'Saved and shared with the community.',
    change: 'Change',
    failed: 'It could not be saved.',
    // El boton esta siempre en pantalla, asi que cada razon para no poder
    // guardar tiene que decirse. Un boton que desaparece no explica nada.
    checking: 'Checking the template.',
    // El dialogo es la unica pantalla que explica por que no se puede guardar,
    // porque el boton ya no se apaga: siempre se puede pulsar y siempre
    // contesta algo.
    dialogTitle: 'Save this optimizer',
    needAccountTitle: 'You need an account',
    needAccount:
      'To save your optimizer you must sign in, or create an account if you do not have one.',
    signInAction: 'Sign in',
    createAccount: 'Create an account',
    notReadyTitle: 'Not ready to save yet',
    close: 'Close',
    savedTitle: 'Saved',
    done: 'Done',
    blockedMissing: 'Still missing: {what}. An optimizer has to be complete before it goes to your account.',
    blockedErrors:
      'The report below has errors to fix first. Saving a template the engine rejects would publish something nobody can run.',
  },
  config: {
    created: 'Optimizer created. Now you can configure it.',
    eyebrow: 'Configuration',
    lede: 'Everything this optimizer is made of, and what the engine says about it.',
    // Sin "el boton de arriba": en una instalacion sin cuentas no hay ningun
    // boton, y la frase quedaba mintiendo en la unica pantalla que la lee.
    autosave:
      'Changes are written as you make them and stay in this browser. Saving to your account is a separate step.',
    stateTitle: 'State of the template',
    ready: 'This template has everything the solver needs. It can run.',
    notReady: 'The solver cannot run yet. These parts are still empty:',
    reportTitle: 'Engine report',
    recheck: 'Check again',
    checking: 'Checking…',
    noIssues: 'The engine found nothing to report.',
    withItems: 'Checked against the {n} items in this browser.',
    withoutItems:
      'No items loaded, so the checks that need your inventory were skipped, and the search space cannot be sized.',
    selfTests: 'Self tests',
    pass: '[pass]',
    fail: '[fail]',
    searchSpace: 'Search space',
    partitions: 'Set partitions to run',
    monotonic: 'Monotonic stats',
    unknown: 'n/a',
    required: 'required',
    empty: 'Nothing here yet.',
    search: 'Search by name',
    searchPlaceholder: 'Search…',
    sort: 'Sort',
    sortName: 'Name (A to Z)',
    sortTemplate: 'Order in the template',
    noMatches: 'No attribute matches that name.',
    matches: 'Showing {n} of {total}.',
    usedIn: 'used in {n}',
    unused: 'not used',
    readOnly:
      'This optimizer came from the catalog, so it cannot be edited here yet.',
    graphTitle: 'How the numbers connect',
    graphLede:
      'The same formulas, drawn in the shape they really have: from what the pieces add to the number you maximize. Press a node to follow its trail.',
    graphNoObjective: 'Declare an objective first: there is nothing to draw until then.',
    graphPickObjective: 'Objective',
  },
  stats: {
    add: 'Add attribute',
    cancel: 'Cancel',
    name: 'Name',
    nameHint: 'What players call it. The internal id is derived from it.',
    unit: 'Unit',
    unitFlat: 'Flat',
    unitPercent: 'Percent',
    unitHint: 'Flat is a plain number. Percent is shown with a % sign.',
    more: 'More options',
    aggregate: 'How it stacks across gear',
    aggregateSum: 'Adds up',
    aggregateMultiply: 'Multiplies',
    aggregateHint:
      'Two pieces with +30: adding up gives 60, multiplying gives 1.69. Getting this wrong changes every result, so it is set here and not later.',
    group: 'Group',
    groupHint: 'Optional. Which section of the character sheet it belongs to.',
    submit: 'Create attribute',
    pending: 'Creating…',
    created: 'Attribute created.',
    updated: 'Attribute updated.',
    edit: 'Edit',
    editing: 'Editing',
    save: 'Save changes',
    saveAnyway: 'Save anyway',
    delete: 'Delete',
    deleted: 'Attribute deleted.',
    deletedCascade: 'Attribute and everything that depended on it deleted.',
    deleteFailed: 'Could not delete the attribute.',
    deletingNow: 'Deleting…',
    deleteTitle: 'Delete {name}?',
    deleteIntro: '{n} things use it, so deleting it changes all of them.',
    deleteGone: 'Removed completely',
    deleteKept: 'Kept, without this value',
    deleteConfirm: 'Delete all of it',
    deleteBreaks:
      'After this the optimizer will not be able to run: {parts} would be left empty.',
    kindObjective: 'objective',
    kindDerived: 'derived value',
    aggregateWarning:
      'This changes how the stat combines across gear, and {n} things already use it. Every result will change. Save anyway?',
    nameRequired: 'Give the attribute a name.',
    nameTooLong: 'The name cannot be longer than 100 characters.',
    nameTaken: 'There is already an attribute with that name.',
    nameChars: 'The name has characters that are not allowed.',
    failed: 'Could not create the attribute.',
  },
  /**
   * Copy de los seis bloques que se editan igual. Lo que cambia entre ellos es
   * el sustantivo y alguna pista; la forma (crear, editar en la fila, borrar
   * con confirmacion) es la misma que ya usa `stats`, a proposito: un editor
   * que se comporta distinto en cada seccion obliga a aprender seis veces lo
   * mismo.
   */
  generic: {
    add: 'Add',
    submit: 'Create',
    pending: 'Creating…',
    created: 'Created.',
    updated: 'Updated.',
    editing: 'Editing',
    save: 'Save changes',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    deleted: 'Deleted.',
    deleteFailed: 'Could not delete it.',
    deletingNow: 'Deleting…',
    deleteTitle: 'Delete {name}?',
    deleteIntro: '{n} things use it, so deleting it changes all of them.',
    deleteGone: 'Removed completely',
    deleteKept: 'Kept, without this value',
    deleteConfirm: 'Delete all of it',
    deleteBreaks:
      'After this the optimizer will not be able to run: {parts} would be left empty.',
    failed: 'Could not save it.',
    nameRequired: 'Give it a name.',
    nameTaken: 'There is already one with that name.',
    idLabel: 'Technical id',
    idHint: 'Formulas use this, so it is derived from the name and does not change afterwards.',
    optional: 'Optional',
  },
  slots: {
    noun: 'slot',
    hint2:
      'The engine picks one piece per slot. A slot with no items makes the search impossible.',
    optionalHint: 'This slot may stay empty, which matters when there are budgets to respect.',
    itemsHere: '{n} items',
    noItems: 'no items',
    empty: 'No slots yet. A slot is every place where gear goes: weapon, helmet, ring…',
    deleteUnused: 'Nothing points at this slot, so it can go right away.',
  },
  sets: {
    noun: 'set',
    hint2:
      'Bonuses for wearing several pieces of the same family. The engine finds them on its own when it builds the loadout.',
    pieces: 'pieces grant',
    labelPlaceholder: 'label',
    addTier: 'Add tier',
    addEffect: 'Add effect',
    switches: 'This tier switches on',
    effectStat: 'Stat',
    empty: 'This game has no sets.',
    tierPieces: '{n} pieces',
    deleteUnused: 'No piece in the inventory belongs to it, so it can go right away.',
    deleteUsed: '{n} pieces in the inventory are in this set. They stop getting its bonus.',
  },
  profiles: {
    noun: 'character',
    hint2:
      'The values it starts from before wearing anything. You can have several —classes, characters, archetypes— and pick which one to optimize.',
    baseValues: '{n} base values',
    empty: 'No characters yet. Without one there is nothing to calculate from.',
    newName: 'New character',
    noFields: 'This character has no base values yet. Add a stat first.',
    deleteOk: 'The template keeps working: there are other characters.',
    deleteLast:
      'After this the optimizer will not be able to run: there would be no character left to calculate from.',
    /**
     * Textos del formulario de alta y edicion.
     *
     * La otra rama declara estas claves bajo el mismo `profiles`; se conservan
     * las dos tandas porque son de pantallas distintas: arriba, el editor
     * generico de listas; aqui, los campos del personaje.
     */
    add: 'Add character',
    name: 'Name',
    nameHint: 'What players call this character or class.',
    base: 'Base values',
    baseHint: 'What the character has before any gear. Leave a field empty and it counts as 0.',
    extra: 'Other base values',
    extraHint:
      'Values the engine reads but that are not attributes: level, weapon-type flags, curve inputs. They were kept from the imported template; edit them only if you know what they feed.',
    noStats: 'Create attributes first, so this character has values to fill in.',
    submit: 'Create character',
    pending: 'Creating…',
    cancel: 'Cancel',
    created: 'Character created.',
    updated: 'Character updated.',
    editing: 'Editing',
    save: 'Save changes',
    deleted: 'Character deleted.',
    deletedCascade: 'Character and its self tests deleted.',
    deleteFailed: 'Could not delete the character.',
    deletingNow: 'Deleting…',
    deleteTitle: 'Delete {name}?',
    deleteTests: '{n} self tests run with this character and will be deleted with it:',
    deleteBreaks:
      'This is the only character, so the optimizer will not be able to run until you add another.',
    deleteConfirm: 'Delete it',
    nameRequired: 'Give the character a name.',
    nameTooLong: 'The name cannot be longer than 100 characters.',
    nameTaken: 'There is already a character with that name.',
    nameChars: 'The name has characters that are not allowed.',
    notNumber: 'The base value of {name} is not a number.',
    failed: 'Could not save the character.',
  },
  objectives: {
    noun: 'objective',
    hint2: 'The number the solver maximizes. Without one it has nothing to aim at.',
    kindLinear: 'Linear',
    kindNonlinear: 'Non-linear',
    monotonic: 'Rises with every stat',
    monotonicHint:
      'A hint only. The engine proves the direction itself; if this says yes and the formula goes down with some stat, it warns.',
    decimals: 'Decimals',
    unit: 'Unit',
    description: 'What it answers',
    empty: 'No objectives yet. The solver cannot run without one.',
    newName: 'New objective',
    kind: 'Kind',
    formula: 'Formula',
    formulaHint:
      'What the solver maximizes, written in terms of the stats and intermediate values above.',
    formulaRequired: 'Write the formula the solver has to maximize.',
    formulaBad: 'The formula could not be read.',
    unknownVars: 'It uses names this template does not have: {names}.',
    deleteOk: 'The template keeps working: there are other objectives.',
    deleteLast:
      'After this the optimizer will not be able to run: there would be nothing to maximize.',
  },
  derived: {
    noun: 'intermediate value',
    hint2:
      'Numbers computed from other numbers, so the objective does not have to repeat them. Each one uses the ones before it.',
    formula: 'Formula',
    empty: 'No intermediate values. Only needed when a formula gets long.',
    newName: 'New value',
    cycle: 'This formula depends on itself, directly or through another value.',
    formulaRequired: 'Write what this value is.',
    formulaBad: 'The formula could not be read.',
    unknownVars: 'It uses names this template does not have: {names}.',
    deleteUnused: 'Nothing uses it, so it can go right away.',
    deleteUsed: 'These stop working without it: {names}.',
  },
  constrainable: {
    noun: 'constrainable stat',
    hint2:
      'Stats the player is allowed to put a minimum or a maximum on. The solver prunes whole branches with them, so they are not just filters.',
    pickStat: 'Stat',
    empty: 'No restrictions allowed yet.',
    pickFirst: 'Pick a stat first.',
    allUsed: 'Every stat can already be constrained.',
    removeIntro: 'Players will no longer be able to set a minimum or maximum on it.',
  },
  context: {
    addValue: 'Add context value',
    kindValue: 'A number',
    kindSwitch: 'A switch',
    defaultValue: 'Default',
    min: 'Minimum',
    max: 'Maximum',
    startOn: 'Starts',
    on: 'On',
    off: 'Off',
    idPlaceholder: 'enemyDef',
    valueHint:
      'Formulas see it as ctx_<id>. The range is not decoration: the engine clamps to it, so a value outside it is used at the edge instead of breaking the search.',
    switchHint:
      'Formulas see it as cond_<id> and it is 0 or 1. Inside if() it picks one branch, which keeps the fast bound.',
    idTaken: 'There is already a context value with that id.',
    badId: 'The id has to start with a letter or _ and use only letters, digits and _.',
    badNumber: 'One of the numbers cannot be read.',
    deleteUnused: 'Nothing uses it, so it can go right away.',
    deleteUsed: 'This stops working without it: {names}. Enemies that use it: {enemies}.',
  },
  enemies: {
    add: 'Add enemy',
    namePlaceholder: 'Warden',
    noContext: 'Declare some context values first: an enemy fills them in, it does not invent them.',
    deleteOk: 'Nothing breaks: players just stop seeing it in the list.',
  },
  /**
   * Puntero de inventario y datasets. El Maestro no tiene por que saber que el
   * puntero vive en `template.extensions.inventory`; el texto habla de "where
   * the gear comes from".
   */
  inventory: {
    add: 'Declare where gear comes from',
    edit: 'Edit where gear comes from',
    saved: 'Inventory rules saved.',
    none: 'no inventory declared',
    embedded: 'catalog travels with the file',
    needSource: 'Add a catalog URL, or import a catalog first: without one nothing can be read.',
    catalogUrl: 'Catalog URL',
    format: 'File format',
    weaponSlot: 'Weapon slot',
    rarities: 'Rarities',
    artifactMin: 'Artifact level min',
    artifactMax: 'Artifact level max',
    itemMin: 'Item level min',
    itemMax: 'Item level max',
    slots: 'Slots (key = id)',
    statsMap: 'Stats (key = id)',
  },
  datasets: {
    add: 'Declare a dataset',
    empty: 'No datasets declared. The template does not download anything.',
    kind: 'Kind',
    version: 'Version',
    url: 'URL',
    sha: 'sha256 (optional)',
    required: 'The game does not work without it',
    kindRequired: 'A dataset needs a kind: it decides how it is validated.',
    urlRequired: 'A dataset needs a URL.',
    preview: 'Preview coverage',
    previewOk: '{n} ids found in the dataset.',
    previewMissing: '{n} of them are not in this template and would not apply: {ids}',
    previewShape: 'That file does not look like a dataset: no ids found.',
    previewFailed: 'Could not download it (status {n}).',
    badUrl: 'Use a site path (/datasets/x.json) or an http(s) URL.',
    saved: 'Dataset saved.',
  },
} as const;
