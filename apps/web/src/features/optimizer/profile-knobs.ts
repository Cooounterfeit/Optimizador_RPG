import {
  constellationKeyOf,
  phaseKeyOf,
  talentLevelKeysOf,
  type Declaradas,
  type GameTemplate,
} from '@zenith/shared-types';

import { gameCopy } from '../game/copy';

/**
 * Numeros del personaje que no son estadisticas
 * =============================================
 * Constelacion, nivel de talento, etapa... son numeros DEL PERSONAJE que no se
 * acumulan como una estadistica y que el motor expone como `base_<clave>`. La
 * ficha los deja editar porque hasta ahora solo se podian traer de un archivo
 * GOOD: un personaje sin archivo no podia tener rango.
 *
 * ANTES ESTABAN CABLEADOS
 * -----------------------
 * `CharacterPanel` ofrecia `constellation` y los tres `talent_auto/skill/burst`
 * con topes escritos (6 y 15). Eso es el vocabulario y la escala de UN juego:
 * uno con tres etapas veia un desplegable de 0 a 6 que no significa nada.
 *
 * DE DONDE SALEN AHORA
 * --------------------
 *  1. Las claves que la plantilla resuelve desde el perfil: todo valor de
 *     `context.values` con `from.profileKey` declara su etiqueta y su `max`.
 *  2. La clave de RANGO (`leveling.constellationKey`), con el techo que exigen
 *     las `declaradas` de la plantilla (`requires: { rango: 3 }`).
 *  3. Los niveles de talento (`talentVars.talentLevelKeys`), con el techo del
 *     contexto que lleva el nivel (`talentVars.levelContext`).
 *
 * Sin ninguna de las tres no hay bloque: el panel no ofrece ajustes que la
 * plantilla no declare, en vez de inventarse un tope.
 */
export interface ProfileKnob {
  /** Clave de `base` que se edita. */
  key: string;
  label: string;
  /** Tope del desplegable. Nunca menor que el valor actual. */
  max: number;
  value: number;
}

/** Un objeto del que se pueden derivar ajustes (la plantilla entera sirve). */
export type KnobSource = Pick<
  GameTemplate,
  'context' | 'declaradas' | 'talentVars' | 'leveling'
>;

/** Techo que las declaradas exigen para una clave del perfil (0 si ninguna). */
export function requiredMax(declaradas: Declaradas | undefined, key: string): number {
  let max = 0;
  for (const lista of Object.values(declaradas ?? {})) {
    for (const declarada of lista) {
      const valor = declarada.requires?.[key];
      if (typeof valor === 'number' && valor > max) max = valor;
    }
  }
  return max;
}

/**
 * Los ajustes del personaje, con su tope, que la plantilla declara.
 *
 * `labels` son los nombres visibles que trae el propio perfil
 * (`baseProfiles[].labels`); sin ellos se usa el texto de la UI y, en ultimo
 * termino, la clave cruda.
 */
export function profileKnobs(
  template: KnobSource,
  base: Record<string, number>,
  labels?: Record<string, string>,
): ProfileKnob[] {
  const out: ProfileKnob[] = [];
  const vistos = new Set<string>();
  const fase = phaseKeyOf(template.leveling);
  const rango = constellationKeyOf(template.leveling);

  const anadir = (key: string, nombre: string | undefined, tope: number): void => {
    if (vistos.has(key) || key === fase) return;
    const actual = base[key];
    if (typeof actual !== 'number') return;
    vistos.add(key);
    out.push({
      key,
      label: labels?.[key] ?? nombre ?? gameCopy.cockpit.profileKeyLabels[key] ?? key,
      // El valor guardado puede venir de un archivo GOOD fuera de escala: el
      // desplegable tiene que poder ensenarlo aunque el techo declarado sea menor.
      max: Math.max(tope, actual),
      value: actual,
    });
  };

  /** 1. Valores de contexto que salen de una clave del perfil. */
  for (const valor of Object.values(template.context?.values ?? {})) {
    const from = valor.from;
    if (!from || !('profileKey' in from) || valor.max === undefined) continue;
    anadir(from.profileKey, valor.label, valor.max);
  }

  /** 2. La clave de rango, si alguna declarada la exige. */
  const topeRango = requiredMax(template.declaradas, rango);
  if (topeRango > 0) anadir(rango, undefined, topeRango);

  /**
   * 3. Los niveles de talento, con el techo del contexto que los lleva.
   *
   * Sin ese contexto no hay escala declarada, asi que no se ofrece el control:
   * un tope inventado seria volver al `15`.
   */
  const nivelTalento = template.talentVars
    ? template.context?.values?.[template.talentVars.levelContext]
    : undefined;
  if (template.talentVars && nivelTalento?.max !== undefined) {
    for (const key of talentLevelKeysOf(template.talentVars)) {
      anadir(key, undefined, nivelTalento.max);
    }
  }

  return out;
}
