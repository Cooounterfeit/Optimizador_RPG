import { z } from 'zod';

import { ContextDefSchema } from './context.js';
import { DatasetRefsSchema } from './datasets.js';
import { EffectSelectionSchema } from './effects.js';
import { AllyBuffDefSchema, AllySchema, TeamDefSchema } from './team.js';
import { EnemiesDefSchema } from './enemies.js';
import { ItemSchema } from './item.js';
import { LevelingDefSchema } from './leveling.js';
import { SkillSelectionSchema, SkillTreeDefSchema } from './skills.js';

/** Una estadistica del juego (Vida, ATQ%, Prob. Critico, Defensa...). */
export const StatDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** 'flat' se suma tal cual; 'percent' se muestra con %. */
  unit: z.enum(['flat', 'percent']),
  /**
   * Como se combinan los aportes de varias piezas.
   *
   *  'sum'      (por defecto) se suman: 30 + 30 = 60.
   *  'multiply' se multiplican como factores: 30 y 30 dan 1,30 x 1,30 = 1,69.
   *
   * El segundo modo existe porque muchos juegos distinguen dos familias de
   * modificadores. En ciertos ARPG, "increased" suma y "more" multiplica;
   * tratar los "more" como sumas da resultados equivocados.
   *
   * Ojo: una estadistica 'multiply' llega a las formulas ya como MULTIPLICADOR
   * (1,69), no como porcentaje. Se escribe `dano * more`, no `dano * (1 + more/100)`.
   */
  aggregate: z.enum(['sum', 'multiply']).optional(),
  /**
   * PRESENTACION: grupo en la hoja de personaje ("Atributos", "Ofensiva",
   * "Defensa"...). El motor lo ignora.
   */
  group: z.string().optional(),
  /**
   * PRESENTACION: el derivado que representa a esta estadistica cuando se
   * ensena al jugador.
   *
   * `finalStats` guarda el acumulado interno, que no siempre es el numero que
   * el jugador llama por ese nombre: una estadistica puede ser "lo que suman
   * las piezas" mientras el valor real se obtiene aplicando la base y un
   * porcentaje, que es justo lo que hace un derivado.
   *
   * Sin este campo, el panel pinta el acumulado y el jugador ve una cifra que
   * no reconoce; comparar con otra herramienta parece entonces una diferencia
   * enorme que no existe.
   *
   * Vive aqui, junto a las formulas, porque es el mismo tipo de dato: que stat
   * significa que cosa lo sabe la plantilla, no la interfaz. El motor lo ignora.
   */
  displayAs: z.string().optional(),
});

export type StatDef = z.infer<typeof StatDefSchema>;

/** Una ranura de equipamiento (Flor, Casco, Accesorio 1...). */
export const SlotDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  /**
   * La ranura puede quedar vacia. Imprescindible cuando hay presupuestos: ir
   * sin una pieza para caber en el limite de carga es una build legitima.
   */
  optional: z.boolean().optional(),
  /**
   * Slot de inventario que admite esta ranura cuando su id no coincide con el de
   * las piezas: las ranuras generadas de un `slotGroup` (`accessory_1`...) se
   * declaran con `accepts: 'accessory'` para que las piezas de accesorio caigan
   * en cualquiera de ellas.
   */
  accepts: z.string().optional(),
});

export type SlotDef = z.infer<typeof SlotDefSchema>;

/**
 * Un grupo de ranuras repetibles cuyo numero sale del contexto: los accesorios
 * de Terraria, que son 5 en Classic, 6 en Expert y 7 en Master.
 *
 * La plantilla declara cuantas puede haber como maximo y QUE valor de contexto
 * manda; la UI y el motor expanden el grupo a ranuras reales (`accessory_1`,
 * `accessory_2`...) antes de buscar, asi no se ofrecen combinaciones que esa
 * dificultad no permite.
 */
export const SlotGroupSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  /** Slot de inventario de las piezas que van en estas ranuras (p. ej. accessory). */
  slot: z.string().min(1),
  /** Id del valor de contexto que dice cuantas ranuras hay (se redondea). */
  countFrom: z.string().min(1),
  max: z.number().int().min(1),
  optional: z.boolean().optional(),
});

export type SlotGroupDef = z.infer<typeof SlotGroupSchema>;

/**
 * Un escalon de bono de conjunto: N piezas otorgan estos efectos.
 *
 * `effects` son numeros que SUMAN (o multiplican, segun el modo del eje). Sirven
 * para "+20 % de ataque". NO sirven para un conjunto que cambia la FORMULA.
 */
export const SetTierSchema = z.object({
  pieces: z.number(),
  label: z.string(),
  effects: z.record(z.string(), z.number()),
  /**
   * Contexto que impone este escalon mientras esta activo.
   *
   * Un conjunto que "reescribe como se calcula el dano" no se puede expresar
   * como una suma: `effects` puede dar +20 %, no puede decir "tu critico ahora
   * cura". Lo que si puede es encender un interruptor del contexto, y que la
   * formula del objetivo lo lea con un `if`.
   *
   * Solo se admiten CONDICIONALES (0/1). Un valor numerico libre obligaria a
   * enumerar infinitas configuraciones; un interruptor tiene dos estados y el
   * motor puede partir la busqueda por el.
   *
   * IMPORTANTE: esto obliga a particionar la busqueda. El motor hace una
   * busqueda por cada combinacion de conjuntos que enciende interruptores, en
   * vez de una sola, porque la formula cambia y una cota unica no puede acotar
   * dos formulas distintas. Es exacto: no se pierde optimalidad.
   */
  context: z.record(z.string(), z.number()).optional(),
});

export type SetTier = z.infer<typeof SetTierSchema>;

/**
 * Tope de busquedas que puede exigir la particion por conjuntos.
 *
 * Un conjunto con contexto obliga a una busqueda por escalon alcanzable (mas la
 * de "ninguno"). Cada particion es una busqueda COMPLETA, asi que 256 ya son
 * minutos con un inventario real. El motor lanza al superarlo y el validador
 * avisa al guardar; los dos usan esta constante y `particionesDe` para que el
 * numero que ve el Maestro sea el que va a pagar.
 */
export const LIMITE_PARTICIONES = 256

/**
 * Cuantas busquedas exige una plantilla por culpa de los conjuntos.
 *
 * `1` es el caso normal: ningun conjunto cambia la formula.
 *
 * Los estados de un conjunto son "no llega a ninguno", "llega al primero", ...,
 * y son independientes entre conjuntos: el producto de (escalones con contexto
 * + 1). Pero NO todos los productos son alcanzables —dos conjuntos de 4 piezas
 * no caben en 5 ranuras— y el motor descarta esas combinaciones al enumerar. Si
 * aqui se contaran, el Maestro veria un coste que nunca va a pagar. Por eso se
 * recorre el producto y se descarta igual que el motor: la unica forma de que
 * las dos cuentas coincidan siempre es hacer la misma cuenta.
 */
export function particionesDe(template: Pick<GameTemplate, 'sets' | 'slots'>): number {
  const ejes = (template.sets ?? [])
    .map((set) =>
      set.tiers
        .filter((tier) => Object.keys(tier.context ?? {}).length > 0)
        .map((tier) => tier.pieces)
        .sort((a, b) => a - b),
    )
    .filter((pieces) => pieces.length > 0)
  if (ejes.length === 0) return 1

  const nSlots = template.slots.length
  let total = 0
  const estado = ejes.map(() => 0)
  const recorrer = (eje: number): void => {
    if (eje === ejes.length) {
      // Piezas minimas de la configuracion; si no caben, no es una particion.
      let minimas = 0
      for (let j = 0; j < ejes.length; j++) minimas += estado[j] === 0 ? 0 : ejes[j][estado[j] - 1]
      if (minimas <= nSlots) total++
      return
    }
    for (let st = 0; st <= ejes[eje].length; st++) {
      estado[eje] = st
      recorrer(eje + 1)
    }
  }
  recorrer(0)
  return Math.max(1, total)
}

/** Familia de items que otorga bonos al vestir varias piezas. */
export const SetDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  tiers: z.array(SetTierSchema),
});

export type SetDef = z.infer<typeof SetDefSchema>;

export const CurveDefSchema = z.object({
  /** Clave del perfil que entra a la curva (ej: "vigor"). */
  input: z.string(),
  /** Pares [valor del atributo, resultado], ordenados por el primero. */
  points: z.array(z.tuple([z.number(), z.number()])),
});

export type CurveDef = z.infer<typeof CurveDefSchema>;

/** Valor intermedio calculado, reutilizable por objetivos y otros derivados. */
export const DerivedDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  formula: z.string(),
  /** PRESENTACION: grupo en la hoja de personaje. Sin grupo va a "Calculados". */
  group: z.string().optional(),
  /** PRESENTACION: unidad para mostrar ("%", "s"...). */
  unit: z.string().optional(),
  /**
   * Curva por tramos: "este atributo da tanto de esto". Se dibuja con puntos
   * (valor del atributo -> resultado) y entre puntos se interpola en linea
   * recta; fuera del rango se queda en el extremo (los topes blandos de los
   * Souls). El editor genera `formula` a partir de la curva, asi que el motor
   * no necesita nada especial: es un valor calculado mas.
   */
  curve: CurveDefSchema.optional(),
});

export type DerivedDef = z.infer<typeof DerivedDefSchema>;

/**
 * Que se quiere maximizar.
 *
 * `kind` es informativo para la UI. Lo que el motor exige de verdad es
 * `monotonic`: si el objetivo es no-decreciente respecto de cada estadistica,
 * la cota superior optimista del branch and bound es valida y la poda es
 * matematicamente segura (ver optimizer.ts).
 */
export const ObjectiveDefSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  kind: z.enum(['linear', 'nonlinear']),
  formula: z.string(),
  /**
   * Pista del autor, solo informativa. El motor no se fia de ella: la
   * direccion del objetivo respecto de cada estadistica sale del analisis
   * simbolico de la formula (analysis.ts). Si la plantilla dice `true` y el
   * objetivo baja con alguna estadistica, el resultado avisa.
   */
  monotonic: z.boolean().optional(),
  unit: z.string().optional(),
  decimals: z.number().optional(),
  /**
   * A que perfiles pertenece el objetivo. Sin `scope` el objetivo es global y
   * aparece para todos, que es como se comportan los que ya existen: anadirlo
   * no cambia ninguna plantilla anterior.
   */
  scope: z
    .object({
      /** Solo estos perfiles ven y pueden usar el objetivo. */
      profiles: z.array(z.string()).optional(),
    })
    .optional(),
});

export type ObjectiveDef = z.infer<typeof ObjectiveDefSchema>;

/**
 * Regla para materializar un contexto por cada parametro de talento.
 *
 * Un personaje no tiene un multiplicador: tiene ~22 por habilidad. Escribirlos
 * en la plantilla serian ~3.100 variables con datos de personaje dentro, que es
 * lo que este proyecto quito. Asi que la plantilla declara la REGLA y la app la
 * expande con el dataset del personaje que se este mirando.
 *
 * Sin este bloque no se genera nada y todo se comporta como antes.
 */
export const TalentVarsSchema = z.object({
  /** Clave del dataset en `datasets` (normalmente `talents`). */
  dataset: z.string().min(1),
  /**
   * Contexto que lleva el nivel de talento (1-based).
   *
   * OBLIGATORIO: es la unica forma de que el motor sepa con que escalon indexar
   * una serie del dataset. Antes habia un defecto cableado (`talent_level`) que
   * hacia que una plantilla con otro nombre leyera el nivel como 0 y el
   * multiplicador saliera el del primer escalon, sin ningun error.
   */
  levelContext: z.string().min(1),
  /** Habilidades a materializar. El orden es el del selector. */
  abilities: z.array(z.string().min(1)).min(1),
  /** Prefijo de los ids generados, para no chocar con contexto escrito a mano. */
  prefix: z.string().min(1),
  /**
   * Habilidades cuyos golpes son FISICOS (sin bono elemental) por defecto.
   *
   * `normal`/`charged`/`plunge` son la estructura de un juego de accion, no de
   * todos. Sin esto la lista vive cableada en `hit-element.ts` y un juego sin
   * ataque cargado no puede decirlo. Sin declararla, se usan los de siempre.
   */
  physicalAbilities: z.array(z.string().min(1)).optional(),
  /**
   * Habilidades que tienen stat de bono de dano propio (`dmg_<habilidad>_`).
   *
   * La misma razon: es la estructura de las habilidades de UN juego. Sin
   * declararla se usan las de siempre. Declarar de mas rompe la compilacion de la
   * plantilla (la variable no existe), asi que la lista es la de las habilidades
   * que de verdad tienen bono.
   */
  abilitiesWithBonus: z.array(z.string().min(1)).optional(),
  /**
   * Clasificacion fina de golpes dentro de una habilidad, por patron del nombre del
   * golpe (p. ej. los cargados y descendentes cuelgan de `normal` en el dataset).
   * Cambia la `ability` del golpe para bonos `dmg_<ability>_` y criticos por golpe.
   */
  hitAbilities: z
    .array(
      z.object({
        ability: z.string().min(1),
        patterns: z.array(z.string().min(1)).min(1),
      }),
    )
    .optional(),
  /**
   * Golpes de dano directo especial (Lunar/Stellar). El patron se compara con el
   * nombre del golpe; la app emitira la formula directa en vez de la normal.
   */
  hitKinds: z
    .array(
      z.object({
        kind: z.string().min(1),
        patterns: z.array(z.string().min(1)).min(1),
      }),
    )
    .optional(),
  /**
   * Clave del elemento de los golpes que NO son elementales.
   *
   * Un juego con elementos distingue el golpe elemental del que no lo es, y el
   * bono de dano del segundo cuelga de otro stat (`physical_dmg_` en las
   * plantillas publicadas). QUE clave sea esa es dato del juego: el motor
   * construye el stat con la convencion `<clave>_dmg_` y no necesita saber mas.
   *
   * Sin declararla se usa `physical`, el valor de las plantillas ya publicadas,
   * para que sus numeros no se muevan. Sin `_dmg_` declarado en `stats` el
   * termino no se emite: `dmgBonusFormula` comprueba que exista.
   */
  physicalElement: z.string().min(1).optional(),
  /**
   * Claves del perfil que son DEL JUGADOR y que el catalogo no puede pisar.
   *
   * El dataset publica a todos los personajes con el nivel de talento minimo; la
   * ficha del jugador dice los suyos. `hidratarPerfiles` mezcla catalogo y ficha,
   * y necesita saber QUE claves son de la ficha: antes eran tres nombres fijos
   * (`talent_auto`, `talent_skill`, `talent_burst`), que es el vocabulario de un
   * juego concreto dentro del contrato generico.
   *
   * Sin declararlas se usan los tres nombres de siempre (`talentLevelKeysOf`),
   * para no mover los numeros de las plantillas publicadas.
   */
  talentLevelKeys: z.array(z.string().min(1)).optional(),
  /**
   * Nombres que son golpe aunque no digan "DMG".
   *
   * EL PROBLEMA
   * -----------
   * El clasificador de `libs/datasets` acepta un parametro como golpe si su nombre
   * lleva "DMG". En el dataset real hay familias enteras que no lo llevan y si son
   * dano: `Aimed Shot` (42 parametros), `DoT` (10), `Charged Attack` y el cargado de
   * un personaje concreto (9). El producto de referencia las modela todas como
   * formulas de dano, asi que excluirlas es una omision nuestra, no una decision.
   *
   * POR QUE EN LA PLANTILLA Y NO EN LA LIBRERIA
   * -------------------------------------------
   * Son nombres de un juego concreto. La libreria aplica la lista; el autor del
   * juego la declara. Sin esta clave todo se comporta como antes.
   */
  hitPatterns: z.array(z.string().min(1)).optional(),
});

export type TalentVars = z.infer<typeof TalentVarsSchema>;

/**
 * Las claves del perfil con el nivel de talento cuando la plantilla no las declara.
 *
 * ES UN DEFECTO, NO UNA REGLA: son los nombres de las plantillas ya publicadas, y
 * existen para que anadir `talentVars.talentLevelKeys` no cambie ningun numero. Lo
 * leen la hidratacion del dataset y el export de la app, que hasta ahora los tenian
 * escritos cada uno por su cuenta.
 */
export const TALENT_LEVEL_KEYS_POR_DEFECTO: readonly string[] = ['talent_auto', 'talent_skill', 'talent_burst'];

/** Las claves del perfil con el nivel de talento: las declaradas o las de siempre. */
export const talentLevelKeysOf = (
  talentVars?: { talentLevelKeys?: string[] } | null,
): readonly string[] => talentVars?.talentLevelKeys ?? TALENT_LEVEL_KEYS_POR_DEFECTO;

/**
 * La clave del elemento de los golpes NO elementales.
 *
 * Es un DEFECTO por el mismo motivo que el anterior: `physical` es lo que escriben
 * las plantillas publicadas. La plantilla lo declara en
 * `talentVars.physicalElement` y el motor solo pregunta cual es.
 */
export const PHYSICAL_ELEMENT_POR_DEFECTO = 'physical';

/** La clave del elemento no elemental: la declarada o la de siempre. */
export const physicalElementOf = (
  talentVars?: { physicalElement?: string } | null,
): string => talentVars?.physicalElement ?? PHYSICAL_ELEMENT_POR_DEFECTO;

/**
 * Con que estadistica escala el dano de cada habilidad, por perfil.
 *
 * Es la EXCEPCION, no la norma. El dataset ya lo declara en el texto de cada
 * parametro ("Max HP", "Max DEF", "Elemental Mastery") y la mayoria escala con
 * ataque sin decir nada. Esto existe para cuando el autor sabe mas que el texto:
 * un escudo que menciona HP, o un personaje cuya habilidad no lo dice.
 *
 * Gana sobre el texto del dataset.
 *
 * LA CLAVE ES TEXTO, NO UNA LISTA CERRADA
 * ---------------------------------------
 * Antes era `z.enum(['atk','hp','def','em'])`: los cuatro stats de UN juego. Un
 * juego que escala con otra cosa (`fuerza`, `totalHp`, `eleMas`) no podia
 * declararlo, y el valor acababa en un numero plausible y equivocado.
 *
 * Ahora es una clave libre que el autor valida contra `stats` y `derived`
 * (`revisarConfig` en `@zenith/datasets`: error si no existe). Los cuatro
 * nombres de siempre siguen significando lo mismo y se traducen a su total
 * (`atk` -> `totalAtk`, ...), asi que las plantillas publicadas no cambian.
 */
export const StatScalingSchema = z.record(z.string(), z.record(z.string(), z.string().min(1)));

export type StatScaling = z.infer<typeof StatScalingSchema>;

/**
 * Los cuatro nombres de escalado de las plantillas ya publicadas, y el derivado al
 * que se traducen.
 *
 * SON UN DEFECTO, NO UNA REGLA: existen para que `statScaling: { skill: 'hp' }`
 * siga dando el mismo numero que antes de abrir el tipo. Un autor nuevo escribe el
 * id que quiere (`totalHp`, `fuerza`) y se usa tal cual.
 */
export const SCALING_POR_DEFECTO: Readonly<Record<string, string>> = {
  atk: 'totalAtk',
  hp: 'totalHp',
  def: 'totalDef',
  em: 'emTotal',
};

/**
 * La formula del stat con el que escala un golpe.
 *
 * Los cuatro nombres de siempre se traducen a su total; cualquier otro id se usa
 * tal cual, porque es el que el autor declaro y el que la plantilla declara en
 * `stats`/`derived`.
 */
export const statDeEscalado = (escalado: string): string => SCALING_POR_DEFECTO[escalado] ?? escalado;

/**
 * Infusion de elemento declarada por el autor, por perfil.
 *
 * POR QUE SE DECLARA Y NO SE DEDUCE
 * ---------------------------------
 * Si un personaje infunde vive en el texto de su pasiva, en prosa, y ademas es una
 * DECISION del jugador: puede pegar fisico si no usa su dash. Asi que no se infiere del
 * dataset; se declara cuando el jugador la tiene puesta.
 *
 * Sin este bloque, los golpes fisicos de un personaje que infunde se calculan con el
 * bono fisico, que es el default correcto.
 *
 * La clave es TEXTO LIBRE, no una lista de elementos.
 *
 * Antes era una lista cerrada de elementos, que es el dato de un juego concreto dentro
 * del contrato generico. El motor no puede saber que elementos existen: lo declara la
 * plantilla con sus flags `sel_<clave>` y sus stats `<clave>_dmg_`. Un juego con tres
 * elementos usa las mismas piezas.
 */
export const InfusionsSchema = z.record(z.string(), z.string().min(1));

export type Infusions = z.infer<typeof InfusionsSchema>;

/**
 * Flags del perfil que significan "este personaje nunca pega fisico".
 *
 * Casi todo personaje tiene golpes fisicos (su ataque normal), pero algunos usan un arma
 * que convierte todo su dano en elemental. **Que arma haga eso es dato del juego**, no del
 * motor: por eso la plantilla declara la lista de flags y el motor solo pregunta si alguno
 * esta encendido.
 *
 * Sin esta lista, el motor tendria que conocer el nombre del tipo de arma, que es
 * exactamente lo que la guardia `check:genres` prohibe.
 *
 * Ejemplo: si el arma que nunca pega fisico se marca con `wt_algo` en el perfil, se
 * declara `["wt_algo"]`. En un juego sin esa regla, se omite y todos los perfiles pueden
 * pegar fisico.
 */
export const AlwaysElementalSchema = z.array(z.string().min(1));

export type AlwaysElemental = z.infer<typeof AlwaysElementalSchema>;

/**
 * Una pasiva o constelacion declarada, con sus numeros.
 *
 * El dataset solo trae estas en prosa ("deal 30% increased DMG for 6s"), y no
 * todas las frases con un porcentaje sirven: "12% chance to obtain double the
 * product" es cocina. Asi que no se extraen del texto: se declaran.
 */
export const DeclaradaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  source: z.string().optional(),
  /**
   * Que hay que tener para que la declaracion cuente: clave del perfil -> minimo.
   *
   * MAPA LIBRE, NO DOS CAMPOS FIJOS
   * -------------------------------
   * Antes era `{ ascension?: 1..6, constellation?: 1..6 }`: los nombres y el
   * tope de rangos de UN juego. Un juego con otra progresion no podia exigir
   * nada, y el 6 rechazaba plantillas validas.
   *
   * Cada clave se busca en la base del perfil y, si no esta, en `ctx_<clave>` /
   * `cond_<clave>` del contexto (`requisitosCumplidos`, un solo filtro para el
   * motor y la app). `{ ascension: 2 }` sigue siendo valido sin migrar nada.
   */
  requires: z.record(z.string(), z.number()).optional(),
  effects: z
    .array(
      z
        .object({
          /**
           * QUE CLASE DE EFECTO ES.
           *
           * `stat` (por defecto): suma o multiplica una estadistica con valor FIJO.
           * Acaba en `finalStats` y por tanto recibe el critico como todo lo demas.
           *
           * `flatDamage`: un valor PLANO que se suma al golpe ANTES de multiplicar
           * por el critico. No es un stat. Ejemplo medido: la A4 de Zhongli suma el
           * 1,39 % de su HP maximo al dano del ataque normal.
           *
           * POR QUE `flatDamage` NO PUEDE SER UN STAT
           * ----------------------------------------
           * Un stat se acumula y luego se multiplica por el critico. Este termino va
           * DENTRO del parentesis de la formula, antes del critico:
           *
           *   (atk * multiplicador + 0.0139 * totalHp) * critMult * ...
           *
           * Meterlo como stat daria un numero plausible y aproximadamente el doble
           * de alto, sin ningun error.
           *
           * `dmgBonus`: un BONO DE DANO en puntos de porcentaje que escala con una
           * estadistica y admite un tope. Es el caso de la A2 de Alhaitham: "cada punto
           * de EM aumenta el dano de las Projection Attacks y de la Burst un 0,1 %, hasta
           * un maximo de 100 %".
           *
           * POR QUE NO SIRVE `stat` PARA ESTO
           * --------------------------------
           * `stat` exige un valor fijo, y aqui el valor depende del EM de la build. Con
           * un valor fijo habria que elegir un EM concreto y mentir para las demas builds.
           * El termino que produce es una FORMULA (`min(0.1 * emTotal, 100)`), que el motor
           * ya sabe evaluar porque compila formulas arbitrarias.
           */
          kind: z.enum(['stat', 'flatDamage', 'resShred', 'dmgBonus']).default('stat'),
          /** Solo para `kind: 'stat'`. */
          statId: z.string().min(1).optional(),
          value: z.number().optional(),
          /**
           * Solo para `kind: 'flatDamage'`: fraccion del stat que se suma.
           *
           * 0.0139 = 1,39 % del HP maximo, que es la A4 de Zhongli. Se guarda en
           * fraccion y no en tanto por ciento para no tener dos convenciones en el
           * mismo campo.
           *
           * @deprecated Usa `scaleStat` + `scalePct`. Se sigue LEYENDO y se
           * normaliza a `{ scaleStat: 'totalHp', scalePct }` (`escalaPlanaDe` en
           * `@zenith/datasets`), porque es lo que traen las plantillas publicadas.
           */
          hpScalePct: z.number().optional(),
          /**
           * Solo para `kind: 'flatDamage'`: cuanto del stat declarado se suma.
           *
           * Es la mitad nueva del par `scaleStat` + `scalePct`: `scaleStat` dice DE
           * QUE cuelga el dano plano (un stat o un derivado de la plantilla) y
           * `scalePct` cuanto. Antes el stat estaba escrito a mano (`totalHp`) en la
           * formula, asi que una plantilla cuyo derivado se llamara de otra forma
           * emitia una formula rota que solo fallaba al calcular.
           */
          scalePct: z.number().optional(),
          /**
           * Solo para `kind: 'resShred'`: cuanto baja la resistencia enemiga, en
           * puntos de porcentaje.
           *
           * 20 = el escudo de Zhongli. Se resta ANTES de aplicar la formula de
           * resistencia, que es el orden que usa el juego: RES 10 % - 20 % = -10 %,
           * y con resistencia negativa el multiplicador es 1 - (-10)/200 = 1,05.
           */
          resShredPct: z.number().optional(),
          /**
           * Solo para `kind: 'dmgBonus'`: estadistica de la que cuelga el bono.
           *
           * `eleMas` en la A2 de Alhaitham ("cada punto de EM"). Se nombra la estadistica
           * BASE (la que aporta el equipo), no el total derivado.
           */
          scaleStat: z.string().min(1).optional(),
          /** Solo para `kind: 'dmgBonus'`: puntos de porcentaje por cada punto del stat. */
          perPoint: z.number().optional(),
          /**
           * Solo para `kind: 'dmgBonus'`: tope del bono, en puntos de porcentaje.
           *
           * 100 en la A2 de Alhaitham: a partir de EM 1000 deja de subir. Sin tope, la
           * formula daria un bono que el juego no da y el error creceria con el EM.
           */
          cap: z.number().optional(),
          /** A que golpes aplica (`normal`, `skill`, `burst`, ...). Sin esto, todos. */
          abilities: z.array(z.string()).optional(),
          conditional: z.string().optional(),
          note: z.string().optional(),
        })
        .refine(
          (e) => {
            /**
             * `flatDamage` admite las DOS formas: la vieja (`hpScalePct`, que fija
             * el stat a `totalHp`) y la nueva (`scaleStat` + `scalePct`). Sin esta
             * doble lectura, una plantilla ya publicada dejaria de validar.
             */
            if (e.kind === 'flatDamage') {
              return e.hpScalePct !== undefined || (e.scaleStat !== undefined && e.scalePct !== undefined)
            }
            if (e.kind === 'resShred') return e.resShredPct !== undefined
            if (e.kind === 'dmgBonus') {
              return e.scaleStat !== undefined && e.perPoint !== undefined
            }
            return e.statId !== undefined
          },
          {
            message:
              'Un efecto `stat` necesita `statId`, uno `flatDamage` necesita `scaleStat` y `scalePct` (o el nombre viejo `hpScalePct`), uno `resShred` necesita `resShredPct` y uno `dmgBonus` necesita `scaleStat` y `perPoint`.',
          },
        ),
    )
    .min(1),
});

export type Declarada = z.infer<typeof DeclaradaSchema>;

/** Pasivas y constelaciones por perfil. Sin perfiles: el juego no declara ninguna. */
export const DeclaradasSchema = z.record(z.string(), z.array(DeclaradaSchema));

export type Declaradas = z.infer<typeof DeclaradasSchema>;

/** Estado base del personaje antes de equipar nada. */
export const BaseProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Clave del juego para buscar el icono (opcional, solo presentacion). */
  assetKey: z.string().optional(),
  /**
   * Se exponen a las formulas con el prefijo `base_` (ej: base_atk).
   *
   * OPCIONAL a proposito: los numeros del personaje son DATOS y pueden vivir en
   * un dataset (`characters.json`) en vez de en la plantilla. La plantilla lleva
   * la identidad y la app rellena esto al cargar (`hidratarPerfiles`).
   *
   * Que falte no es un error del contrato: es como se publica una plantilla
   * ligera. Que el juego funcione sin ellos SI es un error, y lo detecta la
   * validacion al no haber nada que calcular.
   */
  base: z.record(z.string(), z.number()).optional(),
  /**
   * PRESENTACION: claves de `base` que el jugador sube de nivel (Vigor,
   * Fuerza...). La hoja de personaje deja simularlas con + y −, como el menu
   * de subir de nivel de un ARPG. Si no se indica, se ofrecen las claves que
   * coinciden con una estadistica declarada.
   */
  levelable: z.array(z.string()).optional(),
  /** PRESENTACION: nombre visible de las claves de `base` que no son estadisticas. */
  labels: z.record(z.string(), z.string()).optional(),
});

export type BaseProfile = z.infer<typeof BaseProfileSchema>;

/**
 * Caso de prueba que la propia plantilla declara.
 *
 * Es el mecanismo de confianza de un catalogo comunitario: el autor afirma
 * "con estas piezas y este perfil, el resultado debe ser este", y la plataforma
 * lo verifica sola. Una plantilla sin pruebas puede devolver numeros equivocados
 * con total confianza, que es peor que no tener herramienta.
 */
export const SelfTestSchema = z.object({
  name: z.string(),
  profileId: z.string(),
  objectiveId: z.string(),
  /** Exactamente una pieza por ranura. */
  items: z.array(ItemSchema),
  expectScore: z.number().optional(),
  expectStats: z.record(z.string(), z.number()).optional(),
  tolerance: z.number().optional(),
  /** Habilidades elegidas durante la prueba (opcional). */
  skills: SkillSelectionSchema.optional(),
  /**
   * Contexto con el que corre la prueba, si el resultado depende de el.
   *
   * Sin esto, una autoprueba que depende de un efecto activo o de un enemigo no
   * se podia escribir: `validateTemplate` corria con los defaults, y el numero
   * esperado nunca cuadraba.
   */
  context: z.record(z.string(), z.number()).optional(),
  /** Efectos activos durante la prueba (opcional). */
  effects: z.array(EffectSelectionSchema).optional(),
});

export type SelfTest = z.infer<typeof SelfTestSchema>;

/**
 * PRESENTACION: de donde salen los iconos. Es generico para cualquier genero.
 *
 * `sources` se prueba en orden: primero el almacen propio del optimizador y
 * despues un CDN de respaldo. Las rutas son relativas a cada base, asi el mismo
 * mapa sirve para ambas.
 */
export const GameAssetsSchema = z.object({
  sources: z.array(z.string()).optional(),
  characters: z.record(z.string(), z.string()).optional(),
  weapons: z.record(z.string(), z.string()).optional(),
  artifacts: z.record(z.string(), z.record(z.string(), z.string())).optional(),
  skills: z.record(z.string(), z.string()).optional(),
  /** Iconos de efectos temporales, indexados por id de definicion. */
  effects: z.record(z.string(), z.string()).optional(),
  rarity: z
    .object({
      characters: z.record(z.string(), z.number()).optional(),
      weapons: z.record(z.string(), z.number()).optional(),
    })
    .optional(),
});

export type GameAssets = z.infer<typeof GameAssetsSchema>;

const CALCULATOR_ID_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Campo de entrada de una calculadora definida por el juego. */
export const DamageCalculatorFieldSchema = z.object({
  id: z
    .string()
    .regex(CALCULATOR_ID_PATTERN, 'El id debe empezar con letra o "_" y solo usar letras, numeros y "_".'),
  label: z.string().min(1),
  description: z.string().optional(),
  /** 'percent' muestra el sufijo %; 'flat' no agrega sufijo. */
  unit: z.enum(['flat', 'percent']).optional(),
  default: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});

export type DamageCalculatorField = z.infer<typeof DamageCalculatorFieldSchema>;

/** Resultado calculado por una formula de la plantilla, en orden. */
export const DamageCalculatorOutputSchema = z.object({
  id: z
    .string()
    .regex(CALCULATOR_ID_PATTERN, 'El id debe empezar con letra o "_" y solo usar letras, numeros y "_".'),
  label: z.string().min(1),
  formula: z.string().min(1),
  unit: z.string().optional(),
  /** Decimales visibles al mostrar el resultado. */
  decimals: z.number().int().min(0).max(6).optional(),
});

export type DamageCalculatorOutput = z.infer<typeof DamageCalculatorOutputSchema>;

/**
 * Calculadora opcional del juego.
 *
 * No hay campos ni formulas por defecto: si el juego no declara este bloque, no
 * tiene calculadora. Las formulas se evaluan en orden y cada salida puede usar
 * los campos y las salidas anteriores.
 */
export const DamageCalculatorSchema = z
  .object({
    title: z.string().min(1),
    description: z.string().optional(),
    note: z.string().optional(),
    fields: z.array(DamageCalculatorFieldSchema).min(1),
    outputs: z.array(DamageCalculatorOutputSchema).min(1),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();

    for (const field of value.fields) {
      if (seen.has(field.id)) {
        ctx.addIssue({ code: 'custom', message: `El id "${field.id}" esta repetido.`, path: ['fields'] });
      }
      seen.add(field.id);

      if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
        ctx.addIssue({ code: 'custom', message: `"${field.id}" tiene min mayor que max.`, path: ['fields'] });
      }
      if (
        field.default !== undefined &&
        ((field.min !== undefined && field.default < field.min) ||
          (field.max !== undefined && field.default > field.max))
      ) {
        ctx.addIssue({ code: 'custom', message: `El valor por defecto de "${field.id}" esta fuera de rango.`, path: ['fields'] });
      }
    }

    for (const output of value.outputs) {
      if (seen.has(output.id)) {
        ctx.addIssue({ code: 'custom', message: `El id "${output.id}" esta repetido.`, path: ['outputs'] });
      }
      seen.add(output.id);
    }
  });

export type DamageCalculator = z.infer<typeof DamageCalculatorSchema>;

/** Vistas de layout que la interfaz sabe dibujar. La plantilla decide cuales ofrece. */
export const UiLayoutSchema = z.object({
  /** La que se usa si el jugador no ha elegido otra. */
  default: z.enum(['cards', 'compact', 'grid']).optional(),
  /** Si viene, la interfaz solo ofrece estas. */
  allowed: z.array(z.enum(['cards', 'compact', 'grid'])).optional(),
});

/**
 * Una vista de ataque o de reaccion: lo que en Genshin son las pestanas
 * "Non-CRIT / Avg / CRIT x No reactions / Vaporize".
 *
 * No lleva formulas: solo QUE valores de contexto fija al elegirla. Asi la UI
 * no sabe de criticos ni de reacciones; lee esto y ajusta el contexto.
 */
export const UiViewSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  /** Grupo visual al que pertenece (p. ej. "crit", "reaction"). */
  group: z.string().min(1).optional(),
  context: z.record(z.string(), z.number()).optional(),
});

/** Un bloque de desglose: una lista de objetivos derivados que se ensena junta. */
export const UiReportSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  objectives: z.array(z.string()).default([]),
});

/** Un par de ejes para la grafica del podio. */
export const UiPlotSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  x: z.string().min(1),
  y: z.string().min(1),
});

/**
 * Presentacion declarada por la plantilla. Todo opcional: una plantilla sin
 * `ui` se dibuja con los valores por defecto de la interfaz.
 */
export const UiSchema = z.object({
  layout: UiLayoutSchema.optional(),
  views: z.array(UiViewSchema).optional(),
  reports: z.array(UiReportSchema).optional(),
  plots: z.array(UiPlotSchema).optional(),
});

export type UiDef = z.infer<typeof UiSchema>;

/** Plantilla completa de un juego. Es el unico input especifico del juego. */
export const GameTemplateSchema = z.object({
  /** Presentacion: vistas, desglose, grafica y layout. Opcional. */
  ui: UiSchema.optional(),
  schemaVersion: z.literal('0.1'),
  gameId: z.string(),
  name: z.string(),
  description: z.string(),
  stats: z.array(StatDefSchema),
  slots: z.array(SlotDefSchema),
  /** Ranuras repetibles que dependen del contexto (accesorios por dificultad). */
  slotGroups: z.array(SlotGroupSchema).optional(),
  sets: z.array(SetDefSchema),
  derived: z.array(DerivedDefSchema),
  objectives: z.array(ObjectiveDefSchema),
  baseProfiles: z.array(BaseProfileSchema),
  /** Estadisticas sobre las que la UI permite exigir un minimo (HU04). */
  constrainableStats: z.array(z.string()),
  /**
   * Estadisticas que funcionan como COSTE y traen un presupuesto por defecto.
   * Para ellas, menos es mejor: el filtro de dominancia invierte el sentido de
   * la comparacion.
   */
  budgets: z
    .array(
      z.object({
        statId: z.string(),
        max: z.number(),
        name: z.string().optional(),
      }),
    )
    .optional(),
  /**
   * Contra que se comprueban los requisitos de las piezas (`Item.requires`).
   *
   *  'base'  (por defecto) contra el perfil base: la pieza se descarta antes de
   *          buscar si el perfil no llega.
   *  'final' contra las estadisticas FINALES de la build: un anillo de +5 de
   *          Fuerza puede habilitar el arma que pide 45. Las claves que no son
   *          estadisticas declaradas se siguen comprobando contra la base.
   */
  requirementsFrom: z.enum(['base', 'final']).optional(),
  /** Casos que la plataforma ejecuta para verificar la plantilla. */
  selfTests: z.array(SelfTestSchema).optional(),
  /** Arboles de habilidades del juego (opcional). */
  skillTrees: z.array(SkillTreeDefSchema).optional(),
  /** Niveles del personaje y como crecen sus valores base (opcional). */
  leveling: LevelingDefSchema.optional(),
  /** Calculadora propia del juego (opcional). Sin bloque, no hay calculadora. */
  damageCalculator: DamageCalculatorSchema.optional(),
  /**
   * Valores fijos de una busqueda que no son estadisticas ni del personaje:
   * enemigo, modo de critico, nivel de talento, interruptores. Se exponen a las
   * formulas como `ctx_<id>` y `cond_<id>`.
   *
   * Vivian en `baseProfiles` mientras no habia otro sitio, y eso obligaba a
   * cambiar de personaje para cambiar de enemigo. Este bloque es el sitio.
   */
  context: ContextDefSchema.optional(),
  /** Enemigos con nombre, para que el jugador elija en vez de teclear. */
  enemies: EnemiesDefSchema.optional(),
  /**
   * Equipo: cuantos aliados caben y como se acumulan sus buffs.
   *
   * Sin este bloque el optimizador es de un solo personaje. Con el, un aliado
   * aporta numeros al que se optimiza, como en el juego: escudos, ataques,
   * maestria. Los buffs concretos se declaran en `allies`.
   */
  team: TeamDefSchema.optional(),
  /**
   * Los aliados disponibles y lo que emite cada uno.
   *
   * Los valores se evaluan con la build FIJA del aliado, nunca con la del
   * receptor: eso es lo que evita la circularidad.
   */
  allies: z.array(AllySchema).optional(),
  /**
   * Buffs que cualquier perfil puede aportar como aliado, sin nombrar a nadie.
   *
   * Sustituye a `allies` cuando el autor no quiere que la plantilla sepa quien
   * es Bennett: aqui solo hay formulas, y el jugador elige el perfil. Un perfil
   * cuyos talentos no expongan el parametro que la formula pide da 0.
   *
   * Las dos formas conviven: `allies` (formato viejo, con nombres) se sigue
   * leyendo para no romper lo ya publicado.
   */
  allyBuffs: z.array(AllyBuffDefSchema).optional(),
  /**
   * Regla para exponer cada parametro de talento como contexto.
   *
   * Con esto, un objetivo puede escribir `ctx_t_burst_param1` y recibir el
   * multiplicador real del burst del personaje que se esta optimizando. Sin
   * esto, los multiplicadores siguen viviendo solo en el dataset y ningun
   * objetivo puede nombrarlos.
   */
  talentVars: TalentVarsSchema.optional(),
  /**
   * Excepciones al stat de escalado, por perfil y habilidad.
   *
   * Sin esto, todo golpe escala con ataque salvo que el texto del dataset diga
   * otra cosa. Con esto, el autor corrige los casos que el texto no cubre.
   */
  statScaling: StatScalingSchema.optional(),
  /**
   * Infusion de elemento por perfil.
   *
   * Un personaje que infunde convierte sus golpes fisicos en elementales. Es una
   * decision del jugador, no un dato del dataset, asi que se declara aqui.
   */
  infusions: InfusionsSchema.optional(),
  /**
   * Flags del perfil que implican "nunca pega fisico".
   *
   * El motor no conoce tipos de arma: la plantilla dice que flags significan eso y el
   * motor solo comprueba si alguno esta encendido. Sin esto, `hit-element` tendria que
   * saber el nombre del arma, que es dato de un juego concreto.
   */
  alwaysElemental: AlwaysElementalSchema.optional(),
  /**
   * Pasivas y constelaciones con sus numeros, por perfil.
   *
   * El dataset solo las trae en prosa, y no toda prosa con un porcentaje es
   * dano. Declararlas es curacion incremental: el auditor cuenta cuantos
   * perfiles tienen algo, para que la cobertura sea visible.
   */
  declaradas: DeclaradasSchema.optional(),
  notes: z.string().optional(),
  /**
   * PRESENTACION. Nada de esto entra en el calculo: el motor ignora estos tres
   * campos por completo. Viven en la plantilla —y no en un almacen aparte—
   * porque en un catalogo comunitario la portada y la categoria son parte de lo
   * que se comparte: si viajaran por separado, una plantilla importada llegaria
   * sin cara.
   */
  cover: z.string().optional(),
  /** Categoria libre para el filtro lateral del catalogo. */
  category: z.string().optional(),
  /** Color de respaldo cuando no hay portada. */
  accent: z.string().optional(),
  /** PRESENTACION: iconos del juego (opcional). */
  assets: GameAssetsSchema.optional(),
  /**
   * Datasets que la plantilla NO lleva dentro: el texto largo se descarga y se
   * cachea en la base local. Es solo el puntero; el motor nunca lo lee.
   *
   * Existe como campo declarado, y no como clave suelta en `extensions`, por un
   * motivo concreto: `games.repo` valida con este esquema antes de guardar, y
   * zod DESCARTA lo que no declara. Un puntero guardado sin este campo se
   * perderia en silencio al reescribir la plantilla.
   */
  datasets: DatasetRefsSchema.optional(),
  /**
   * Datos propios de un genero. El core NO los interpreta: cada genero los
   * valida con su propio esquema (por ejemplo `inventory`).
   */
  extensions: z.record(z.string(), z.unknown()).optional(),
});

export type GameTemplate = z.infer<typeof GameTemplateSchema>;
