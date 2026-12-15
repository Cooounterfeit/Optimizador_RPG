import type { EfficiencyDef } from './game-template.js';
import type { Item } from './item.js';

/** Tiradas de una pieza al maximo cuando la plantilla no lo declara. */
export const DEFAULT_MAX_ROLLS = 9;

/**
 * Roll value de una pieza: cuantas de sus tiradas posibles cayeron en stats que
 * la plantilla valora, expresado en porcentaje (0-100).
 *
 * Cada sub-estadistica se divide entre el maximo de UNA tirada de esa stat
 * (`efficiency.rolls`). La stat principal no cuenta: un flor de 4.780 HP daria
 * dieciseis tiradas y taparia todo lo demas. Las stats sin maximo declarado
 * valen 0 (la plantilla no las valora).
 *
 * Devuelve `undefined` si la plantilla no declara `efficiency` o la pieza no
 * tiene ninguna sub-estadistica valorada: mejor no ensenar nada que un 0%.
 */
export function rollValueOf(item: Item, eff: EfficiencyDef | undefined): number | undefined {
  if (!eff) return undefined;

  let rolls = 0;
  let counted = 0;
  for (const [statId, value] of Object.entries(item.stats)) {
    if (statId === item.mainStatKey) continue;
    const maxRoll = eff.rolls[statId];
    if (maxRoll === undefined || !Number.isFinite(value)) continue;
    rolls += value / maxRoll;
    counted += 1;
  }
  if (counted === 0) return undefined;

  const maxRolls = eff.maxRolls ?? DEFAULT_MAX_ROLLS;
  return Math.min(100, (rolls / maxRolls) * 100);
}
