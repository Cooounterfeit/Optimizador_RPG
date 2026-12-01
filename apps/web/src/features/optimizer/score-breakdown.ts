import type { BuildResult, GameTemplate } from '@zenith/shared-types';

/**
 * Desglose del puntaje
 * ====================
 * `BuildRow` decia "The breakdown by stat is not wired yet". El dato SI existia:
 * cada build trae `finalStats` y `derivedStats`, que son las variables que la
 * formula del objetivo uso. Lo que faltaba era leerlas.
 *
 * El desglose no recalcula nada ni intenta "despejar" el puntaje: muestra los
 * sumandos que la formula declara y su valor en esta build. Es lo que el jugador
 * necesita para entender por que gano una build sobre otra —"gana por critDmg,
 * no por ATK"— sin inventar una atribucion que la formula no tiene.
 *
 * Por que NO se reparte el puntaje entre las variables: una formula como
 * `atk * crit * (1 + bonus)` no es una suma, y dar porcentajes de "cuanto aporta
 * cada una" seria mentira. Se muestran los VALORES, y el lector hace la lectura.
 */

/** Hasta cuantos sumandos se muestran antes de resumir. */
const MAXIMO = 8;

/**
 * Las variables que aparecen en la formula del objetivo, en orden de aparicion.
 *
 * Se extraen del texto porque es la unica fuente de verdad: la formula es lo que
 * el autor escribio, y una lista paralela se desincronizaria a la primera
 * edicion.
 */
export function formulaVariables(formula: string): string[] {
  const vistas = new Set<string>();
  const patron = /[A-Za-z_][A-Za-z0-9_]*/g;
  let m: RegExpExecArray | null;
  while ((m = patron.exec(formula)) !== null) {
    const nombre = m[0];
    // Las funciones del lenguaje no son variables.
    if (/^(if|min|max|abs|floor|ceil|round|sqrt|log10|log|exp|pow|clamp)$/.test(nombre)) continue;
    vistas.add(nombre);
  }
  return [...vistas];
}

export interface BreakdownRow {
  id: string;
  label: string;
  value: number;
  /** `true` si es una estadistica del personaje; `false` si es derivada. */
  fromStats: boolean;
}

/**
 * Los sumandos del puntaje con su valor.
 *
 * Se omite lo que vale 0: un desglose lleno de ceros no se lee. Y se omite lo
 * que no se conoce: preferible una lista corta y verdadera a una completa con
 * huecos.
 */
export function scoreBreakdown(
  template: GameTemplate,
  objectiveFormula: string,
  build: BuildResult,
): BreakdownRow[] {
  const variables = formulaVariables(objectiveFormula);
  const stats = build.finalStats ?? {};
  const derivados = build.derivedStats ?? {};
  const nombres = new Map(template.stats.map((s) => [s.id, s.name]));
  const derivadosDecl = new Map((template.derived ?? []).map((d) => [d.id, d.name]));

  const filas: BreakdownRow[] = [];
  for (const id of variables) {
    const enStats = Object.prototype.hasOwnProperty.call(stats, id);
    const enDerivados = Object.prototype.hasOwnProperty.call(derivados, id);
    if (!enStats && !enDerivados) continue;

    const valor = enStats ? stats[id] : derivados[id];
    if (!Number.isFinite(valor) || valor === 0) continue;

    filas.push({
      id,
      label: nombres.get(id) ?? derivadosDecl.get(id) ?? id,
      value: valor,
      fromStats: enStats,
    });
  }

  /**
   * Primero los mayores en valor absoluto: lo que mueve el numero va arriba, y
   * con `MAXIMO` el corte deja fuera lo irrelevante en vez de lo importante.
   */
  return filas.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, MAXIMO);
}

/** ¿Hay algo que mostrar? Una formula de una sola variable no necesita desglose. */
export const hasBreakdown = (rows: readonly BreakdownRow[]): boolean => rows.length >= 2;
