import { z } from 'zod';

import { GameTemplateSchema } from './game-template.js';
import { ItemSchema } from './item.js';
import { SkillSelectionSchema } from './skills.js';
import { EffectSelectionSchema } from './effects.js';

/**
 * Restriccion dura sobre una estadistica.
 *
 *  min → tiene que llegar al menos a este valor (HU04).
 *  max → no puede pasarse de este valor. Es lo que modela un PRESUPUESTO:
 *        carga de equipo, capacidad de gemas, peso, coste.
 *
 * Se pueden usar las dos a la vez para exigir una ventana.
 */
export const ConstraintSchema = z.object({
  statId: z.string(),
  min: z.number().optional(),
  max: z.number().optional(),
  /** Anclada: se conserva al cambiar de objetivo o de preset. */
  pinned: z.boolean().optional(),
});

export type Constraint = z.infer<typeof ConstraintSchema>;

export const SolveRequestSchema = z.object({
  template: GameTemplateSchema,
  items: z.array(ItemSchema),
  profileId: z.string(),
  objectiveId: z.string(),
  constraints: z.array(ConstraintSchema),
  topN: z.number(),
  /** Habilidades elegidas. Sus efectos se suman como una pieza fija mas. */
  skills: SkillSelectionSchema.optional(),
  /**
   * Efectos activos (pociones, buffs, auras) con su nivel.
   *
   * Opt-in y vacio por defecto: sin esto el resultado es el de siempre. El
   * motor los resuelve a `stats`/`context` antes de los derivados (FG5); lo que
   * no este declarado en `extensions.effects` se ignora, para que un guardado
   * viejo no rompa una plantilla que cambio.
   */
  effects: z.array(EffectSelectionSchema).optional(),
  /**
   * Valores del contexto para esta busqueda: enemigo, modo de critico, nivel de
   * talento, interruptores. Las claves son ids SIN prefijo (los de
   * `template.context`); el motor les pone `ctx_` al exponerlas.
   *
   * Los que falten toman su valor por defecto. Los que sobren se ignoran, para
   * que un guardado viejo no rompa una plantilla que cambio.
   */
  context: z.record(z.string(), z.number()).optional(),
  /**
   * Conjuntos que esta busqueda OBLIGA a llevar, con su numero de piezas.
   *
   * Lo pone `solve` al partir por configuracion de conjunto; no lo escribe el
   * usuario. Existe para que cada particion busque solo builds que cumplen el
   * supuesto con el que se calculo su contexto: sin esto, una particion con el
   * interruptor encendido puntuaria builds que no llevan el conjunto con un
   * bono que no se han ganado.
   */
  requiredSets: z
    .array(z.object({ setId: z.string(), min: z.number(), max: z.number() }))
    .optional(),
  /**
   * Restriccion de que piezas puede llevar UNA ranura: `[slotId, ids]`.
   *
   * Es el mecanismo del reparto entre hilos. Para partir el trabajo sin
   * perder el optimo, cada hilo recibe un subconjunto DISJUNTO de las piezas
   * de una ranura; la union de lo que encuentra cada uno es el optimo global,
   * porque toda build tiene exactamente una pieza en esa ranura y cae en uno
   * solo de los trozos.
   *
   * Lo pone el coordinador, no el usuario.
   */
  slotRestriction: z.object({ slotId: z.string(), ids: z.array(z.string()) }).optional(),
  /**
   * Fijar el stat PRINCIPAL de una ranura: `{ slotId: statId }`.
   *
   * Es la decision mas comun al optimizar una pieza y la que no existia. Sin
   * esto, buscar una flor con `critRate_` de principal exploraba flores con
   * CUALQUIER principal, y el jugador tenia que revisar el podio a mano para
   * descartar las que no servian.
   *
   * Se expresa por ranura y no por pieza porque el jugador no sabe que piezas
   * tiene: sabe que quiere "la copa con bono de dano de ese tipo". El motor
   * traduce eso a las piezas cuyo `mainStatKey` coincide (`optimizer.ts`, al
   * construir candidatos) y las demas ni entran en la busqueda, con lo que
   * ademas explora mucho menos.
   *
   * Una pieza SIN `mainStatKey` (un arma, o un formato de inventario que no
   * separa principal de subtats) no cumple nunca: pedir un principal y recibir
   * una pieza que no declara ninguno seria justo el error que esto evita.
   */
  /**
   * Principales permitidos por ranura. Un string es una sola principal; un
   * array permite VARIAS en esa ranura (corona de CRIT Rate o CRIT DMG).
   */
  mainStatPin: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
  /**
   * Umbral ya alcanzado, para podar desde el primer nodo sin repetir trabajo.
   *
   * Debe ser una puntuacion REAL y factible: una inflada descartaria ramas que
   * contenian el optimo. Una desfasada y baja solo poda de menos.
   */
  umbralInicial: z.number().optional(),
  /**
   * Si el motor elige tambien la asignacion de habilidades.
   *
   * Por defecto `false`: la seleccion de `skills` se usa tal como vino y el
   * resultado es identico al de siempre. Solo `solveJoint` (4b) lo consume, y
   * solo tiene sentido cuando algun arbol declara presupuesto (fijo o por
   * nivel): sin limite no hay asignacion que optimizar.
   */
  optimizeSkills: z.boolean().optional(),
  /**
   * Valores del dataset del personaje, ya resueltos por ruta.
   *
   * POR QUE AQUI Y NO SE DESCARGA EN EL MOTOR
   * -----------------------------------------
   * El motor no tiene red ni sabe que es un dataset: recibe datos. Quien carga
   * el `talents.json` (o el que sea) es la app, que ya lo descarga y lo cachea.
   *
   * La clave es la MISMA ruta que declara `context.values[].from.path`
   * (`normal.charged.dmg`), y el valor es la serie completa por nivel de
   * talento. El motor elige la posicion con `ctx_talent_level`.
   *
   * Opcional y aditivo: si falta, cada contexto con `from` cae a su `default`,
   * que es el comportamiento anterior. Una plantilla sin `from` no nota nada.
   */
  talentValues: z.record(z.string(), z.array(z.number())).optional(),
});

export type SolveRequest = z.infer<typeof SolveRequestSchema>;

export const BuildResultSchema = z.object({
  score: z.number(),
  /** Una por ranura, en el orden de la plantilla. '' = ranura opcional vacia. */
  itemIds: z.array(z.string()),
  finalStats: z.record(z.string(), z.number()),
  /**
   * Valores derivados de ESTA build (`totalAtk`, `physicalBonus`, ...).
   *
   * `finalStats` lleva solo las estadisticas del personaje, una por stat de la
   * plantilla; los derivados van aqui para poder auditar por que gano sin
   * cambiar la forma de `finalStats`.
   */
  derivedStats: z.record(z.string(), z.number()).optional(),
  activeSets: z.array(
    z.object({
      setId: z.string(),
      name: z.string(),
      pieces: z.number(),
      tiers: z.array(z.string()),
    }),
  ),
  /**
   * Asignacion de habilidades que eligio el motor, para que la UI la muestre y
   * la aplique. Ausente cuando las habilidades fueron una entrada fija.
   */
  skills: SkillSelectionSchema.optional(),
});

export type BuildResult = z.infer<typeof BuildResultSchema>;

export const SolveStatsSchema = z.object({
  /** Producto de candidatos por ranura tras el filtro de dominancia. */
  totalCombinations: z.number(),
  /** Espacio que quedo realmente por explorar tras el filtro por cota. */
  searchSpace: z.number(),
  /** Candidatos descartados porque su mejor caso no alcanzaba al top N. */
  boundFiltered: z.number(),
  /** Combinaciones completas efectivamente evaluadas. */
  evaluated: z.number(),
  /** Nodos del arbol descartados por cota superior o por restriccion. */
  pruned: z.number(),
  /** Items eliminados por dominancia antes de empezar. */
  dominated: z.number(),
  candidatesPerSlot: z.array(
    z.object({
      slotId: z.string(),
      before: z.number(),
      after: z.number(),
    }),
  ),
  elapsedMs: z.number(),
  feasible: z.boolean(),
  /** false si la busqueda se detuvo por tiempo o cancelacion antes de terminar. */
  provenOptimal: z.boolean(),
  /**
   * Cuantas busquedas se hicieron para responder. Es 1 salvo que algun conjunto
   * cambie la formula, en cuyo caso el motor divide el problema por
   * configuracion y une los resultados. Sirve para auditar el coste.
   */
  partition: z.number().optional(),
  /** Estadisticas que el motor detecto que afectan al objetivo elegido. */
  relevantStats: z.array(z.string()),
  /**
   * Como se acoto el objetivo:
   *  'monotono'   → vector utopico evaluado en un punto (rapido).
   *  'intervalos' → aritmetica de intervalos sobre la caja del subarbol
   *                 (para objetivos no monotonos; igual de exacto, mas lento).
   */
  bound: z.enum(['monotono', 'intervalos']).optional(),
  /**
   * Aviso cuando la plantilla declara `monotonic: true` y el motor encontro que
   * el objetivo baja al subir alguna estadistica. El motor ya se protegio
   * (acoto por intervalos); el aviso es para que el autor corrija la plantilla.
   */
  monotonicWarning: z.string().optional(),
  /** Ejes colapsados por entrar en el objetivo de forma identica. */
  mergedDimensions: z.number(),
  /**
   * Contexto con el que se resolvio, ya recortado a sus rangos y con los
   * valores por defecto aplicados. Las claves son ids SIN prefijo.
   *
   * Existe para que el resultado sea auditable: "13.200 de dano" no significa
   * nada sin saber contra que enemigo y con que modo de critico. Va en las
   * estadisticas y no en cada build porque es el mismo para todas.
   */
  context: z.record(z.string(), z.number()).optional(),
  /** Piezas descartadas porque el perfil no cumple sus requisitos. */
  requirementFiltered: z.number(),
  /**
   * 'exacto'      → poda por cota; si termina, el optimo esta demostrado.
   * 'heuristico'  → ya no lo produce el motor (los objetivos no monotonos se
   *                 acotan por intervalos). Se conserva por compatibilidad con
   *                 resultados guardados.
   */
  mode: z.enum(['exacto', 'heuristico']),
  /**
   * Por que se paro antes de agotar el arbol, si es que se paro.
   *
   *  undefined  → termino sola: el arbol se recorrio entero.
   *  'tiempo'   → se alcanzo el limite configurado.
   *  'usuario'  → alguien pulso Detener.
   *
   * Importa distinguirlos porque el mensaje al usuario es distinto: un limite
   * alcanzado sugiere subirlo o restringir mas; una parada manual no sugiere
   * nada, la decision ya fue suya.
   */
  stoppedBy: z.enum(['tiempo', 'usuario']).optional(),
  /**
   * Cuentas de la busqueda conjunta de objetos y habilidades (`solveJoint`).
   * Ausente cuando solo se buscaron objetos.
   *
   *  'exhaustivo' → se probaron todas las asignaciones validas: optimo conjunto.
   *  'haz'        → arbol grande: mejor encontrado, sin promesa de optimo.
   */
  joint: z
    .object({
      mode: z.enum(['exhaustivo', 'haz']),
      allocations: z.number(),
      rounds: z.number(),
    })
    .optional(),
});

export type SolveStats = z.infer<typeof SolveStatsSchema>;

export const SolveResponseSchema = z.object({
  builds: z.array(BuildResultSchema),
  stats: SolveStatsSchema,
});

export type SolveResponse = z.infer<typeof SolveResponseSchema>;
