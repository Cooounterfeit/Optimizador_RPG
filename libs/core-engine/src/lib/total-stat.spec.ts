import { describe, expect, it } from 'vitest';

import { compileFormula } from './formula.js';

/**
 * QUE VARIABLE ES "EL TOTAL".
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * Al comparar contra el panel de GO reporte un 3,78 % de diferencia en HP que no
 * existia. Compare `finalStats.hp` —la suma de aportaciones PLANAS— contra el
 * "Total HP" de GO, que incluye los porcentuales.
 *
 * El desglose de GO lo dice con todas las letras:
 *
 *   Total HP 17064 = Char. HP 12296 * (100% + Art. HP 5.3%) + Art. HP 4123
 *
 * Esta prueba fija cual es cual, para no volver a confundirlos:
 *
 *   finalStats.hp  = base + plano            (NO es el total)
 *   totalHp        = base*(1+pct/100)+plano  (el total que muestra GO)
 */
describe('el total de un stat es el derivado, no finalStats', () => {
  const evaluar = (formula: string, valores: Record<string, number>) => {
    const nombres = Object.keys(valores);
    const idx = new Map(nombres.map((n, i) => [n, i]));
    return compileFormula(formula, idx)(new Float64Array(nombres.map((n) => valores[n])));
  };

  /** Los tres sumandos del desglose de GO para Eula. */
  const eula = { base_hp: 12295.8679, hp: 4123, hp_: 5.3 };

  it('la formula de totalHp reproduce el 17064 de GO', () => {
    /** La formula real de la plantilla. */
    const total = evaluar('base_hp * (1 + hp_/100) + hp', eula);
    expect(total, `totalHp ${total}`).toBeCloseTo(17070.55, 1);
    /** 17070,55 contra 17064 de GO: el 0,04 % es el redondeo de su panel. */
    expect(Math.abs(total - 17064) / 17064).toBeLessThan(0.001);
  });

  it('y NO es la suma plana, que es lo que da finalStats', () => {
    /**
     * Si alguien vuelve a comparar esto contra el total, esta prueba lo delata:
     * la diferencia es el 5,3 % de los porcentuales, un 3,78 % del total.
     */
    const plana = eula.base_hp + eula.hp;
    expect(plana, 'suma plana').toBeCloseTo(16418.87, 1);
    expect(Math.abs(plana - 17064) / 17064, 'la suma plana NO cuadra').toBeGreaterThan(0.03);
  });
});
