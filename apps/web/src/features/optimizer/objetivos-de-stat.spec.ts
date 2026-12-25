import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { hidratarPerfiles } from '@zenith/datasets';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

/**
 * OBJETIVOS DE STAT: DEFENSA, VIDA, RECARGA, MAESTRIA
 * ===================================================
 * Un set defensivo o de soporte no es "un set que da 0 de daño": es un set cuyo valor se mide
 * en otra estadistica. Para que el optimizador pueda elegirlo hace falta que esa estadistica
 * sea un objetivo, no solo una variable que usa una formula.
 *
 * QUE FIJA ESTA PRUEBA
 * --------------------
 * 1. Los cinco objetivos estan declarados en la plantilla publicada, con la formula que
 *    consume el derivado correcto. Si alguien los borra o les cambia la formula, salta.
 * 2. Cuando el dataset esta presente, calculan el numero del juego, no uno plausible:
 *    sin equipo, un personaje tiene 5 de CRIT Rate, 50 de CRIT DMG y 100 de recarga.
 *
 * POR QUE EL CALCULO PUEDE SALTARSE
 * ---------------------------------
 * El dataset vive en un repositorio aparte. En CI todavia no esta (lo arregla la sesion de
 * infraestructura). Se salta con un mensaje visible, no en silencio: un skip que no se ve es
 * una prueba que no existe.
 */
describe('objetivos de stat', () => {
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const publicada = (): Record<string, unknown>[] =>
    leer(rutaPlantillaDeReferencia()).template.objectives;
  const buscar = (id: string) => publicada().find((o) => o.id === id);

  it.each([
    ['maxEm', 'emTotal'],
    ['maxEr', 'erEff'],
    ['maxCr', 'critRateTotal'],
    ['maxCd', 'critDmgEff'],
  ])('%s es lineal y lee %s', (id, derivado) => {
    const o = buscar(id) as { kind: string; formula: string; monotonic?: boolean };
    expect(o, `falta el objetivo ${id}`).toBeTruthy();
    expect(o.kind).toBe('linear');
    expect(o.formula).toBe(derivado);
    // Lineal y no decreciente: la cota de la poda sigue siendo valida. `maxCr` lee el
    // CRIT total SIN el tope de 100 —pasarse es decision del jugador—, asi que es una
    // suma lineal de verdad; el daño sigue usando `critRateEff`, que si lleva el tope.
    expect(o.monotonic).toBe(true);
  });

  it('el aporte al equipo es su propio objetivo, no un efecto colateral del daño', () => {
    const o = buscar('grantedAtkPct') as { kind: string; formula: string };
    expect(o, 'falta grantedAtkPct').toBeTruthy();
    expect(o.kind).toBe('linear');
    // Hoy el unico bono de equipo declarado como casilla es el 4pc de Tenacity. Cuando se
    // declare otro, tiene que sumarse aqui en el mismo cambio.
    expect(o.formula).toContain('cond_tenacityBuff');
  });

  const datos = rutaDatosDelJuego();
  const hayDataset = existsSync(resolve(datos, 'characters.json'));

  it.skipIf(!hayDataset)('sin equipo, los numeros son los base del juego', () => {
    const cruda = leer(rutaPlantillaDeReferencia()).template;
    const { template } = hidratarPerfiles(cruda, leer(resolve(datos, 'characters.json')));

    // Un perfil cualquiera: sin equipo, todas las estadisticas son las del catalogo.
    const perfil = template.baseProfiles[0];
    const r = evaluar(template, [], {}, perfil.id, {} as never);
    expect(typeof r).toBe('object');

    const { objetivos, finalStats } = r as { objetivos: Record<string, number>; finalStats: Record<string, number> };
    const base = (perfil.base ?? {}) as Record<string, number>;

    // Los cuatro objetivos devuelven lo mismo que la estadistica que miden, sin equipo.
    expect(objetivos.maxCr).toBeCloseTo(finalStats.critRate_, 6);
    expect(objetivos.maxCd).toBeCloseTo(finalStats.critDMG_, 6);
    expect(objetivos.maxEr).toBeCloseTo(finalStats.enerRech_, 6);
    expect(objetivos.maxEm).toBeCloseTo(finalStats.eleMas, 6);

    // Y esas son las base del juego, no cero: 5 / 50 / 100 / 0.
    expect(base.critRate_).toBeCloseTo(5, 6);
    expect(base.critDMG_).toBeCloseTo(50, 6);
    expect(base.enerRech_).toBeCloseTo(100, 6);
    expect(objetivos.grantedAtkPct).toBe(0);
  });
});
