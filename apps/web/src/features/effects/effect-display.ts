import type { EffectDef, GameTemplate } from '@zenith/shared-types';
import { effectContributions } from '@zenith/shared-types';

import { formatDelta, formatNumber } from '../optimizer/stat-format';

export interface EffectStatRow {
  key: string;
  label: string;
  value: string;
  text: string;
  tone: 'good' | 'bad';
}

/**
 * Convierte lo que aporta un efecto en filas para la UI.
 *
 * Una fila `stat` es una suma: se muestra con signo (`+4 Absorption`). Una
 * `contextValue` es un valor absoluto que se escribe en el contexto, no un
 * incremento: `Speed` publica la velocidad relativa resultante, así que se
 * muestra sin signo (`6.7 Relative speed`).
 */
export function effectRows(
  template: GameTemplate,
  def: EffectDef,
  level: number,
): EffectStatRow[] {
  const tone = def.kind === 'bad' ? 'bad' : 'good';

  return effectContributions(def, level).map((row, index) => {
    if (row.stat !== undefined) {
      const stat = template.stats.find((entry) => entry.id === row.stat);
      const label = stat?.name ?? row.stat;
      const value = formatDelta(row.value, stat);
      return {
        key: `stat-${row.stat}-${index}`,
        label,
        value,
        text: `${value} ${label}`,
        tone,
      };
    }

    const contextId = row.contextValue ?? 'context';
    const label = template.context?.values?.[contextId]?.label ?? contextId;
    const value = formatNumber(row.value);
    return {
      key: `context-${contextId}-${index}`,
      label,
      value,
      text: `${value} ${label}`,
      tone,
    };
  });
}
