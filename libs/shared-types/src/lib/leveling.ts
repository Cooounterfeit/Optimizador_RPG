import { z } from 'zod';

/**
 * Niveles del personaje y curvas de crecimiento (TEC-12, SIM-02..04).
 *
 * El nivel actual vive en el perfil, en `base[levelKey]`. Cada entrada de
 * `growth` dice cuanto SUBE una clave de `base` al pasar al nivel `levelKey`
 * (de nivel-1 a nivel). Puede ser un numero ("2") o una formula con la
 * variable declarada en `levelKey` y los valores base del perfil
 * (`base_crecFuerza`), lo que permite curvas distintas por clase o crecimiento
 * que acelera con el nivel.
 *
 * Proyectar del nivel actual N al nivel L suma el crecimiento de N+1 a L.
 */
export const LevelingDefSchema = z.object({
  /** Clave de `base` que guarda el nivel actual. La usan las formulas de crecimiento. */
  levelKey: z.string().min(1),
  /**
   * Clave de `base` que guarda la fase de ASCENSION del personaje.
   *
   * DOS CONSUMIDORES, UN SOLO NOMBRE
   * --------------------------------
   *  1. La fase de la curva de nivel (`statFromTable`): `base * (curva + ascension)`.
   *  2. El filtro `requires.ascension` de `declaradas`: una A4 no existe con
   *     ascension 2.
   *
   * POR QUE SE DECLARA
   * ------------------
   * Antes los dos leian la clave `ascension` a pelo. Si el juego llama a esa clave
   * de otra forma (`fase`, `asc`), valia 0 y el efecto se descartaba EN SILENCIO:
   * el numero salia, y salia mal. Se declara aqui en vez de adivinarla por
   * parecido de nombres porque el motor no puede saber como llama cada juego a
   * sus cosas.
   *
   * OPCIONAL A PROPOSITO: sin este campo se usa `ascension`, que es el nombre de
   * todas las plantillas publicadas hasta hoy. Anadirlo no cambia ninguna.
   */
  ascensionKey: z.string().min(1).optional(),
  /**
   * Clave de `base` que guarda la CONSTELACION del personaje.
   *
   * La consume el filtro `requires.constellation` de `declaradas`, con la misma
   * regla que `ascensionKey`: se declara cuando el juego la llama de otra forma y
   * sin declararla se usa `constellation`.
   */
  constellationKey: z.string().min(1).optional(),
  min: z.number(),
  max: z.number(),
  /**
   * Como se sube de nivel:
   *  - 'growth' (por defecto): los atributos crecen solos segun `growth`.
   *  - 'points': cada nivel da puntos que el jugador reparte entre los
   *    atributos de `points.attributes` (los RPG de clases y atributos). Los
   *    atributos a su vez mueven otras cifras mediante formulas o curvas.
   *    `growth` puede seguir existiendo para lo que sube solo.
   */
  mode: z.enum(['growth', 'points']).optional(),
  points: z
    .object({
      attributes: z.array(z.string()),
      /** Puntos por nivel. Por defecto 1. */
      perLevel: z.number().optional(),
      /** Tope de cada atributo (99 en los Souls). Sin tope si falta. */
      maxValue: z.number().optional(),
    })
    .optional(),
  growth: z.record(z.string(), z.string()),
  /**
   * Crecimiento por TABLA, no por formula. Es el modelo real del juego:
   *
   *     stat(nivel) = base1 * ( curva[nivel] + ascension[fase(nivel)] )
   *
   * POR QUE EXISTE
   * --------------
   * `growth` reparte el incremento total en pasos IGUALES. Eso solo es exacto en el
   * nivel maximo. Medido: a nivel 12 de 90 el desvio era del 28,4 % en HP.
   *
   * POR QUE LA ASCENSION VA APARTE
   * ------------------------------
   * La curva sola se queda corta en los niveles altos: a 90 le falta el bono de
   * ascension (hasta un 4,1x la base en un 5*). Con la curva sola, Nahida a 90 daba
   * 7048 en vez de 10360. El juego suma las dos cosas, asi que aqui tambien.
   *
   * De donde sale cada numero:
   *  - `curves`: factores por nivel, de `/api/v2/static/avatarCurve` de ambr.
   *  - `ascension`: factor por fase (0..6), CONSTANTE por tipo de curva. Verificado
   *    en 48 personajes: el peor desvio fue 1,3e-5 %, que es el redondeo de ambr.
   *    No es dato de personaje: el Viajero es 5* y usa S4 en curva Y en ascension,
   *    asi que ambos salen del mismo `curve_hp` que ya trae el dataset.
   *
   * Los cortes de fase son los del juego: 20, 40, 50, 60, 70, 80, 90.
   *
   * Sin este bloque, `growth` se comporta como siempre y nada cambia.
   */
  curves: z
    .record(
      z.string(),
      z.object({
        /** Factores por nivel: `values[nivel - minLevel]`, sin ascension. */
        values: z.array(z.number()).min(1),
        /** Nivel que corresponde a `values[0]`. Por defecto 1. */
        minLevel: z.number().int().nonnegative().optional(),
      }),
    )
    .optional(),
  /**
   * Bono de ascension por tipo de curva: `curva -> [fase0..fase6]`.
   *
   * Se indexa con el MISMO nombre que `curves`, porque ambos se eligen con el mismo
   * dato del perfil (`base.curve_hp`). Sin ascension, un perfil a nivel 90 sale muy
   * corto; con ella, acierta al decimal contra GO.
   */
  ascension: z.record(z.string(), z.array(z.number()).min(1)).optional(),
  /**
   * Nivel maximo de cada fase de ascension, ascendente: `[20, 40, 50, 60, 70, 80, 90]`.
   *
   * Por defecto los del juego. Se declara para que otra plantilla pueda usar sus
   * propios cortes sin tocar el motor.
   */
  ascensionLevels: z.array(z.number()).optional(),
  /**
   * Que curva usa cada stat: `stat -> clave de `curves``.
   *
   * Hay juegos donde una estadistica no tiene curva propia y comparte la de otra; por eso es un mapa y
   * no una regla fija.
   */
  curveOf: z.record(z.string(), z.string()).optional(),
});

export type LevelingDef = z.infer<typeof LevelingDefSchema>;

/**
 * Como se llama en `base` cada clave del perfil cuando la plantilla no lo dice.
 *
 * ES UN DEFECTO, NO UNA REGLA
 * ---------------------------
 * Los nombres son los de las plantillas ya publicadas, y existen para que
 * anadir `ascensionKey` / `constellationKey` no cambie ningun numero de nadie.
 * La plantilla es la que manda en cuanto declara los suyos.
 *
 * Vive aqui, y no en el motor, porque lo leen cuatro sitios de tres librerias
 * (el motor, la hidratacion del dataset y el export de la app). Cuatro copias de
 * `'ascension'` acaban discrepando, que es justo el fallo que esto cierra.
 */
export const ASCENSION_KEY_POR_DEFECTO = 'ascension';

/** Lo mismo para la constelacion. */
export const CONSTELLATION_KEY_POR_DEFECTO = 'constellation';

/** Clave de `base` con la fase de ascension: la declarada o `ascension`. */
export const ascensionKeyOf = (leveling?: Pick<LevelingDef, 'ascensionKey'> | null): string =>
  leveling?.ascensionKey ?? ASCENSION_KEY_POR_DEFECTO;

/** Clave de `base` con la constelacion: la declarada o `constellation`. */
export const constellationKeyOf = (
  leveling?: Pick<LevelingDef, 'constellationKey'> | null,
): string => leveling?.constellationKey ?? CONSTELLATION_KEY_POR_DEFECTO;

