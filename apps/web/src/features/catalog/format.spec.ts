import { describe, expect, it } from 'vitest';

import { formatVotes } from './format';

describe('formatVotes', () => {
  it('deja exactos los numeros de tres cifras', () => {
    expect(formatVotes(0)).toBe('0');
    expect(formatVotes(7)).toBe('7');
    expect(formatVotes(999)).toBe('999');
  });

  it('usa k con un decimal hasta 99.9k', () => {
    expect(formatVotes(1_000)).toBe('1k');
    expect(formatVotes(1_200)).toBe('1.2k');
    expect(formatVotes(9_999)).toBe('10k');
    expect(formatVotes(12_345)).toBe('12.3k');
    expect(formatVotes(99_999)).toBe('100k');
  });

  it('usa k entero de 100k en adelante', () => {
    expect(formatVotes(123_000)).toBe('123k');
    expect(formatVotes(999_100)).toBe('999k');
  });

  it('sube de escala cuando el redondeo llega a 1000', () => {
    expect(formatVotes(999_999)).toBe('1M');
  });

  it('usa M, B y T', () => {
    expect(formatVotes(1_000_000)).toBe('1M');
    expect(formatVotes(1_123_456)).toBe('1.1M');
    expect(formatVotes(1_000_000_000)).toBe('1B');
    expect(formatVotes(1_234_567_890_123)).toBe('1.2T');
  });

  it('no muestra negativos', () => {
    expect(formatVotes(-5)).toBe('0');
  });
});
