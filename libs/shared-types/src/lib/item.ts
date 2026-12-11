import { z } from 'zod';

/** Una pieza de equipamiento concreta del inventario del usuario. */
export const ItemSchema = z.object({
  id: z.string(),
  slot: z.string(),
  /**
   * Otras ranuras donde tambien cabe. Un anillo que vale para Anillo 1 y
   * Anillo 2 se declara una vez con `slot: 'ring1', slots: ['ring2']`; el motor
   * garantiza que no se equipe dos veces y no explora las permutaciones.
   */
  slots: z.array(z.string()).optional(),
  setId: z.string().nullable(),
  name: z.string(),
  rarity: z.number().optional(),
  level: z.number().optional(),
  stats: z.record(z.string(), z.number()),
  /**
   * Requisitos para poder equiparla, contra las estadisticas del perfil base.
   * Es el patron de cualquier RPG con requisitos:
   * "necesitas 40 de Fuerza". Las piezas que el perfil no cumple se descartan
   * antes de empezar a buscar.
   */
  requires: z.record(z.string(), z.number()).optional(),
  /**
   * Grupo de exclusion mutua: como mucho UNA pieza de cada grupo puede
   * equiparse a la vez, aunque haya varias ranuras compatibles. Resuelve el
   * problema del anillo repetido cuando varias ranuras comparten inventario.
   */
  exclusiveGroup: z.string().optional(),
  /**
   * PROCEDENCIA. Nada de esto entra en el calculo: el motor solo lee `stats`.
   *
   * Existen para poder EXPORTAR lo que se importo. GOOD separa el stat
   * principal de las subestadisticas y guarda campos que el motor no necesita
   * (candado, si esta puesto, cuantas tiradas gasto); sin estos, exportar
   * perderia esa separacion y el archivo de vuelta no seria el mismo.
   *
   * `mainStatKey` es el que hace la diferencia: un `stats` plano no distingue
   * "+46.6% HP como principal" de "+46.6% repartido en subestadisticas".
   */
  mainStatKey: z.string().optional(),
  /** Subestadisticas del formato original, con su valor tal como venian. */
  sourceSubstats: z
    .array(
      z.object({
        key: z.string(),
        value: z.number(),
        /**
         * La tirada base de esa estadistica, tal como la da el GOOD.
         *
         * Hace falta para el roll value: sin ella no se sabe cuantas tiradas
         * lleva una linea. Se guarda porque el importador la recibe y perderla
         * obligaria a volver a importar para poder puntuar la pieza.
         */
        initialValue: z.number().optional(),
      }),
    )
    .optional(),
  /** El objeto estaba bloqueado en el juego. */
  lock: z.boolean().optional(),
  /** Quien lo lleva puesto, si el formato de origen lo dice. */
  location: z.string().optional(),
  /** Tiradas totales gastadas (GOOD v3). */
  totalRolls: z.number().optional(),
  /** Subestadisticas aun no desbloqueadas (GOOD v3). */
  unactivatedSubstats: z
    .array(z.object({ key: z.string(), value: z.number() }))
    .optional(),
  /** Refinamiento de un arma, R1-R5. */
  refinement: z.number().optional(),
  /**
   * Clave del objeto en el catalogo del juego ("AmosBow").
   *
   * `name` es texto visible y se traduce; la clave no. El icono y la ficha del
   * catalogo se resuelven por aqui. Sin esta clave, renombrar una entrada deja
   * las piezas ya importadas buscando su icono por un nombre que ya no existe.
   * Opcional: un inventario creado a mano puede no tenerla.
   */
  key: z.string().optional(),
  /**
   * Pasivas de la pieza, ya resueltas a numeros.
   *
   * Un arma no solo suma estadisticas: su pasiva cambia el dano bajo una
   * condicion ("+36 % contra un tipo de enemigo"). Eso no cabe en `stats`:
   * acumula siempre y la pasiva solo cuando se cumple.
   *
   * Se guarda RESUELTA y no como formula porque el motor no interpreta textos:
   * quien conoce el juego (el catalogo) decide que condicionales enciende esta
   * pieza y cuanto suma cada uno. El jugador los ve y los apaga.
   *
   *   { cond: 'baneflame', statId: 'pyro_dmg_', value: 36 }
   *   -> si `cond_baneflame` esta encendido, +36 a `pyro_dmg_`
   *
   * `cond` ausente (o `always`) es un bono que se aplica siempre: la parte de la
   * pasiva que no depende de nada.
   */
  passives: z
    .array(
      z.object({
        /** Condicional del contexto que la activa. Sin el, siempre activa. */
        cond: z.string().optional(),
        /**
         * El condicional vale por CARGAS y no por si/no.
         *
         * Kagura's Verity da +12 % por carga hasta 3. Con `porCarga`, un
         * contexto de 2 multiplica el bono por 2 en vez de tratarlo como
         * encendido.
         */
        porCarga: z.boolean().optional(),
        /** Estadistica que mueve. */
        statId: z.string(),
        /** Cuanto suma (o multiplica, segun el eje de esa estadistica). */
        value: z.number(),
        /** Para que la UI diga de que pasiva se trata. */
        label: z.string().optional(),
      }),
    )
    .optional(),
  /**
   * Modificadores aplicados a la pieza (encantamientos, prefijos, runas, gemas).
   *
   * PROCEDENCIA, igual que `passives`: el motor no los interpreta. Un resolvedor
   * los convierte a `stats` antes de buscar, y `modifiers` queda para mostrar y
   * exportar. `rank` es el nivel del modificador (1..`maxRank`).
   *
   *   { id: 'protection', rank: 3 }  ->  suma `effectsPerRank.protection * 3`
   */
  modifiers: z
    .array(z.object({ id: z.string(), rank: z.number().int().min(1) }))
    .optional(),
  /**
   * El objeto original, con los campos que este contrato no conoce.
   *
   * Se guarda para que exportar devuelva un archivo equivalente al que entro:
   * un scanner puede escribir campos propios, y perderlos convertiria a Zenith
   * en un sumidero en vez de en una herramienta.
   */
  extra: z.record(z.string(), z.unknown()).optional(),
});

export type Item = z.infer<typeof ItemSchema>;
