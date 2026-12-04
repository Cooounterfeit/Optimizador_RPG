import { z } from 'zod';

/**
 * Equipo y buffs de aliados
 * =========================
 * Un optimizador de un solo personaje se queda corto: en la mayoria de juegos
 * gacha el dano depende de quien te acompaña. Zhongli da escudo, Bennett da
 * ataque, Kazuha da maestria.
 *
 * COMO SE MODELA SIN CICLOS
 * -------------------------
 * La clave es que el equipo es un GRAFO DIRIGIDO de buffs, no una formula
 * compartida. Cada aliado tiene una build FIJA y aporta unos numeros; el
 * personaje optimizado los recibe como constantes.
 *
 *   aliado (build fija)  ->  aporta  ->  receptor (se optimiza)
 *
 * Nunca al reves. Eso es lo que evita la circularidad: un aliado no se optimiza
 * aqui, ya esta resuelto.
 *
 * El flujo "uno por uno" del juego es exactamente esto, repetido: optimizas a
 * Hu Tao con el equipo fijo, guardas, cambias a Zhongli, y los otros tres ya
 * tienen build. Cada paso ve a los demas como constantes.
 */

/**
 * Un buff que un aliado emite.
 *
 * `target` decide a quien llega, y es la traduccion de los cuatro destinos de
 * GO a tres prefijos de contexto:
 *
 *   'self'   -> solo a el mismo        (GO: own)            -> premod_
 *   'team'   -> a todos, el incluido   (GO: teamBuff)       -> ctx_party_all_
 *   'others' -> a todos MENOS a el     (GO: notOwnBuff)     -> ctx_party_others_
 *
 * El cuarto destino de GO (`enemyDeBuff`) no es un buff de aliado: se modela
 * como valor del contexto del enemigo y vive en `context.values`.
 */
export const AllyBuffSchema = z.object({
  /** Id de la variable que expone el buff, sin prefijo. */
  id: z.string().min(1),
  /** Para que la UI lo muestre. */
  label: z.string().min(1),
  /**
   * A quien llega. Por defecto 'team': un buff de aliado casi siempre es para
   * el equipo entero, y 'self' explicitamente excluye a los demas.
   */
  target: z.enum(['self', 'team', 'others']).default('team'),
  /**
   * Formula del valor que aporta, en funcion de la build del aliado.
   *
   * Se evalua con SU plantilla y SU perfil, no con la del receptor. Ejemplo:
   * `0.24 * totalHp` para un escudo del 24 % del HP de Zhongli.
   */
  formula: z.string().min(1),
  /**
   * Si dos aliados dan el mismo buff, se toma el maximo en vez de sumar.
   *
   * Es una regla del juego, no del motor: muchos buffs de escudo y de ataque
   * no se acumulan. Se resuelve en el evaluador de equipo, antes de entregar
   * los valores al receptor.
   */
  stack: z.enum(['sum', 'max']).default('sum'),
});

export type AllyBuff = z.infer<typeof AllyBuffSchema>;

/**
 * Un miembro del equipo.
 *
 * `profileId` apunta a un perfil de la plantilla. Si el miembro es el personaje
 * que se optimiza, no aparece aqui: esta lista son solo los ALIADOS.
 */
export const AllySchema = z.object({
  /** Id del perfil base del aliado. */
  profileId: z.string().min(1),
  /** Buffs que emite, ya resueltos a formula sobre SU build. */
  buffs: z.array(AllyBuffSchema).default([]),
});

export type Ally = z.infer<typeof AllySchema>;

/**
 * Catalogo de buffs que puede aportar un aliado cualquiera.
 *
 * POR QUE ESTO EXISTE
 * -------------------
 * `allies` obliga a la plantilla a nombrar QUIEN es el aliado:
 *
 *   { "profileId": "Bennett", "buffs": [...] }
 *
 * Eso mete un personaje concreto en un fichero que es configuracion. Y ademas,
 * si el dataset añade un personaje, no puede ser aliado hasta que alguien edite
 * el JSON a mano.
 *
 * `allyBuffs` declara las FORMULAS, sin decir quien las cumple:
 *
 *   { "id": "burstAtkBonus", "formula": "min(ctx_burstAtkRatio * base_atk, 674)" }
 *
 * El jugador elige el perfil; si su burst expone `ATK Bonus Ratio`, el buff vale
 * lo suyo; si no, vale 0. El dato lo pone el dataset del personaje, no el JSON.
 *
 * POR QUE NO ES UN BUFF PARA TODOS
 * --------------------------------
 * Porque la formula se evalua con el perfil de CADA aliado. Un personaje sin ese
 * parametro en su burst da 0, que es la verdad: no aporta ese buff.
 */
export const AllyBuffDefSchema = AllyBuffSchema;

export type AllyBuffDef = z.infer<typeof AllyBuffDefSchema>;

/**
 * Definicion de equipo de la plantilla.
 *
 * `maxSize` es cuantos aliados caben. El juego de referencia usa 3, pero un
 * juego de 4 o de 6 solo cambia este numero.
 */
export const TeamDefSchema = z.object({
  maxSize: z.number().int().positive().default(3),
  /**
   * Si un buff no acumulable se queda con el maximo en vez de sumarse.
   *
   * Se declara por juego porque varia: en unos el escudo mas fuerte gana, en
   * otros se suman. El default es el mas comun (maximo para escudos).
   */
  stacking: z.enum(['sum', 'max']).default('max'),
});

export type TeamDef = z.infer<typeof TeamDefSchema>;
