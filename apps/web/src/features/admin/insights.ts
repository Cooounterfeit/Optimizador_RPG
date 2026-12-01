/**
 * Calculos del panel que no dependen de la red, para poder probarlos sueltos.
 */

export interface DayCount {
  /** `YYYY-MM-DD`, en UTC: es lo que guarda Postgres y asi no salta un dia con la zona horaria. */
  day: string;
  count: number;
}

export interface Bar {
  label: string;
  value: number;
}

const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Cuenta fechas por dia en los ultimos `days` dias, incluido hoy. Los dias sin
 * nada salen con 0: un hueco en la serie se leeria como "no hay datos" y es
 * "no paso nada", que es otra cosa.
 */
export function countByDay(dates: string[], days: number, now = Date.now()): DayCount[] {
  const counts = new Map<string, number>();
  for (let i = days - 1; i >= 0; i -= 1) counts.set(dayKey(now - i * 86_400_000), 0);
  for (const date of dates) {
    const key = dayKey(Date.parse(date));
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count }));
}

/** Cuantas veces aparece cada etiqueta, de mayor a menor, con lo que sobra de `top` en "Other". */
export function tally(labels: string[], top = 6, other = 'Other'): Bar[] {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  const sorted = [...counts]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  if (sorted.length <= top) return sorted;
  const rest = sorted.slice(top - 1).reduce((sum, bar) => sum + bar.value, 0);
  return [...sorted.slice(0, top - 1), { label: other, value: rest }];
}

/** Suma de los ultimos `n` dias de una serie diaria. */
export const lastDays = (series: DayCount[], n: number) =>
  series.slice(-n).reduce((sum, day) => sum + day.count, 0);
