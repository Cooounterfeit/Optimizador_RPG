import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve } from './optimizer.js';
import { validateTemplate } from './validate.js';

/**
 * El recorrido completo del Consumidor, sin navegador
 * ===================================================
 * Cierra la Fase 8: el Maestro escribe la plantilla, el Consumidor la abre,
 * carga su inventario y optimiza. Aqui se hace todo con el motor y el contrato,
 * que es donde vive la logica; la UI solo los conecta.
 *
 * Se usa el mismo fixture de plantilla no-gacha que `pilot.spec`, porque el
 * punto es justamente que este flujo no depende del juego.
 */

import { readFileSync } from 'node:fs';

const raw = JSON.parse(
  readFileSync(new URL('../../test-fixtures/pilot-game.json', import.meta.url), 'utf8'),
) as { template: GameTemplate; items: Item[] };

describe('recorrido del consumidor de punta a punta', () => {
  const template = raw.template;
  const inventory = raw.items;

  it('la plantilla llega valida y el motor puede buscar', () => {
    // Paso 1: el Maestro publica. Lo que garantiza que sirve es el validador,
    // no una promesa.
    const report = validateTemplate(template, inventory);
    expect(report.ok).toBe(true);
    expect(report.summary.stats).toBe(template.stats.length);
  });

  it('el consumidor puede restringir una estadistica y obtener el optimo', () => {
    // Paso 2: elige un objetivo y pone un minimo, que es el caso de uso normal.
    const result = solve({
      template,
      items: inventory,
      profileId: template.baseProfiles[0].id,
      objectiveId: template.objectives[0].id,
      constraints: [{ statId: 'defense', min: 30 }],
      topN: 3,
    });

    expect(result.builds.length).toBeGreaterThan(0);
    // El top N viene ordenado y cada build respeta la restriccion.
    result.builds.forEach((build, index) => {
      expect(build.finalStats.defense).toBeGreaterThanOrEqual(30 - 1e-9);
      if (index > 0) {
        expect(build.score).toBeLessThanOrEqual(result.builds[index - 1].score + 1e-9);
      }
    });
  });

  it('el resultado explica por que gano, no solo cual gano', () => {
    // Paso 3: el consumidor quiere entender la recomendacion. `activeSets` y
    // `finalStats` son lo que la UI muestra para justificarla.
    const result = solve({
      template,
      items: inventory,
      profileId: template.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });

    const build = result.builds[0];
    expect(Object.keys(build.finalStats).length).toBe(template.stats.length);
    // Y hay numeros reales, no ceros: el inventario se uso de verdad.
    const nonZero = Object.values(build.finalStats).filter((value) => value !== 0);
    expect(nonZero.length).toBeGreaterThan(0);
  });

  it('dos objetivos distintos dan recomendaciones distintas', () => {
    // Es lo que separa "un optimizador" de "un calculador": la misma persona
    // con el mismo inventario quiere cosas distintas segun la pregunta.
    const dano = solve({
      template,
      items: inventory,
      profileId: template.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    const vida = solve({
      template,
      items: inventory,
      profileId: template.baseProfiles[0].id,
      objectiveId: 'maxLife',
      constraints: [],
      topN: 1,
    });

    expect(dano.builds[0].itemIds).not.toEqual(vida.builds[0].itemIds);
  });

  it('un inventario vacio no rompe: devuelve vacio y lo dice', () => {
    // El caso feo: el consumidor abre el optimizador antes de cargar nada.
    const result = solve({
      template,
      items: [],
      profileId: template.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    expect(result.builds).toHaveLength(0);
    expect(result.stats.feasible).toBe(false);
  });
});
