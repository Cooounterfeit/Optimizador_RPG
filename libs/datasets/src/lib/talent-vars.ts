/**
 * Generar una variable de contexto por CADA parametro de talento.
 *
 * POR QUE EXISTE
 * --------------
 * El motor sabe resolver un contexto con `from` (ver `contextValuesOf` en
 * `optimizer.ts`), y ya lo hace para el multiplicador de un ataque cargado. Pero
 * un personaje no tiene un ataque cargado: tiene ~22 parametros por habilidad, y
 * el objetivo es poder optimizar por CUALQUIERA de ellos.
 *
 * Escribir 3.109 contextos a mano en la plantilla serian ~20.000 lineas de JSON
 * con datos de personaje dentro, que es exactamente lo que este proyecto quito.
 * Asi que la plantilla declara una REGLA y esto la materializa.
 *
 * POR QUE POR `param` Y NO POR `index`
 * ------------------------------------
 * `index` NO es la posicion del parametro en el array: refleja el sitio en el
 * crudo de la fuente y tiene huecos. Kamisato Ayaka tiene `5-Hit DMG` en
 * `param7` con `index 6`; Ningguang empieza su skill en `index 2`. Usar `index`
 * como posicion ya provoco el desfase que documenta `talent-context.spec.ts`.
 * El `param` (`param1`, `param7`) es estable y unico por habilidad.
 *
 * POR QUE NO SE FILTRA POR OBJETIVO
 * ---------------------------------
 * Se materializa el personaje entero. Filtrar por las rutas que el objetivo de
 * turno menciona obligaria a leer formulas aqui, y al cambiar de objetivo sin
 * recargar el jugador veria el mismo numero.
 */

import {
  resolveScaling,
  scalingFromAbility,
  terminosDeTemplate,
  type EstadisticaDeEscalado,
  type ScalingStat,
  type StatScalingConfig,
} from './talent-scaling.js';
import { isHitDamage } from './talent-classify.js';
import { hitElement, infusionDe, type InfusionConfig } from './hit-element.js';

/** Forma laxa de una entrada de `talents.json`, para no atarse a un esquema. */
interface TalentsEntry {
  id?: string | number;
  name: string;
  abilities?: Record<
    string,
    {
      name?: string;
      params?: {
        id: string;
        param?: string;
        template?: string;
        unit?: string;
        values: number[] | null;
      }[];
    }
  >;
}

/** Regla declarada en la plantilla. */
export interface TalentVarsRule {
  /** Clave del dataset en `template.datasets`. */
  dataset: string;
  /** Contexto que lleva el nivel de talento (1-based). */
  levelContext: string;
  /** Habilidades a materializar, en orden. */
  abilities: string[];
  /** Prefijo de los ids generados, para no chocar con contexto escrito a mano. */
  prefix: string;
  /**
   * Habilidades cuyos golpes son fisicos. Saca la lista de `hit-element.ts`.
   *
   * Sin declararla se usan los defectos de siempre: asi las plantillas publicadas
   * siguen dando los mismos numeros.
   */
  physicalAbilities?: string[];
  /** Habilidades con stat de bono de dano propio (`dmg_<habilidad>_`). */
  abilitiesWithBonus?: string[];
  /**
   * Clasificacion fina de golpes dentro de una habilidad por patron de su nombre
   * ("Charged Attack" -> `charged`). Solo afecta a los parametros que son golpe;
   * el id de la variable sigue saliendo de la habilidad original.
   */
  hitAbilities?: { ability: string; patterns: string[] }[];
  /** Golpes de dano directo especial (Lunar/Stellar) por patron del nombre. */
  hitKinds?: { kind: string; patterns: string[] }[];
  /**
   * Clave del elemento de los golpes NO elementales (`physical` en las plantillas
   * publicadas). Sin declararla se usa la de siempre.
   */
  physicalElement?: string;
  /**
   * Nombres que son golpe aunque no digan "DMG" (`Aimed Shot`, `DoT`, ...).
   *
   * Sin esto, esos parametros generan variable pero NO aparecen en el selector de
   * golpes: el jugador no puede optimizar el cargado de un personaje cuyo golpe
   * principal se llama de otra forma.
   */
  hitPatterns?: string[];
}

/** Una variable generada, antes de escribirla como contexto. */
export interface TalentVar {
  /** Id del contexto, sin el prefijo `ctx_`. */
  id: string;
  /** Ruta que espera el motor en `talentValues`. */
  path: string;
  label: string;
  /** Habilidad de la que sale (`normal`, `skill`, `burst`...). */
  ability: string;
  /** Nombre del golpe tal como lo da el juego ("1-Hit DMG"). */
  hit: string;
  /**
   * Estadistica con la que escala el golpe.
   *
   * Se resuelve al generar la variable, no al usarla: el objetivo necesita
   * `totalHp` o `totalAtk` y adivinarlo despues obligaria a releer el dataset.
   *
   * Es TEXTO LIBRE: los cuatro nombres clasicos (`atk`, `hp`, `def`, `em`) los
   * infiere el texto del dataset y se traducen a su total; el autor puede declarar
   * cualquier id de su plantilla (`totalHp`, `fuerza`) en `statScaling`.
   */
  scaling: EstadisticaDeEscalado;
  /**
   * TODOS los sumandos del golpe, cuando escala con mas de un stat.
   *
   * `{param4:F1P} ATK+{param5:F1P} Elemental Mastery` -> dos terminos: ATK y EM.
   * El dataset trae los dos coeficientes y el extractor los etiqueto como "(1/2)" y
   * "(2/2)", que suena a dos mitades del ataque y son los dos sumandos.
   *
   * `scaling` se mantiene como el PRIMER termino por compatibilidad: quien solo mira un
   * stat sigue viendo lo de siempre. Quien quiera el golpe entero usa esto.
   */
  terms?: { param: string; stat: ScalingStat }[];
  /**
   * Si es un golpe de dano y no un enfriamiento, un coste o un bono.
   *
   * Todas las variables existen para las formulas; solo las que son dano se
   * ofrecen como objetivo. Ver `talent-classify.ts`.
   */
  isHit: boolean;
  /** Unidad del parametro (`percent` / `flat`), tal como la da el dataset. */
  unit?: string;
  /**
   * Elemento del golpe, que decide que bono de dano le aplica.
   *
   * Se resuelve con `hitElement`: depende de la habilidad y del arma, no solo del
   * elemento del personaje. Un catalizador nunca pega fisico, y el normal de una
   * espada si.
   */
  /** Clave del elemento, derivada del perfil. El motor no conoce la lista. */
  element: string;
}

const normalizar = (texto: string): string =>
  String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * Empareja el perfil con su entrada del dataset.
 *
 * Se compara por nombre normalizado y, si hace falta, sin espacios: la plantilla
 * usa `HuTao` y el dataset "Hu Tao". Es la misma regla que `hidratarPerfiles`
 * aplica a los stats base, y por la misma razon.
 */
function entradaDe(entradas: TalentsEntry[], nombre: string): TalentsEntry | undefined {
  const buscado = normalizar(nombre);
  return (
    entradas.find((e) => normalizar(e.name) === buscado) ??
    entradas.find((e) => normalizar(e.name).replace(/\s+/g, '') === buscado)
  );
}

/**
 * Variables de talento de UN personaje.
 *
 * Devuelve `[]` si el dataset no lo trae: un perfil sin talentos no rompe la
 * plantilla, simplemente sus objetivos de golpe no existen.
 *
 * `label` se arma con el nombre de la habilidad y el del golpe, que es lo que el
 * jugador reconoce: "Kamisato Art: Kabuki · 1-Hit DMG".
 */
export function talentVarsOf(
  contenido: unknown,
  nombrePersonaje: string | null | undefined,
  regla: TalentVarsRule,
  opciones: {
    /** Id del perfil en la plantilla, para resolver lo declarado a mano. */
    perfilId?: string;
    /** Stat de escalado declarado por el autor; gana sobre el texto. */
    scaling?: StatScalingConfig;
    /**
     * Stats del perfil (`sel_*`, `wt_*`), para deducir el elemento del golpe.
     *
     * Sin esto, todo golpe se resuelve con `base` vacio y por tanto fisico; el
     * consumidor veria un bono de dano equivocado en cada golpe elemental.
     */
    base?: Record<string, number>;
    /**
     * Infusiones declaradas por el autor, por perfil.
     *
     * Se resuelven aqui y no en el llamante para que el id del perfil se use una
     * sola vez: pasar `infusion` y `perfilId` por separado invita a que uno de los
     * dos se olvide.
     */
    infusions?: InfusionConfig;
    /** Flags del perfil que implican "nunca pega fisico". Los declara la plantilla. */
    alwaysElemental?: readonly string[];
  } = {},
): TalentVar[] {
  if (!nombrePersonaje) return [];
  const entradas = (contenido as { entries?: TalentsEntry[] } | null)?.entries;
  if (!Array.isArray(entradas) || entradas.length === 0) return [];

  const infusion = infusionDe(opciones.infusions, opciones.perfilId);

  const entrada = entradaDe(entradas, nombrePersonaje);
  if (!entrada?.abilities) return [];

  const out: TalentVar[] = [];
  for (const habilidad of regla.abilities) {
    const bloque = entrada.abilities[habilidad];
    if (!bloque) continue;
    const titulo = bloque.name?.trim() || habilidad;

    for (const parametro of bloque.params ?? []) {
      /** Sin serie no hay variable: un parametro vacio daria siempre 0. */
      if (!Array.isArray(parametro.values) || parametro.values.length === 0) continue;

      const clave = parametro.param ?? `param${parametro.values.length}`;
      const slug = normalizar(habilidad).replace(/\s+/g, '_');
      const claveLimpia = normalizar(clave).replace(/\s+/g, '');

      /**
       * El stat se resuelve mirando la HABILIDAD entera, no solo el parametro:
       * la senal puede estar en un hermano (Hu Tao: "ATK Increase -> Max HP").
       * Lo que declare el autor a mano gana sobre las dos.
       */
      const declarado = resolveScaling(opciones.perfilId, habilidad, parametro, opciones.scaling);
      const scaling = declarado !== 'atk' ? declarado : scalingFromAbility(parametro, bloque.params ?? []);

      /**
       * Los sumandos del golpe, leidos del TEMPLATE.
       *
       * Cuando el texto une dos stats (`{param4:...} ATK+{param5:...} Elemental Mastery`),
       * el segundo parametro no es otro golpe: es el otro coeficiente del mismo. Se guardan
       * los dos para que el objetivo pueda escribir la suma.
       *
       * Con un solo termino no se rellena: el caso comun no gana nada y no ensucia la var.
       */
      const terminos = terminosDeTemplate(parametro.template);
      const terms = terminos.length > 1 ? terminos : undefined;
      const esGolpe = isHitDamage(parametro, regla.hitPatterns);
      const habilidadGolpe = esGolpe
        ? ((regla.hitAbilities ?? []).find((h) =>
            h.patterns.some((p) => parametro.id.toLowerCase().includes(p.toLowerCase())),
          )?.ability ?? habilidad)
        : habilidad;

      out.push({
        id: `${regla.prefix}_${slug}_${claveLimpia}`,
        path: `${habilidad}.${parametro.id}`,
        label: `${titulo} · ${parametro.id}`,
        ability: habilidadGolpe,
        hit: parametro.id,
        /**
         * El stat ya viene resuelto arriba: mirando la habilidad entera cuando el
         * parametro solo no lo dice (Hu Tao: "ATK Increase -> Max HP").
         */
        scaling,
        ...(terms ? { terms } : {}),
        isHit: esGolpe,
        ...(parametro.unit ? { unit: parametro.unit } : {}),
        element: hitElement(
          habilidadGolpe,
          opciones.base,
          infusion,
          opciones.alwaysElemental,
          regla.physicalAbilities,
          regla.physicalElement,
        ),
      });
    }
  }
  return out;
}

/** El contexto que el motor necesita para que `from` resuelva estas variables. */
export function talentContextValues(
  regla: TalentVarsRule,
  variables: TalentVar[],
): Record<string, { label: string; default: number; min: number; max: number; from: { dataset: string; path: string } }> {
  const out: Record<
    string,
    { label: string; default: number; min: number; max: number; from: { dataset: string; path: string } }
  > = {};
  for (const v of variables) {
    out[v.id] = {
      label: v.label,
      /** `default` solo se usa si el dataset no trae la ruta; nunca es el valor esperado. */
      default: 0,
      /**
       * Un multiplicador de talento puede pasar de 1 (Kamisato Ayaka a nivel 15
       * da 1.22 en el primer golpe), asi que el techo no es 100 como en un tanto
       * por ciento. Se deja holgado: el recorte existe para un guardado corrupto,
       * no para limitar el juego.
       */
      min: 0,
      max: 1000,
      from: { dataset: regla.dataset, path: v.path },
    };
  }
  return out;
}
