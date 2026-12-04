import { statReferences } from '@zenith/core-engine';
import { inventoryPointer } from '@zenith/inventory';
import type { GameTemplate } from '@zenith/shared-types';

/**
 * Las partes de una plantilla
 * ===========================
 * Un registro, no un componente con ocho secciones escritas a mano. Cada parte
 * declara como se llama, como contar lo que tiene, si el juego puede funcionar
 * sin ella, y como listar sus elementos para mostrarlos.
 *
 * La razon es lo que viene despues: CFG-01 a CFG-11 convierten estas partes en
 * editables, una por una. Con el registro, cada historia toca su propia entrada
 * y nada mas. Sin el, las once historias pelean por el mismo archivo.
 *
 * `required` no es decoracion: marca lo que el motor necesita para poder
 * buscar. Un juego sin conjuntos es perfectamente valido; uno sin objetivos no
 * sabe que maximizar.
 */

export interface BlockEntry {
  /** Lo que se ve en la primera columna. */
  name: string;
  /** El identificador tecnico, util para el autor que escribe formulas. */
  id: string;
  /** Una linea con lo que distingue a este elemento de sus hermanos. */
  detail: string;
  /**
   * Si algo mas de la plantilla depende de este elemento. Solo lo calculan los
   * bloques que pueden borrarse, porque es la pregunta que hay que responder
   * antes de ofrecer un boton de eliminar.
   *
   * `undefined` significa que este bloque no lo calcula, no que no se use.
   */
  usedIn?: number;
}

export interface ConfigBlock {
  id: string;
  /** Titulo de la seccion. */
  label: string;
  /** Una linea explicando para que sirve esta parte. */
  hint: string;
  /** Sin esto el optimizador no puede buscar. */
  required: boolean;
  /**
   * Si la lista se puede buscar y ordenar. Se declara aqui, como dato, para
   * que la pagina no tenga que saber de que bloque se trata: cuando otro
   * bloque crezca lo suficiente, es cambiar un booleano.
   */
  searchable?: boolean;
  /** Que decir cuando no hay nada. Sin esto se usa el texto generico. */
  empty?: string;
  entries: (template: GameTemplate) => BlockEntry[];
}

/** Para que una lista vacia no se vea igual que un dato ausente. */
const noName = (value: string | undefined, fallback: string): string =>
  value && value.trim() ? value : fallback;

/**
 * Lo que el bloque de inventario necesita leer, a traves del lector del
 * importador y no de un `parse` propio: si cambia el esquema del puntero, este
 * bloque lo sigue sin tocar nada.
 */
const inventoryPointerOf = inventoryPointer;

export const CONFIG_BLOCKS: ConfigBlock[] = [
  {
    id: 'stats',
    label: 'Stats',
    hint: 'The numbers a piece of gear can carry.',
    required: true,
    searchable: true,
    empty: 'You have not created any attributes yet. Create the first one.',
    entries: (t) =>
      t.stats.map((stat) => ({
        name: stat.name,
        id: stat.id,
        // Sin inventario a proposito: la pregunta del criterio es si la usan
        // las formulas y las restricciones de la PLANTILLA. Contar las piezas
        // diria "en uso" de casi todo y no ayudaria a decidir nada.
        usedIn: statReferences(t, stat.id).refs.length,
        detail: [
          stat.unit === 'percent' ? 'percent' : 'flat',
          stat.aggregate === 'multiply' ? 'multiplies' : 'adds up',
          stat.group ? `in ${stat.group}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })),
  },
  {
    id: 'slots',
    label: 'Slots',
    hint: 'Where gear goes. One piece per slot.',
    required: true,
    searchable: true,
    entries: (t) =>
      t.slots.map((slot) => ({
        name: slot.name,
        id: slot.id,
        detail: slot.optional ? 'can be left empty' : 'always filled',
      })),
  },
  {
    id: 'objectives',
    label: 'Objectives',
    hint: 'What the solver maximizes. Without one it has nothing to aim at.',
    required: true,
    searchable: true,
    entries: (t) =>
      t.objectives.map((objective) => ({
        name: objective.name,
        id: objective.id,
        detail: objective.formula,
      })),
  },
  {
    id: 'profiles',
    label: 'Characters',
    hint: 'The base a build is calculated from.',
    required: true,
    searchable: true,
    entries: (t) =>
      t.baseProfiles.map((profile) => ({
        name: profile.name,
        id: profile.id,
        /**
         * `base` puede faltar: en ese caso los numeros vienen del dataset al
         * cargar. Se dice explicitamente en vez de "0 base values", que sonaria
         * a perfil vacio.
         */
        detail: profile.base ? `${Object.keys(profile.base).length} base values` : 'base from dataset',
      })),
  },
  {
    id: 'derived',
    label: 'Derived values',
    hint: 'Numbers computed from other numbers.',
    required: false,
    searchable: true,
    entries: (t) =>
      t.derived.map((derived) => ({
        name: derived.name,
        id: derived.id,
        detail: derived.formula,
      })),
  },
  {
    id: 'sets',
    label: 'Set bonuses',
    hint: 'Extra stats for wearing several pieces of the same set.',
    required: false,
    searchable: true,
    entries: (t) =>
      t.sets.map((set) => ({
        name: set.name,
        id: set.id,
        detail:
          set.tiers.map((tier) => `${tier.pieces}pc`).join(' · ') || 'no tiers',
      })),
  },
  {
    id: 'constrainable',
    label: 'Constrainable stats',
    hint: 'Stats the user can put a minimum or maximum on.',
    required: false,
    entries: (t) =>
      t.constrainableStats.map((id) => ({
        name: noName(t.stats.find((stat) => stat.id === id)?.name, id),
        id,
        detail: t.stats.some((stat) => stat.id === id)
          ? ''
          : 'no stat with this id',
      })),
  },
  {
    id: 'context',
    label: 'Context',
    hint: 'Numbers that stay fixed for a whole search but belong to the world, not the character: enemy defence, crit mode, talent level.',
    required: false,
    searchable: true,
    empty: 'No context values. Without them the formulas can only use stats and the character.',
    entries: (t) => [
      ...Object.entries(t.context?.values ?? {}).map(([id, value]) => {
        const range =
          value.min !== undefined || value.max !== undefined
            ? `[${value.min ?? '−∞'}, ${value.max ?? '∞'}]`
            : 'no range';
        const options = value.options?.length
          ? ` · ${value.options.map((o) => o.label).join('/')}`
          : '';
        return {
          name: value.label,
          id: `ctx_${id}`,
          detail: `default ${value.default} · ${range}${options}`,
        };
      }),
      ...Object.entries(t.context?.conditionals ?? {}).map(([id, cond]) => ({
        name: cond.label,
        id: `cond_${id}`,
        detail: `switch · ${cond.default === 1 ? 'on' : 'off'} by default`,
      })),
    ],
  },
  {
    id: 'enemies',
    label: 'Enemies',
    hint: 'Named opponents, so the player picks one instead of typing numbers.',
    required: false,
    searchable: true,
    empty: 'No enemies yet. The player will have to type the context by hand.',
    entries: (t) =>
      (t.enemies?.presets ?? []).map((enemy) => ({
        name: enemy.name,
        id: enemy.id,
        detail: Object.entries(enemy.stats ?? {})
          .map(([key, value]) => `${key} ${value}`)
          .join(' · '),
      })),
  },
  {
    id: 'inventory',
    /**
     * Un solo bloque y no siete. Lo que se declara aqui es donde vive el
     * inventario del juego: que archivo lo trae, como se llaman sus ranuras y
     * sus estadisticas, que valores puede tener un stat principal. Sin esto el
     * importador no puede leer nada —lanza "the game does not declare inventory
     * rules"— y el optimizador solo sirve con las piezas que se teclean a mano.
     */
    label: 'Inventory',
    hint: 'Where the player’s gear is imported from. Without it, files cannot be read and pieces must be typed one by one.',
    required: false,
    empty: 'No inventory declared. Players can still add pieces by hand, but they cannot import a file.',
    entries: (t) => {
      const pointer = inventoryPointerOf(t);
      if (!pointer) return [];
      const rules = pointer.rules;
      return [
        {
          name: 'Import from',
          id: pointer.catalog ? 'embedded catalog' : (pointer.catalogUrl ?? ''),
          detail: [
            rules.format,
            // El autor necesita ver si su catalogo VIAJA con el juego o si
            // depende de una URL que puede desaparecer.
            pointer.catalog ? 'catalog travels with the file' : 'catalog loaded from a URL',
            `${Object.keys(rules.slots).length} slots`,
            `${Object.keys(rules.stats).length} stats`,
            `${Object.keys(rules.mainStats).length} main stats`,
          ].join(' · '),
        },
      ];
    },
  },
  {
    id: 'datasets',
    /**
     * Lo que la plantilla DESCARGA. Es dato de presentacion y de creacion, no de
     * calculo: los numeros que el solver evalua viven en la plantilla. Se dice
     * en el `hint` porque es la confusion mas cara de esta parte.
     */
    label: 'Datasets',
    hint: 'Extra content the game downloads: text, codex, catalogs. Numbers the solver uses stay in the template.',
    required: false,
    searchable: true,
    empty: 'No datasets declared. The optimizer works offline with what the template already has.',
    entries: (t) =>
      Object.entries(t.datasets ?? {}).map(([id, ref]) => ({
        name: id,
        id,
        detail: [
          ref.kind,
          `v${ref.version}`,
          ref.url,
          ref.sha256 ? 'checksum' : 'no checksum',
          ref.required ? 'required' : 'optional',
        ].join(' · '),
      })),
  },
];

/** Las partes que faltan y sin las cuales el optimizador no puede trabajar. */
export const missingRequired = (template: GameTemplate): ConfigBlock[] =>
  CONFIG_BLOCKS.filter(
    (block) => block.required && block.entries(template).length === 0,
  );
