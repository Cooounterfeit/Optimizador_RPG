/**
 * Con que estadistica escala el dano de un golpe.
 *
 * POR QUE EXISTE
 * --------------
 * El dataset de talentos da el multiplo (0.447) pero NO dice de que se
 * multiplica. Es el unico dato que falta para calcular un golpe, y es el peor
 * de todos los huecos: un golpe mal escalado no da error, da un numero
 * plausible y equivocado.
 *
 * DE DONDE SALE
 * -------------
 * Tres capas, en este orden de precedencia:
 *
 *   1. `statScaling` explicito del autor (lo manda siempre).
 *   2. El TEXTO del parametro: la fuente escribe "Max HP" / "Max DEF" /
 *      "Elemental Mastery" cuando el golpe no escala con ataque.
 *   3. ATAQUE por defecto, que es el caso mayoritario del juego.
 *
 * La capa 2 es la que hace esto util sin trabajo manual: medido sobre el dataset
 * real, detecta solos los personajes correctos (Hu Tao, Yelan, Neuvillette ->
 * HP; Noelle, Albedo, Chiori -> DEF; Nahida, Alhaitham -> EM).
 *
 * POR QUE LA LISTA GANA AL TEXTO
 * ------------------------------
 * El texto tiene falsos positivos: un escudo que menciona "HP" no hace que su
 * golpe escale con HP. Cuando el autor escribe la lista, sabe mas que la regex.
 */

/**
 * Los stats que el TEXTO del dataset sabe nombrar.
 *
 * Es una lista cerrada a proposito: sale de leer "Max HP", "Max DEF" y "Elemental
 * Mastery", que es lo que la fuente escribe. NO limita lo que el autor puede
 * declarar en `statScaling`: ahi vale cualquier id de `stats`/`derived` de la
 * plantilla (ver `EstadisticaDeEscalado`).
 */
export type ScalingStat = 'atk' | 'hp' | 'def' | 'em';

/**
 * El stat con el que escala un golpe, ya resuelto.
 *
 * Es TEXTO LIBRE porque el autor puede declarar cualquier id de su plantilla
 * (`totalHp`, `eleMas`, `fuerza`). Los cuatro nombres de `ScalingStat` son los que
 * ademas se pueden inferir del texto, y se traducen a su total (`atk` ->
 * `totalAtk`) en `statDeEscalado` (`@zenith/shared-types`).
 */
export type EstadisticaDeEscalado = string;

/** Un termino del template: que coeficiente multiplica a que stat. */
export interface TerminoDeTemplate {
  /** Nombre del parametro tal como lo nombra el texto (`param4`). */
  param: string;
  stat: ScalingStat;
}

/**
 * Los TERMINOS de un template, en orden.
 *
 * POR QUE HACE FALTA LEER EL TEMPLATE
 * -----------------------------------
 * Un golpe puede escalar con DOS stats sumados, y el texto lo dice:
 *
 *   "{param4:F1P} ATK+{param5:F1P} Elemental Mastery"
 *
 * O sea: `param4` multiplica al ATK y `param5` al EM. El dataset trae los dos
 * coeficientes (0.672 y 1.344) y el extractor los etiqueto como "(1/2)" y "(2/2)", que
 * suena a dos mitades de un ataque y en realidad son los dos sumandos de la misma
 * formula. Verificado contra GO: `mirrorDmgAtk` y `mirrorDmgEm` leen esos dos indices.
 *
 * Sin leer el template, el clasificador ve "Elemental Mastery" y decide `em`, tirando el
 * ATK: el golpe pierde su termino principal y da un numero plausible y falso.
 *
 * El stat de cada termino es el que aparece DESPUES de su `{param}`, no el de la frase
 * entera. Esa distincion es todo el asunto.
 */
export function terminosDeTemplate(template: string | undefined): TerminoDeTemplate[] {
  const texto = String(template ?? '');
  const out: TerminoDeTemplate[] = [];
  /**
   * `{paramN:formato}` seguido del nombre del stat. El nombre puede ser "ATK", "Max HP",
   * "DEF" o "Elemental Mastery".
   *
   * El corte es perezoso y termina en el SIGUIENTE `{param`, en un `+` que abre otro
   * termino, o al final. No vale cortar en cualquier `}`: "Max HP" lleva espacio y el
   * `\s*` del lookahead se comia el nombre corto.
   */
  const re = /\{param(\d+)[^}]*\}\s*([A-Za-z][A-Za-z ]*?)(?=\s*\+\s*\{param|\s*[})]\s*[+\u00d7x]|\s*$|\s*\/)/g;
  for (const m of texto.matchAll(re)) {
    const stat = statDeNombre(m[2]);
    if (stat) out.push({ param: `param${m[1]}`, stat });
  }
  return out;
}

/** Traduce el nombre de stat que escribe el texto a la clave interna. */
function statDeNombre(nombre: string): ScalingStat | null {
  const t = nombre.trim().toLowerCase();
  if (/elemental mastery/.test(t)) return 'em';
  if (/max hp|\bhp\b/.test(t)) return 'hp';
  if (/max def|\bdef\b/.test(t)) return 'def';
  if (/\batk\b/.test(t)) return 'atk';
  return null;
}

/** Estadisticas con las que puede escalar un golpe, para validar configuracion. */
export const SCALING_STATS: readonly ScalingStat[] = ['atk', 'hp', 'def', 'em'];

/**
 * Texto que declara que un golpe NO escala con ataque.
 *
 * La fuente solo escribe el stat cuando no es ataque, asi que la presencia es la
 * senal. Se exige la forma "Max HP" o "HP" como palabra para no confundirla con
 * "Healing HP" ni con nombres de habilidad.
 */
const POR_HP = /\bMax HP\b|\bHP\b/;
const POR_DEF = /\bMax DEF\b|\bDEF\b/;
const POR_EM = /Elemental Mastery/i;

/**
 * Lo que puede curar, escudar o COSTAR menciona HP sin que su dano escale con HP.
 *
 * Sin esto, "Shield HP" haria que el golpe de escudo de Diona escalara con HP.
 * Se descarta por el nombre del parametro, no por el de la habilidad: una
 * habilidad puede tener un golpe de dano y un escudo a la vez.
 *
 * Las palabras de la segunda lista NO son teoricas: salen de medir el dataset
 * real, donde aparecian como falsos positivos con HP:
 *
 *   Amber / Ganyu / Ningguang  -> "Inherited HP"      (atributo heredado)
 *   Xiao                       -> "Life Drain" + "Current HP Per Second"
 *   Lyney                      -> "Grin-Malkin Hat Inherited HP"
 *   Clorinde                   -> "Bond of Life Gain"
 *
 * Sin esas exclusiones, cuatro personajes que escalan con ATK se calculaban con
 * HP. Es exactamente el fallo silencioso que esta funcion existe para evitar.
 */
const NO_ESCALA =
  /Heal|Shield|Recovery|Regen|Absorption|Bonus|Increase|Reduction|Duration|CD|Cost|Ratio|Inherited|Drain|Gain|Per Second|Bond of Life|Current HP/i;

/** Lo que entra en la deteccion: el parametro y el nombre de su habilidad. */
export interface ParametroComoTexto {
  id: string;
  template?: string;
}

/**
 * Stat inferido del texto. Si no hay senal, ataque.
 *
 * Se mira primero el `template` (lo que la fuente puso pegado al numero) y
 * despues el `id` del parametro. El nombre de la habilidad NO entra: una
 * habilidad que se llama "Rite of Progeniture: Tidal Wave" no dice con que
 * escala ninguno de sus golpes.
 *
 * LIMITE CONOCIDO, medido
 * -----------------------
 * La senal puede estar en OTRO parametro de la misma habilidad. Hu Tao:
 *
 *   param2 "ATK Increase"      -> "{param2:F2P} Max HP"     <- la senal
 *   param3 "Blood Blossom DMG" -> "{param3:P}"              <- el golpe, sin senal
 *
 * Por eso existe `scalingFromAbility`, que mira la habilidad entera. Esta
 * funcion sola se queda en ataque, que es el default del que no hay que
 * arrepentirse.
 */
export function scalingFromText(parametro: ParametroComoTexto): ScalingStat {
  const texto = `${parametro.template ?? ''} ${parametro.id}`;

  /** Un bono o un escudo no es un golpe: su stat no dice nada del dano. */
  if (NO_ESCALA.test(parametro.id)) return 'atk';

  if (POR_EM.test(texto)) return 'em';
  if (POR_HP.test(texto)) return 'hp';
  if (POR_DEF.test(texto)) return 'def';
  return 'atk';
}

/**
 * Stat que declara el TEXTO de un parametro, sin mirar su nombre.
 *
 * POR QUE ES OTRA FUNCION
 * -----------------------
 * `scalingFromText` descarta lo que su nombre desmiente ("Increase", "Bonus"),
 * porque para un GOLPE eso significa que no es dano. Pero al buscar la senal en
 * un HERMANO la pregunta es distinta: "ATK Increase -> Max HP" declara HP aunque
 * su nombre diga Increase.
 *
 * Confundir las dos preguntas fue el fallo: la herencia llamaba a
 * `scalingFromText`, que rechazaba justo el parametro que tenia la senal.
 */
function statDeclaradoEnTexto(template: string | undefined): ScalingStat | null {
  const texto = template ?? '';
  if (POR_EM.test(texto)) return 'em';
  if (POR_HP.test(texto)) return 'hp';
  if (POR_DEF.test(texto)) return 'def';
  return null;
}

/**
 * Un parametro que declara un stat pero cuya MAGNITUD es cura, escudo o coste.
 *
 * POR QUE HACE FALTA
 * ------------------
 * La herencia encontro "Healing -> Max HP" en la misma habilidad que un golpe y
 * le presto el HP. Eso puso a Bennett, Barbara, Diona y Baizhu escalando con HP
 * cuando en el juego pegan con ATK: sus habilidades CURAN con HP, pero su dano no.
 *
 * El caso legitimo es otro: "ATK Increase -> Max HP" de Hu Tao describe como se
 * calcula el ATAQUE, no una curacion.
 */
const ES_MAGNITUD_NO_DANINA = /Heal|Shield|Regen|Recovery|Absorption|Cost|Drain|Consumption|Gain/i;

/**
 * Stat inferido mirando la habilidad ENTERA, no solo el parametro.
 *
 * POR QUE
 * -------
 * Cuando el golpe no dice con que escala pero otro parametro de la misma
 * habilidad si (`ATK Increase: x% Max HP`), la senal es del golpe tambien. Es el
 * caso de Hu Tao: su Blood Blossom escala con HP aunque su propio texto no lo
 * diga.
 *
 * REGLA: solo se hereda de un parametro cuya senal sea INEQUIVOCA (menciona el
 * stat en su plantilla) y que no sea un bono de dano. Si la habilidad mezcla
 * senales, se queda en ataque: es el valor del que no hay que arrepentirse.
 */
export function scalingFromAbility(
  parametro: ParametroComoTexto,
  hermanos: readonly ParametroComoTexto[],
): ScalingStat {
  const propio = scalingFromText(parametro);
  if (propio !== 'atk') return propio;

  /** Los stats que declaran los hermanos de la habilidad. */
  const senales = new Set<ScalingStat>();
  for (const h of hermanos) {
    if (h === parametro) continue;

    /**
     * Un BONO DE DANO no presta su stat al golpe ("Skill DMG Bonus" no dice con
     * que escala el skill).
     */
    if (/DMG|Bonus/i.test(h.id)) continue;

    /**
     * Y lo que CURA, ESCUDA o CUESTA tampoco, aunque mencione Max HP. Ese HP es
     * el tamano de la curacion, no el stat del dano: Bennett cura con HP pero su
     * burst pega con ATK.
     */
    if (ES_MAGNITUD_NO_DANINA.test(h.id)) continue;

    const s = statDeclaradoEnTexto(h.template);
    if (s) senales.add(s);
  }

  /** Si los hermanos no se ponen de acuerdo, no se hereda nada. */
  return senales.size === 1 ? [...senales][0] : 'atk';
}

/** Lo que el autor declara a mano, por perfil y habilidad. */
export type StatScalingConfig = Record<string, Partial<Record<string, EstadisticaDeEscalado>>>;

/**
 * Resuelve el stat de un golpe con las tres capas.
 *
 * @param perfil   Id del perfil en la plantilla (`HuTao`, no "Hu Tao").
 * @param habilidad `normal`, `skill` o `burst`.
 * @param parametro el parametro del dataset, para leer su texto.
 * @param config    lo que declaro el autor; gana sobre el texto.
 */
export function resolveScaling(
  perfil: string | undefined,
  habilidad: string,
  parametro: ParametroComoTexto,
  config?: StatScalingConfig,
): EstadisticaDeEscalado {
  const declarado = perfil ? config?.[perfil]?.[habilidad] : undefined;
  if (declarado) return declarado;
  return scalingFromText(parametro);
}

/**
 * Avisos sobre una configuracion, para que el auditor pueda decirlos.
 *
 * Un stat mal escrito no rompe nada: el golpe cae a ataque y da un numero
 * plausible. Por eso hay que revisarlo aparte.
 *
 * QUE ES UN STAT VALIDO
 * ---------------------
 * Los cuatro nombres de siempre (`atk`, `hp`, `def`, `em`) valen siempre: son la
 * forma heredada y se traducen a su total. Cualquier otro valor tiene que existir
 * en la plantilla, y para eso hay que pasarle `stats` y `derived`: sin esos
 * conjuntos solo se pueden revisar los cuatro de siempre, que es lo que hacia antes
 * de abrir el tipo.
 */
export function revisarConfig(
  config: StatScalingConfig,
  plantilla?: { stats?: ReadonlySet<string>; derivados?: ReadonlySet<string> },
): string[] {
  const avisos: string[] = [];
  const deSiempre = (stat: string | undefined): boolean =>
    stat !== undefined && (SCALING_STATS as readonly string[]).includes(stat);
  const existeEnPlantilla = (stat: string | undefined): boolean =>
    stat !== undefined &&
    (deSiempre(stat) || Boolean(plantilla?.stats?.has(stat)) || Boolean(plantilla?.derivados?.has(stat)));

  for (const [perfil, porHabilidad] of Object.entries(config)) {
    for (const [habilidad, stat] of Object.entries(porHabilidad ?? {})) {
      if (!existeEnPlantilla(stat)) {
        avisos.push(
          `${perfil}.${habilidad}: "${stat}" no es un stat ni un derivado de la plantilla (${SCALING_STATS.join(', ')} valen siempre)`,
        );
      }
      if (stat === 'atk') {
        avisos.push(`${perfil}.${habilidad}: declara "atk", que ya es el valor por defecto`);
      }
    }
  }
  return avisos;
}
