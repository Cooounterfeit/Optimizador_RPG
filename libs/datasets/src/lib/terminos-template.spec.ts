/**
 * LEER LOS DOS COEFICIENTES DE UN GOLPE.
 *
 * El dataset escribe el escalado en el `template`, y cuando un golpe escala con dos stats
 * los suma explicitamente:
 *
 *   "{param4:F1P} ATK+{param5:F1P} Elemental Mastery"
 *
 * `param4` multiplica al ATK y `param5` al EM. Los dos coeficientes ESTAN en el dataset;
 * el fallo era nuestro modelo, que solo admite un `scaling`.
 *
 * El sufijo "(1/2)" / "(2/2)" que puso el extractor no significa "dos mitades del ataque":
 * significa "primero el ATK, luego el EM". Verificado contra el codigo de GO, que lee esos
 * mismos indices como `mirrorDmgAtk` y `mirrorDmgEm`.
 */
import { describe, expect, it } from 'vitest';

import { terminosDeTemplate } from './talent-scaling.js';

describe('terminosDeTemplate', () => {
  it('lee ATK + EM en orden, cada uno con su parametro', () => {
    const t = terminosDeTemplate('{param4:F1P} ATK+{param5:F1P} Elemental Mastery');
    expect(t).toEqual([
      { param: 'param4', stat: 'atk' },
      { param: 'param5', stat: 'em' },
    ]);
  });

  it('lee ATK + Max HP', () => {
    const t = terminosDeTemplate('{param3:F1P} ATK+{param4:F2P} Max HP');
    expect(t).toEqual([
      { param: 'param3', stat: 'atk' },
      { param: 'param4', stat: 'hp' },
    ]);
  });

  it('con un solo stat devuelve un solo termino', () => {
    const t = terminosDeTemplate('{param1:F1P} Elemental Mastery');
    expect(t).toEqual([{ param: 'param1', stat: 'em' }]);
  });

  it('sin stat en el texto devuelve vacio, no "atk" por defecto', () => {
    /** Un enfriamiento o un intervalo no declara con que escala. */
    expect(terminosDeTemplate('{param3:F1}s')).toEqual([]);
    expect(terminosDeTemplate('CD: {param11:F1}s')).toEqual([]);
  });

  it('ignora el multiplicador de instancias que sigue al parentesis', () => {
    const t = terminosDeTemplate('({param8:F1P} ATK+{param9:F1P} Elemental Mastery)×3');
    expect(t).toEqual([
      { param: 'param8', stat: 'atk' },
      { param: 'param9', stat: 'em' },
    ]);
  });

  it('el stat es el que sigue a SU parametro, no el de la frase', () => {
    /**
     * Es la distincion que rompia el clasificador: buscaba "Elemental Mastery" en toda la
     * frase y decidia `em` para el golpe entero, perdiendo el ATK.
     */
    const t = terminosDeTemplate('{param1:F1P} ATK+{param2:F1P} Elemental Mastery');
    const porParam = Object.fromEntries(t.map((x) => [x.param, x.stat]));
    expect(porParam.param1, 'param1 es el ATK').toBe('atk');
    expect(porParam.param2, 'param2 es el EM').toBe('em');
  });

  it('no confunde "Max HP" con "HP" suelto ni con "Healing"', () => {
    expect(terminosDeTemplate('{param1:F2P} Max HP+{param2:I}')).toEqual([{ param: 'param1', stat: 'hp' }]);
  });

  it('sin template no revienta', () => {
    expect(terminosDeTemplate(undefined)).toEqual([]);
    expect(terminosDeTemplate('')).toEqual([]);
  });
});
