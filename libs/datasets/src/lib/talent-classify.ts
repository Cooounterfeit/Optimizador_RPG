/**
 * Que parametro de talento es un GOLPE de dano.
 *
 * POR QUE EXISTE
 * --------------
 * Un personaje tiene ~22 parametros por habilidad, pero no todos son dano:
 * enfriamientos, coste de energia, duracion de un escudo, radios, ratios de
 * conversion. Medido sobre el dataset real: de los 2.946 parametros con valores,
 * unos 1.900 son dano.
 *
 * Sin este filtro, el selector de objetivos ofrece "Energy Cost" y "CD" como
 * cosas que optimizar, que no significa nada.
 *
 * POR QUE SE FILTRA AQUI Y NO AL GENERAR LAS VARIABLES
 * ---------------------------------------------------
 * Las variables de contexto se generan para TODOS los parametros, porque una
 * pasiva puede necesitar el ratio de conversion de un escudo. Lo que se filtra
 * es la lista de OBJETIVOS: el jugador solo elige entre golpes, pero las
 * formulas siguen teniendo todo lo que necesitan.
 *
 * EL RIESGO
 * ---------
 * Un golpe mal excluido desaparece del selector y nadie se entera; uno mal
 * incluido da un objetivo que optimiza una tonteria. Se prefiere el segundo
 * error: se ve en la lista y se nota. Las exclusiones de abajo salen de medir
 * el dataset, no de imaginar.
 */

/** Lo que se parece a dano pero no lo es, con los casos reales que lo probaron. */
const NO_ES_DANO = [
  /** "Wave Momentum DMG Bonus": un bono, no un golpe. */
  'Bonus',
  /** "Burst DMG Increase" */
  'Increase',
  /** "DMG Reduction" */
  'Reduction',
  /** Ratios de conversion de estadistica. */
  'Conversion',
  /** "Shield Duration", "Duration" */
  'Duration',
  /** "CD", "Cooldown" */
  'CD',
  'Cooldown',
  /** "Energy Cost", "HP Cost" */
  'Cost',
  /** "Radius" */
  'Radius',
  /** "Energy Regeneration" */
  'Energy',
  /** "Interval" */
  'Interval',
  /** "Ratio" */
  'Ratio',
  /** "Consumption" */
  'Consumption',
  /** "HP Regeneration", "Healing" */
  'Regen',
  'Heal',
  /** "Shield HP" */
  'Shield',
  /**
   * "DMG Absorption": el escudo de Noelle se llama asi (160 % de DEF + 769).
   * Absorber dano no es hacer dano. Se encontro con el control inverso: un
   * parametro aceptado cuyo nombre deberia haberlo desmentido.
   */
  'Absorption',
  /** "Bond of Life Gain" */
  'Gain',
  /** "Life Drain" */
  'Drain',
  /** "Inherited HP" */
  'Inherited',
];

export interface ParametroClasificable {
  id: string;
  /** `percent` o `flat` en el dataset. */
  unit?: string;
}

/**
 * ¿Este parametro es un golpe de dano?
 *
 * Tres condiciones, en orden de fuerza:
 *
 *  1. Su nombre lo declara: lleva "DMG".
 *  2. Su nombre no lo desmiente: no es un bono, un coste ni una duracion.
 *  3. Su unidad es `percent`: un multiplicador de dano siempre lo es. Un `flat`
 *     que mencione DMG suele ser un valor fijo del juego, no un escalado.
 */
export function isHitDamage(
  parametro: ParametroClasificable,
  /** Nombres declarados por la plantilla que son golpe sin decir "DMG". */
  aceptar: readonly string[] = [],
): boolean {
  const id = parametro.id ?? '';
  const normalizado = id.toLowerCase();

  /**
   * Lo declara el nombre, o lo declara la plantilla.
   *
   * `Aimed Shot`, `DoT` y el cargado de un personaje concreto son dano y no llevan
   * "DMG" en el dataset. La lista vive en la plantilla porque son nombres de un
   * juego; la libreria solo la aplica. El producto de referencia las modela todas,
   * asi que perderlas era una omision, no una decision.
   */
  const loDeclara =
    /DMG/i.test(id) || aceptar.some((patron) => normalizado.includes(patron.toLowerCase()));
  if (!loDeclara) return false;
  if (NO_ES_DANO.some((palabra) => id.includes(palabra))) return false;

  /**
   * Sin `unit` (dataset viejo o parametro a mano) se acepta: el nombre ya dijo
   * que es dano, y rechazarlo dejaria un golpe fuera sin motivo.
   */
  if (parametro.unit && parametro.unit !== 'percent') return false;

  return true;
}

/**
 * Aviso para el autor: un parametro que menciona DMG y se excluyo.
 *
 * Sirve para revisar que las exclusiones no se estan comiendo golpes de verdad.
 * No es un fallo: se listan para que alguien las mire una vez.
 */
export function motivoDeExclusion(parametro: ParametroClasificable): string | null {
  if (isHitDamage(parametro)) return null;
  const id = parametro.id ?? '';
  if (!/DMG/i.test(id)) return 'no menciona DMG';
  const palabra = NO_ES_DANO.find((p) => id.includes(p));
  if (palabra) return `excluido por "${palabra}"`;
  if (parametro.unit && parametro.unit !== 'percent') return `unidad ${parametro.unit}, no percent`;
  return 'desconocido';
}
