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
 *
 * NOMBRES GENERICOS, LECTURA DOBLE
 * --------------------------------
 * Los cortes y la tabla de fases se llamaban `ascensionLevels` / `ascension` /
 * `ascensionKey`, que es el vocabulario de UN juego dentro del contrato generico.
 * Ahora son `phaseLevels` / `phaseFactors` / `phaseKey`, y los viejos se siguen
 * LEYENDO: el esquema los normaliza al cargar (asi lo que se vuelve a guardar
 * sale con los nombres nuevos) y los accesores (`phaseLevelsOf`, ...) los leen
 * tambien de las plantillas CRUDAS, que es lo que recibe el motor cuando la
 * plantilla no ha pasado por el esquema.
 */
const LevelingCamposSchema = z.object({
  /** Clave de `base` que guarda el nivel actual. La usan las formulas de crecimiento. */
  levelKey: z.string().min(1),
  /**
   * Clave de `base` que guarda la FASE del personaje.
   *
   * DOS CONSUMIDORES, UN SOLO NOMBRE
   * --------------------------------
   *  1. La fase de la curva de nivel (`statFromTable`): `base * (curva + fase)`.
   *  2. El filtro `requires` de `declaradas` con el nombre heredado `ascension`:
   *     una A4 no existe con fase 2.
   *
   * POR QUE SE DECLARA
   * ------------------
   * Antes los dos leian la clave `ascension` a pelo. Si el juego llama a esa clave
   * de otra forma (`fase`, `asc`, `etapa`), valia 0 y el efecto se descartaba EN
   * SILENCIO: el numero salia, y salia mal. Se declara aqui en vez de adivinarla por
   * parecido de nombres porque el motor no puede saber como llama cada juego a
   * sus cosas.
   *
   * OPCIONAL A PROPOSITO: sin este campo se usa `ascension`, que es el nombre de
   * todas las plantillas publicadas hasta hoy. Anadirlo no cambia ninguna.
   */
  phaseKey: z.string().min(1).optional(),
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
   *     stat(nivel) = base1 * ( curva[nivel] + fase[fase(nivel)] )
   *
   * POR QUE EXISTE
   * --------------
   * `growth` reparte el incremento total en pasos IGUALES. Eso solo es exacto en el
   * nivel maximo. Medido: a nivel 12 de 90 el desvio era del 28,4 % en HP.
   *
   * POR QUE LA FASE VA APARTE
   * -------------------------
   * La curva sola se queda corta en los niveles altos: a 90 le falta el bono de
   * fase (hasta un 4,1x en un personaje del tope de rareza). Con la curva sola, un
   * personaje daba 7048 en vez de 10360. El juego suma las dos cosas, asi que aqui
   * tambien.
   *
   * De donde sale cada numero:
   *  - `curves`: factores por nivel.
   *  - `phaseFactors`: factor por fase (0..6), CONSTANTE por tipo de curva.
   *
   * Los cortes de fase los declara `phaseLevels`. NO hay cortes por defecto: el
   * motor no puede saber cada cuantos niveles sube de fase otro juego.
   *
   * Sin este bloque, `growth` se comporta como siempre y nada cambia.
   */
  curves: z
    .record(
      z.string(),
      z.object({
        /** Factores por nivel: `values[nivel - minLevel]`, sin fase. */
        values: z.array(z.number()).min(1),
        /** Nivel que corresponde a `values[0]`. Por defecto 1. */
        minLevel: z.number().int().nonnegative().optional(),
      }),
    )
    .optional(),
  /**
   * Bono de fase por tipo de curva: `curva -> [fase0..faseN]`.
   *
   * Se indexa con el MISMO nombre que `curves`, porque ambos se eligen con el mismo
   * dato del perfil. Sin el, un perfil a nivel maximo sale muy corto; con el,
   * acierta al decimal.
   */
  phaseFactors: z.record(z.string(), z.array(z.number()).min(1)).optional(),
  /**
   * Nivel maximo de cada fase, ascendente: `[20, 40, 50, 60, 70, 80, 90]`.
   *
   * NO HAY DEFECTO. Sin cortes la fase es 0, y declarar `phaseFactors` sin cortes
   * es un error de validacion: un bono que nunca se aplica es peor que no
   * declararlo.
   */
  phaseLevels: z.array(z.number()).optional(),
  /**
   * Que curva usa cada stat: `stat -> clave de `curves``.
   *
   * Hay juegos donde una estadistica no tiene curva propia y comparte la de otra; por eso es un mapa y
   * no una regla fija.
   */
  curveOf: z.record(z.string(), z.string()).optional(),
  // ------------------------------------------------------------------ viejos
  /**
   * NOMBRES VIEJOS. Se leen y no se escriben: el `transform` de abajo los pasa a
   * `phaseLevels` / `phaseFactors` / `phaseKey` al cargar, asi que una plantilla
   * guardada se lee igual y se vuelve a guardar con los nuevos.
   */
  ascensionLevels: z.array(z.number()).optional(),
  /** @deprecated Usa `phaseFactors`. */
  ascension: z.record(z.string(), z.array(z.number()).min(1)).optional(),
  /** @deprecated Usa `phaseKey`. */
  ascensionKey: z.string().min(1).optional(),
  /**
   * Clave de `base` que guarda el RANGO del personaje (constelaciones).
   *
   * Ya no describe nada del motor: el filtro de `requires` es un mapa libre y la
   * clave la escribe la plantilla (`requires: { rango: 3 }`). Se sigue leyendo
   * porque las plantillas guardadas la traen y `requires.constellation` cuenta con
   * ella; una plantilla nueva no la declara.
   */
  constellationKey: z.string().min(1).optional(),
});

export const LevelingDefSchema = LevelingCamposSchema.transform((l) => {
  const { ascensionLevels, ascension, ascensionKey, ...resto } = l;
  const phaseLevels = l.phaseLevels ?? ascensionLevels;
  const phaseFactors = l.phaseFactors ?? ascension;
  const phaseKey = l.phaseKey ?? ascensionKey;
  return {
    ...resto,
    ...(phaseLevels !== undefined ? { phaseLevels } : {}),
    ...(phaseFactors !== undefined ? { phaseFactors } : {}),
    ...(phaseKey !== undefined ? { phaseKey } : {}),
  };
});

/** Lo que sale de validar una plantilla: solo los nombres nuevos. */
export type LevelingDef = z.infer<typeof LevelingDefSchema>;

/**
 * Lo que puede traer una plantilla ANTES de validarla: los dos juegos de
 * nombres. Es el tipo de lo que leen el motor y la app cuando el objeto viene de
 * un `JSON.parse` (fixtures, pruebas de paridad), que no pasa por el esquema.
 */
export type LevelingDefCrudo = z.input<typeof LevelingDefSchema>;

/**
 * Como se llama en `base` cada clave del perfil cuando la plantilla no lo dice.
 *
 * ES UN DEFECTO, NO UNA REGLA
 * ---------------------------
 * Los nombres son los de las plantillas ya publicadas, y existen para que
 * anadir `phaseKey` / `constellationKey` no cambie ningun numero de nadie. La
 * plantilla es la que manda en cuanto declara los suyos.
 *
 * Vive aqui, y no en el motor, porque lo leen cuatro sitios de tres librerias
 * (el motor, la hidratacion del dataset y el export de la app). Cuatro copias de
 * `'ascension'` acaban discrepando, que es justo el fallo que esto cierra.
 */
export const PHASE_KEY_POR_DEFECTO = 'ascension';

/** Lo mismo para el rango (constelaciones). */
export const CONSTELLATION_KEY_POR_DEFECTO = 'constellation';

/**
 * La forma de `leveling` que leen los accesores: cualquiera de los dos juegos de
 * nombres. Los dos son opcionales porque un objeto crudo puede traer solo los
 * viejos.
 */
export interface FasesDeNivel {
  phaseLevels?: number[];
  phaseFactors?: Record<string, number[]>;
  phaseKey?: string;
  ascensionLevels?: number[];
  ascension?: Record<string, number[]>;
  ascensionKey?: string;
  constellationKey?: string;
}

/** Cortes de fase: `phaseLevels`, o su nombre viejo. Sin cortes, `undefined`. */
export const phaseLevelsOf = (
  leveling?: Pick<FasesDeNivel, 'phaseLevels' | 'ascensionLevels'> | null,
): number[] | undefined => leveling?.phaseLevels ?? leveling?.ascensionLevels;

/** Factores por fase: `phaseFactors`, o su nombre viejo. */
export const phaseFactorsOf = (
  leveling?: Pick<FasesDeNivel, 'phaseFactors' | 'ascension'> | null,
): Record<string, number[]> | undefined => leveling?.phaseFactors ?? leveling?.ascension;

/** Clave de `base` con la fase: la declarada (nueva o vieja) o `ascension`. */
export const phaseKeyOf = (
  leveling?: Pick<FasesDeNivel, 'phaseKey' | 'ascensionKey'> | null,
): string => leveling?.phaseKey ?? leveling?.ascensionKey ?? PHASE_KEY_POR_DEFECTO;

/** Clave de `base` con el rango: la declarada o `constellation`. */
export const constellationKeyOf = (
  leveling?: Pick<FasesDeNivel, 'constellationKey'> | null,
): string => leveling?.constellationKey ?? CONSTELLATION_KEY_POR_DEFECTO;
