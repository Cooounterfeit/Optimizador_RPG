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
