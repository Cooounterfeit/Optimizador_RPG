import { describe, expect, it } from 'vitest';

import { DECIMAL_DRAFT } from './ConstraintRow';

describe('valor de una restriccion a medio escribir', () => {
  it('acepta numeros incompletos con punto o coma', () => {
    for (const ok of ['', '-', '12', '-12', '12.', '12,5', '.5', ',', '-.5']) {
      expect(DECIMAL_DRAFT.test(ok), ok).toBe(true);
    }
  });

  it('rechaza letras, dos separadores o el signo fuera de lugar', () => {
    for (const ko of ['a', '1a', '1.2.3', '1,.2', '--1', '1-', ' 1']) {
      expect(DECIMAL_DRAFT.test(ko), ko).toBe(false);
    }
  });

  it('no se cuelga con una entrada larga que no encaja', () => {
    const start = performance.now();
    DECIMAL_DRAFT.test(`${'1'.repeat(100_000)}x`);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
