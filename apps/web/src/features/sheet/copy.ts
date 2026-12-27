export const sheetCopy = {
  eyebrow: 'Character sheet',
  loading: 'Loading the character sheet…',
  errorTitle: 'Could not load this optimizer',
  retry: 'Try again',
  character: 'Character',
  changeCharacter: 'Change character',
  level: 'Level',
  noLevel: 'No level',
  noProfiles: 'This game does not define characters, so there is nothing to equip yet.',
  noObjectives: 'This game does not define objectives yet, so a build cannot be scored.',
  noTalents: 'This game does not define talents yet.',
  equipment: 'Equipment',
  equipmentHint: 'Pick a piece per slot. The numbers are recalculated by the engine; only the choice is stored.',
  emptySlot: 'Empty',
  removeAll: 'Remove all',
  openInventory: 'Open inventory',
  emptyInventoryTitle: 'Your inventory is empty',
  emptyInventoryBody: 'Add pieces to your inventory before dressing this character.',
  /**
   * Etiquetas de las pestanas, POR ID.
   *
   * Ya NO son la lista de pestanas: que pestanas existen lo decide la plantilla
   * (`sheetSectionsOf`) y esto es solo el texto de cada una. Una plantilla sin
   * niveles no pinta "Level & history" aunque la cadena exista aqui.
   */
  tabs: {
    label: 'Character sheet',
    equipment: 'Equipment & stats',
    levels: 'Level & history',
    talents: 'Talents',
    ranks: 'Ranks',
  },
  /**
   * Texto largo del personaje: no vive en la plantilla, sale del dataset.
   *
   * `others` son las entradas del dataset que no se desbloquean a un rango
   * (pasivas, notas): no llevan numero y se listan aparte.
   */
  codex: {
    loading: 'The game text dataset is not loaded yet.',
    empty: 'This character has no text in the dataset.',
    others: 'Other talents',
  },
  /**
   * Bloque de rangos ("constelaciones", etapas, ...).
   *
   * `prefix` es solo el rotulo de cada boton: el NUMERO de rangos y el nombre
   * del bloque salen de la plantilla y de su dataset, no de aqui.
   */
  ranks: {
    label: 'Ranks',
    prefix: 'C',
    none: 'None',
    unavailable: 'This game does not track ranks for this character, so only the text is shown.',
  },
  objectives: 'Objectives',
  stats: 'Final stats',
  derived: 'Calculated',
  sets: 'Active sets',
  noSets: 'No set bonuses active.',
  requirementsTitle: 'Requirements not met',
  requirement: (item: string, need: string, stat: string) => `${item} requires ${need} ${stat}`,
  budgetTitle: 'Over budget',
  budget: (name: string, used: string, max: string) => `${name}: ${used} of ${max}`,
  score: 'Score',
  calculating: 'Calculating…',
  evaluationFailed: 'Could not evaluate this build.',
  saveFailed: 'Could not save this slot.',
  picker: {
    title: (slot: string) => `Choose a piece for ${slot}`,
    search: 'Search pieces…',
    empty: 'No pieces in your inventory fit this slot.',
    clear: 'Leave empty',
    close: 'Close',
    equippedElsewhere: 'Equipped in another slot',
    /** Pieza que lleva otro personaje: se avisa antes de quitarsela. */
    takenBy: (name: string) => `is equipped by ${name}. Taking it changes their build.`,
    takeIt: 'Take it anyway',
    cancel: 'Cancel',
  },
} as const

/**
 * Nombre visible de cada clase de rango segun el `kind` que declare el dataset.
 *
 * El dato viene del dataset ("constellation", "stage", "rank"...). El que no
 * este aqui se muestra CRUDO: inventar una traduccion para un tipo que no
 * conocemos seria peor que ensenar el id.
 */
export const RANK_KIND_LABELS: Record<string, string> = {
  constellation: 'Constellation',
}
