/**
 * EL TOPE DEL BONO TIENE QUE RECORTAR DE VERDAD.
 *
 * La A2 de Alhaitham da 0,1 % por punto de EM con un máximo de 100 %. Eso significa:
 *
 *   EM  400  ->  40 %   (por debajo del tope)
 *   EM  999  ->  99,9 % (justo debajo)
 *   EM 1000  -> 100 %   (toca el tope)
 *   EM 2000  -> 100 %   (SE QUEDA, no sube a 200 %)
 *
 * Sin el `min(...)` la formula daria 200 % y el error seria enorme justo en las builds de
 * EM alto, que son las que llevan a Alhaitham.
 *
 * Se mide por `evaluar` con la plantilla real: no se recalcula la formula a mano.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { bonosDeDanoDe, hidratarPerfiles } from '@zenith/datasets';
import type { BaseProfile } from '@zenith/shared-types';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const cruda = leer(rutaPlantillaDeReferencia()).template;
const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);

/**
 * EL TOPE SE PRUEBA CON EL BONO SOLO, NO CON EL GOLPE ENTERO.
 *
 * POR QUE NO SE MIDE EL DAÑO DEL GOLPE
 * ------------------------------------
 * Los golpes de `skill` y `burst` de Alhaitham escalan con `ATK + EM` SUMADOS, y el dataset lo
 * declara en el texto (`"{param1:F1P} ATK+{param2:F1P} Elemental Mastery"`). El clasificador
 * elige uno de los dos y tira el otro, asi que el daño del golpe sube con el EM por una razon
 * que NO es el bono. Medir el tope a traves del golpe confunde las dos cosas: es lo que me
 * paso al escribir esta prueba, y daba "el doble" con el tope funcionando.
 *
 * Ver `docs/escalado-doble-bloqueo.md`.
 *
 * Asi que aqui se comprueba el BONO en si: `min(0.1 * emTotal, 100)`. Que es exactamente lo
 * que produce `bonosDeDanoDe` y lo que el motor evalua.
 */
describe('el tope de 100 % del bono de EM', () => {
  /** El bono que emite `bonosDeDanoDe` para la A2 declarada, evaluado con un EM dado. */
  const bonoConEm = (em: number): number => {
    const { template } = hidratarPerfiles(cruda, personajes);
    const declarada = template.declaradas?.Alhaitham?.[0];
    expect(declarada, 'Alhaitham sin declaradas').toBeDefined();

    const bonos = bonosDeDanoDe(declarada);
    expect(bonos.length, 'la A2 no emitio ningun bono').toBe(1);
    expect(bonos[0].formula, 'el bono no lleva tope').toContain('min(');

    /**
     * La formula del bono se evalua CON EL MOTOR, envolviendola en un objetivo minimo: es
     * el mismo compilador que la usara dentro del golpe. `emTotal` se fija por el perfil.
     */
    const perfil = template.baseProfiles.find((p: { id: string }) => p.id === 'Alhaitham');
    if (!perfil) throw new Error('sin perfil de Alhaitham');

    const conEm = {
      ...template,
      baseProfiles: template.baseProfiles.map((p: BaseProfile) =>
        p.id === perfil.id ? { ...p, base: { ...p.base, eleMas: em } } : p,
      ),
      objectives: [{ id: 'bono', name: 'bono', formula: bonos[0].formula, kind: 'linear' as const }],
    };

    const ev = evaluar(conEm as never, [] as never, {} as never, perfil.id, {}, {
      context: { crit_mode: 1, enemy_level: 100, enemy_res: 10 },
    });
    if (typeof ev === 'string') throw new Error(ev);
    const valor = ev.objetivos.bono;
    if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`el bono no dio numero: ${valor}`);
    return valor;
  };

  it('con EM 400 el bono es 40 %', () => {
    expect(bonoConEm(400)).toBeCloseTo(40, 6);
  });

  it('con EM 1000 el bono es 100 %, el tope', () => {
    expect(bonoConEm(1000)).toBeCloseTo(100, 6);
  });

  it('con EM 2000 el bono SIGUE en 100 %: no sube a 200', () => {
    expect(bonoConEm(2000), 'sin tope daria 200').toBeCloseTo(100, 6);
  });

  it('el bono crece hasta el tope y ahi se para', () => {
    const puntos = [0, 200, 400, 800, 1000, 1500, 3000].map((em) => bonoConEm(em));
    expect(puntos[0], 'EM 0').toBeCloseTo(0, 6);
    /** Sube hasta el tope... */
    expect(puntos[1]).toBeGreaterThan(puntos[0]);
    expect(puntos[2]).toBeGreaterThan(puntos[1]);
    /** ...y a partir de EM 1000 todos valen lo mismo. */
    expect(puntos[4]).toBeCloseTo(100, 6);
    expect(puntos[5]).toBeCloseTo(100, 6);
    expect(puntos[6]).toBeCloseTo(100, 6);
  });
});
