import { describe, expect, it } from 'vitest';

import { GameTemplateSchema } from './game-template.js';
import {
  constellationKeyOf,
  phaseFactorsOf,
  phaseKeyOf,
  phaseLevelsOf,
  type LevelingDef,
} from './leveling.js';

/**
 * DOBLE LECTURA DE `leveling`.
 *
 * POR QUE
 * -------
 * Los nombres `ascensionLevels` / `ascension` / `ascensionKey` son de un juego
 * concreto dentro del contrato generico. Los nuevos son `phaseLevels` /
 * `phaseFactors` / `phaseKey`, y las plantillas ya guardadas siguen con los
 * viejos: se LEEN los dos y se ESCRIBE solo el nuevo.
 *
 * Dos piezas:
 *   1. El esquema normaliza al cargar (`GameTemplateSchema.parse`), asi que lo
 *      que se vuelve a guardar sale con los nombres nuevos.
 *   2. Los accesores (`phaseLevelsOf`, `phaseFactorsOf`, `phaseKeyOf`) leen la
 *      forma vieja de un objeto CRUDO, que es lo que reciben el motor y la app
 *      cuando la plantilla no ha pasado por el esquema (fixtures, paridad).
 */

/** Plantilla minima valida, para no repetir la cabecera en cada caso. */
const MINIMA = {
  schemaVersion: '0.1' as const,
  gameId: 'g',
  name: 'G',
  description: '',
  stats: [],
  slots: [],
  sets: [],
  derived: [],
  objectives: [],
  baseProfiles: [],
  constrainableStats: [],
};

const CORTES = [20, 40, 50, 60, 70, 80, 90];
const FACTORES = { CURVA_A: [0, 0.747, 1.278, 1.986, 2.516, 3.497, 4.107] };

/** La misma tabla, escrita como la guardaria una plantilla de antes. */
const CON_NOMBRES_VIEJOS = {
  ...MINIMA,
  leveling: {
    levelKey: 'level',
    min: 1,
    max: 90,
    growth: {},
    ascensionLevels: CORTES,
    ascension: FACTORES,
    ascensionKey: 'fase',
    constellationKey: 'rango',
  },
};

/** La misma tabla, escrita con los nombres nuevos. */
const CON_NOMBRES_NUEVOS = {
  ...MINIMA,
  leveling: {
    levelKey: 'level',
    min: 1,
    max: 90,
    growth: {},
    phaseLevels: CORTES,
    phaseFactors: FACTORES,
    phaseKey: 'fase',
    constellationKey: 'rango',
  },
};

describe('doble lectura de `leveling`', () => {
  it('una plantilla guardada con los nombres viejos se carga igual que con los nuevos', () => {
    const vieja = GameTemplateSchema.parse(CON_NOMBRES_VIEJOS).leveling as LevelingDef;
    const nueva = GameTemplateSchema.parse(CON_NOMBRES_NUEVOS).leveling as LevelingDef;

    expect(vieja.phaseLevels, 'cortes').toEqual(CORTES);
    expect(vieja.phaseFactors, 'factores').toEqual(FACTORES);
    expect(vieja.phaseKey, 'clave de la fase').toBe('fase');

    expect(vieja.phaseLevels).toEqual(nueva.phaseLevels);
    expect(vieja.phaseFactors).toEqual(nueva.phaseFactors);
    expect(vieja.phaseKey).toEqual(nueva.phaseKey);
  });

  it('al re-guardar sale con los nombres nuevos', () => {
    const json = JSON.stringify(GameTemplateSchema.parse(CON_NOMBRES_VIEJOS));
    expect(json, 'phaseLevels').toContain('"phaseLevels"');
    expect(json, 'phaseFactors').toContain('"phaseFactors"');
    expect(json, 'phaseKey').toContain('"phaseKey"');
    expect(json, 'sin ascensionLevels').not.toContain('"ascensionLevels"');
    expect(json, 'sin ascension').not.toContain('"ascension"');
    expect(json, 'sin ascensionKey').not.toContain('"ascensionKey"');
  });

  /**
   * `constellationKey` se sigue leyendo porque el filtro de requisitos todavia
   * puede nombrar la clave del perfil que guarda el rango. Se conserva para no
   * perder el dato de una plantilla guardada; no se genera en las nuevas.
   */
  it('`constellationKey` se conserva al cargar para no perder el dato', () => {
    const lv = GameTemplateSchema.parse(CON_NOMBRES_VIEJOS).leveling as LevelingDef;
    expect(constellationKeyOf(lv)).toBe('rango');
    expect(constellationKeyOf(GameTemplateSchema.parse(MINIMA).leveling)).toBe('constellation');
  });

  /**
   * Los accesores existen porque el motor recibe plantillas CRUDAS: las pruebas
   * de paridad y los fixtures se leen con `JSON.parse` y nunca pasan por zod.
   */
  describe('los accesores leen las dos formas de un objeto crudo', () => {
    it('cortes de fase', () => {
      expect(phaseLevelsOf({ ascensionLevels: CORTES })).toEqual(CORTES);
      expect(phaseLevelsOf({ phaseLevels: CORTES })).toEqual(CORTES);
      expect(phaseLevelsOf({ phaseLevels: CORTES, ascensionLevels: [1] })).toEqual(CORTES);
      expect(phaseLevelsOf(undefined)).toBeUndefined();
    });

    it('factores por fase', () => {
      expect(phaseFactorsOf({ ascension: FACTORES })).toEqual(FACTORES);
      expect(phaseFactorsOf({ phaseFactors: FACTORES })).toEqual(FACTORES);
      expect(phaseFactorsOf({ phaseFactors: FACTORES, ascension: { OTRA: [1] } })).toEqual(FACTORES);
    });

    it('clave de la fase', () => {
      expect(phaseKeyOf({ ascensionKey: 'fase' })).toBe('fase');
      expect(phaseKeyOf({ phaseKey: 'etapa' })).toBe('etapa');
      expect(phaseKeyOf({})).toBe('ascension');
      expect(phaseKeyOf(undefined)).toBe('ascension');
    });
  });
});
