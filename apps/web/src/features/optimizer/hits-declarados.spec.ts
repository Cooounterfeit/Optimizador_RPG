/**
 * La plantilla declara que nombres son golpe, y el motor lo respeta.
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * El clasificador aceptaba un parametro como golpe solo si su nombre llevaba "DMG".
 * En el dataset hay familias enteras de dano que no lo dicen (`Aimed Shot`, `DoT`, y
 * el cargado de un personaje concreto), y quedaban fuera del selector: el jugador no
 * podia optimizar el golpe principal de Neuvillette.
 *
 * El producto de referencia las modela todas como formulas de dano, asi que perderlas
 * era una omision, no una decision. La lista vive en la plantilla porque son nombres
 * de un juego; la libreria solo la aplica.
 *
 * Lo que se fija aqui es el alcance con el dataset REAL: positivo en las tres
 * familias y negativo en el parametro que esta al lado y no es dano.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { talentVarsOf } from '@zenith/datasets';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

describe('golpes que no dicen "DMG"', () => {
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const plantilla = leer(rutaPlantillaDeReferencia()).template;
  const talentos = leer(resolve(rutaDatosDelJuego(), 'talents.json'));

  const vars = (nombre: string) => talentVarsOf(talentos, nombre, plantilla.talentVars);

  it('el cargado de Neuvillette es un golpe', () => {
    const v = vars('Neuvillette').find((x) => /Equitable Judgment/i.test(x.hit));
    expect(v, 'sin variable de Equitable Judgment').toBeDefined();
    expect(v?.isHit).toBe(true);
  });

  it('y el coste de ese mismo cargado NO lo es', () => {
    const v = vars('Neuvillette').find((x) => /Charged Attack Stamina Cost/i.test(x.hit));
    expect(v, 'sin variable del coste de cargado').toBeDefined();
    expect(v?.isHit).toBe(false);
  });

  it('las flechas cargadas son golpe', () => {
    const deGanyu = vars('Ganyu').filter((x) => /Aimed Shot/i.test(x.hit));
    expect(deGanyu.length).toBeGreaterThan(0);
    for (const v of deGanyu) expect(v.isHit, v.hit).toBe(true);
  });

  it('un DoT es golpe', () => {
    const v = vars('Diluc').find((x) => x.hit === 'DoT');
    expect(v, 'sin variable DoT en Diluc').toBeDefined();
    expect(v?.isHit).toBe(true);
  });
});
