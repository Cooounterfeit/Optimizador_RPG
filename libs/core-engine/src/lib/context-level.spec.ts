import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * EL NIVEL DEL PERSONAJE LLEGA A LA FORMULA DE DEFENSA.
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * `char_level` se declaraba en la plantilla con `default: 90` y NADA lo rellenaba.
 * El motor no tiene un dato llamado asi: el nivel vive en `profile.base[levelKey]`.
 * Resultado: **todo se calculaba como si el personaje fuera nivel 90**. Eula a
 * nivel 80 usaba 90, y un personaje a nivel 1 tambien.
 *
 * No daba ningun error: el factor seguia siendo un numero plausible, un 2,7 % alto.
 * Se detecto midiendo el panel de GO, no leyendo el codigo.
 *
 * La formula de defensa del juego es:
 *   (nivelPersonaje + 100) / (nivelPersonaje + 100 + nivelEnemigo + 100)
 * A nivel 80 contra enemigo 100: 180/380 = 0,4737
 * A nivel 90 contra enemigo 100: 190/390 = 0,4872
 */
describe('el nivel del personaje entra en el contexto', () => {
  /**
   * Plantilla minima con el mismo `char_level` que la de referencia y un objetivo
   * que lo expone directamente: asi se mide el valor que recibe la formula.
   */
  const plantilla = (defaultNivel: number): GameTemplate =>
    ({
      schemaVersion: '0.1',
      gameId: 'g',
      name: 'G',
      description: '',
      stats: [{ id: 'atk', name: 'ATK', unit: 'flat', aggregate: 'sum', group: 'offense' }],
      slots: [],
      sets: [],
      derived: [],
      objectives: [
        {
          id: 'nivel',
          name: 'Nivel usado',
          kind: 'linear',
          monotonic: true,
          decimals: 0,
          formula: 'ctx_char_level',
        },
      ],
      baseProfiles: [{ id: 'p', name: 'P', base: { level: 80, atk: 100 } }],
      constrainableStats: [],
      leveling: { levelKey: 'level', min: 1, max: 90, growth: {} },
      context: {
        values: { char_level: { label: 'Nivel', default: defaultNivel, min: 1, max: 100 } },
        conditionals: {},
      },
      items: [],
    }) as unknown as GameTemplate;

  /** `solve` devuelve la mejor build con el `score` de su objetivo. */
  const valor = (t: GameTemplate, context?: Record<string, number>): number => {
    const r = solve({
      template: t,
      items: [],
      profileId: 'p',
      objectiveId: 'nivel',
      constraints: [],
      topN: 1,
      skills: {},
      ...(context ? { context } : {}),
    });
    return r.builds?.[0]?.score ?? NaN;
  };

  it('usa el nivel del perfil, no el default de la plantilla', () => {
    /**
     * El `default` se cambia a proposito: si el motor lo usara, el resultado
     * cambiaria con el. Que no cambie es la prueba de que manda el perfil.
     */
    expect(valor(plantilla(90)), 'con default 90').toBe(80);
    expect(valor(plantilla(1)), 'con default 1').toBe(80);
  });

  it('un perfil de nivel 1 usa 1, no 90', () => {
    const t = plantilla(90);
    (t.baseProfiles[0].base as Record<string, number>).level = 1;
    expect(valor(t)).toBe(1);
  });

  it('el valor elegido por el usuario sigue teniendo prioridad', () => {
    /** La regla de siempre: lo que pide el jugador manda sobre el perfil. */
    expect(valor(plantilla(90), { char_level: 42 })).toBe(42);
  });
});
