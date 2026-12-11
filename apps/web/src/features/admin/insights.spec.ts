import { describe, expect, it } from 'vitest';

import { countByDay, lastDays, tally } from './insights';

const NOW = Date.parse('2026-12-01T15:00:00Z');

describe('countByDay', () => {
  it('cuenta por dia y rellena con cero los dias sin nada', () => {
    const series = countByDay(
      ['2026-12-01T01:00:00Z', '2026-12-01T20:00:00Z', '2026-11-29T10:00:00Z'],
      3,
      NOW,
    );
    expect(series).toEqual([
      { day: '2026-11-29', count: 1 },
      { day: '2026-11-30', count: 0 },
      { day: '2026-12-01', count: 2 },
    ]);
  });

  it('ignora lo que cae fuera de la ventana', () => {
    expect(countByDay(['2026-10-01T00:00:00Z'], 7, NOW).every((day) => day.count === 0)).toBe(true);
  });
});

describe('tally', () => {
  it('ordena de mayor a menor', () => {
    expect(tally(['b', 'a', 'b'])).toEqual([
      { label: 'b', value: 2 },
      { label: 'a', value: 1 },
    ]);
  });

  it('junta en Other lo que no cabe, sin perder el total', () => {
    const bars = tally(['a', 'a', 'a', 'b', 'b', 'c', 'd'], 3);
    expect(bars).toEqual([
      { label: 'a', value: 3 },
      { label: 'b', value: 2 },
      { label: 'Other', value: 2 },
    ]);
  });
});

it('lastDays suma la cola de la serie', () => {
  const series = countByDay(['2026-12-01T01:00:00Z', '2026-11-20T01:00:00Z'], 30, NOW);
  expect(lastDays(series, 7)).toBe(1);
  expect(lastDays(series, 30)).toBe(2);
});
