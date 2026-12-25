import { solve } from '@zenith/core-engine';
import type { SolveRequest } from '@zenith/shared-types';

export interface ConstraintImpact {
  /** Cuanto sube el mejor score si se quita esta condicion. `null` = no calculado. */
  gain: number | null;
  /** `true` si el optimo sin la condicion quedo demostrado; `false` = cota (estimado). */
  exact: boolean;
}

/**
 * Impacto de cada condicion: cuanto mejora el resultado si se quita ESA.
 *
 * Se corre el solver una vez por condicion, sin ella y con las demas iguales, y
 * se compara el mejor score con el de la corrida actual. No es aditivo: quitar
 * dos a la vez no da la suma de sus impactos.
 *
 * Es costoso (N corridas cortas), por eso se pide con un boton y no se calcula
 * solo. Si la corrida sin la condicion no llego a demostrar su optimo, el valor
 * es una cota y se marca como estimado.
 */
export function computeConstraintImpact(
  request: SolveRequest,
  baseScore: number,
  deadlineMs = 1500,
): ConstraintImpact[] {
  return request.constraints.map((_, index) => {
    const sin = request.constraints.filter((__, j) => j !== index);
    const r = solve({ ...request, constraints: sin, topN: 1 }, { deadlineMs });
    const best = r.builds[0];
    if (!best) return { gain: null, exact: false };
    return { gain: best.score - baseScore, exact: r.stats.provenOptimal };
  });
}
