import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ItemSchema, type GameTemplate, type Item } from '@zenith/shared-types';

import { solve } from './optimizer.js';
import { validateTemplate } from './validate.js';

/**
 * Caso piloto: un juego que NO es de gacha, de punta a punta
 * ==========================================================
 * Lo que esta prueba demuestra es la tesis del producto: una plantilla de un
 * juego que el motor no conoce —escrita como dato, sin una linea de codigo por
 * juego— se valida y se optimiza con el mismo motor que cualquier otro.
 *
 * El fixture vive en `test-fixtures/` y no en `public/seeds/` a proposito: un
 * juego real con nombre es CONTENIDO de prueba, no parte del producto. El
 * principio que sostiene el diseno es que la app conoce generos, no juegos, y
 * `tools/check-genres.mjs` lo hace cumplir tambien sobre los datos publicados.
 *
 * El archivo tiene siete ranuras, once conjuntos, tres clases y 245 piezas.
 * Si esto funciona, el camino del Usuario Maestro esta abierto para un juego
 * real.
 */

const raw = JSON.parse(
  readFileSync(new URL('../../test-fixtures/pilot-game.json', import.meta.url), 'utf8'),
) as { template: GameTemplate; items: Item[] };

const template = raw.template;
const items = raw.items;

describe('caso piloto: plantilla de un juego no-gacha', () => {
  it('la plantilla valida sin errores', () => {
    const report = validateTemplate(template, items);
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    expect(errors.map((issue) => `${issue.code}: ${issue.message}`)).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('no necesita ningun codigo por juego: solo datos', () => {
    // Las clases se modelan como marcas del perfil base, no como ramas del
    // motor: es el patron que hace generica la plantilla.
    expect(template.baseProfiles).toHaveLength(3);
    expect(Object.keys(template.baseProfiles[0].base!)).toContain('sel_melee');
    // Y el juego tiene siete ranuras, que es mas que cualquier gacha de ejemplo.
    expect(template.slots).toHaveLength(7);
    expect(template.sets.length).toBeGreaterThanOrEqual(10);
  });

  it('las piezas del ejemplo cumplen el contrato del inventario', () => {
    expect(items.length).toBeGreaterThan(200);
    for (const item of items) {
      expect(ItemSchema.safeParse(item).success, `pieza invalida: ${item.id}`).toBe(true);
    }
  });

  it('optimiza el dano de la clase y devuelve una build completa', () => {
    const result = solve({
      template,
      items,
      profileId: template.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });

    expect(result.builds).toHaveLength(1);
    const build = result.builds[0];

    // Una pieza por ranura, sin huecos: el ejemplo declara siete.
    expect(build.itemIds).toHaveLength(template.slots.length);
    expect(build.itemIds.every((id) => id !== '')).toBe(true);
    expect(build.score).toBeGreaterThan(0);

    // Y el optimo esta demostrado, no aproximado.
    expect(result.stats.provenOptimal).toBe(true);
    expect(result.stats.feasible).toBe(true);
  });

  it('el optimo cambia con la clase, que es como debe funcionar un juego con clases', () => {
    const [first, second] = template.baseProfiles;
    const a = solve({
      template,
      items,
      profileId: first.id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    const b = solve({
      template,
      items,
      profileId: second.id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });

    // El bonus de clase entra por `base_sel_<clase>`, asi que el mismo objetivo
    // da builds distintas segun el perfil. Si salieran iguales, la clase no
    // estaria modelada.
    expect(a.builds[0].itemIds).not.toEqual(b.builds[0].itemIds);
  });

  it('respeta una restriccion del jugador sin dejar de ser exacto', () => {
    const result = solve({
      template,
      items,
      profileId: template.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [{ statId: 'critChance_', min: 20 }],
      topN: 1,
    });

    const build = result.builds[0];
    expect(build.finalStats.critChance_).toBeGreaterThanOrEqual(20 - 1e-9);
    expect(result.stats.provenOptimal).toBe(true);
  });

  it('todos los objetivos de la plantilla resuelven', () => {
    for (const objective of template.objectives) {
      const result = solve({
        template,
        items,
        profileId: template.baseProfiles[0].id,
        objectiveId: objective.id,
        constraints: [],
        topN: 1,
      });
      expect(result.builds, `objetivo ${objective.id}`).toHaveLength(1);
      expect(Number.isFinite(result.builds[0].score), objective.id).toBe(true);
    }
  });

  it('el mismo motor resuelve este juego y uno sintetico sin cambiar nada', () => {
    // No hay rama por juego: `solve` recibe la plantilla y ya. Lo unico que
    // cambia entre dos juegos es el JSON.
    const synthetic = {
      ...template,
      name: 'Synthetic twin',
      gameId: 'synthetic',
    };
    const a = solve({
      template,
      items,
      profileId: template.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    const b = solve({
      template: synthetic,
      items,
      profileId: synthetic.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });
    expect(b.builds[0].score).toBeCloseTo(a.builds[0].score, 9);
  });
});
