import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { prepareRequest, solve, validateTemplate } from '@zenith/core-engine';
import { parsePackage } from '@zenith/data-access';
import { hidratarPerfiles } from '@zenith/datasets';
import { InventoryCatalogSchema, exportGood, importGood } from '@zenith/inventory';
import { GameTemplateSchema, ItemSchema } from '@zenith/shared-types';

import { enRepo } from '../../test-rutas';
import { rutaDatosDelJuego } from '../optimizer/referencia';

/**
 * FG10 — aceptación global
 * ========================
 * La matriz de cierre en una sola suite:
 *
 *   1. El juego gacha (el fixture real, con artifacts GOOD) no cambia cuando el
 *      resolvedor de modificadores/efectos es identidad.
 *   2. Un juego no-gacha con inventario (el piloto, 245 piezas) tampoco cambia.
 *   3. GOOD importa y exporta sin perder las piezas reales.
 *   4. Los fixtures existentes siguen en `schemaVersion '0.1'` y validan.
 *   5. Minecraft SI pasa por el camino nuevo: declara modificadores/efectos,
 *      `prepareRequest` deja de ser identidad y el solver devuelve builds.
 *
 * El "antes" es `solve(req)` y el "después" es `solve(prepareRequest(req))`,
 * que es el mismo patrón que usa `resolve-differential.spec.ts` en el motor:
 * si el resolvedor es identidad, la petición no cambia y el resultado tampoco.
 */

const workspaceRoot = enRepo();

const readJson = (relative: string): unknown => {
  const path = resolve(workspaceRoot, relative);
  const text = readFileSync(path, 'utf8').trim();
  /** En checkouts Windows sin modo desarrollador un symlink queda como texto con la ruta destino. */
  if (!text.startsWith('{') && !text.startsWith('[')) {
    return JSON.parse(readFileSync(resolve(dirname(path), text), 'utf8'));
  }
  return JSON.parse(text);
};

/**
 * La copia autocontenida que mantiene el motor como referencia: la publicada
 * cambia con el dataset y no cumple su propia autoprueba de sets. Ninguna de
 * las dos trae `base`, asi que se hidrata con el dataset igual.
 */
const personajes = JSON.parse(
  readFileSync(resolve(rutaDatosDelJuego(), 'characters.json'), 'utf8'),
);
const hidratada = hidratarPerfiles(
  GameTemplateSchema.parse(
    (
      readJson('libs/core-engine/test-fixtures/gacha.zenith.json') as {
        template: unknown;
      }
    ).template,
  ),
  personajes,
).template;
/**
 * El fixture del motor no declara `catalogUrl` porque no descarga nada: aca el
 * catalogo se pasa explicito. El puntero igual tiene que ser valido para que
 * `importGood` acepte la plantilla.
 */
const extensions: Record<string, unknown> = {
  ...hidratada.extensions,
  inventory: {
    ...(hidratada.extensions?.['inventory'] as Record<string, unknown>),
    catalogUrl: 'test://catalog.json',
  },
};
const gacha = { ...hidratada, extensions };
const catalog = InventoryCatalogSchema.parse(
  JSON.parse(readFileSync(resolve(rutaDatosDelJuego(), 'catalog.json'), 'utf8')),
);

/**
 * Subconjunto de un GOOD real: 8 artefactos por ranura y 8 armas del catalogo.
 * Con 2 285 artefactos el solver seguiría siendo exacto, pero la prueba se
 * vuelve lenta sin agregar cobertura: lo que se mide es que el camino sea el
 * mismo, no el tamaño del inventario.
 */
const good = readJson('demo/public/sample-good.json') as {
  artifacts?: Array<{ slotKey?: string; rarity?: number; level?: number }>;
  weapons?: Array<{ key?: string }>;
  characters?: unknown[];
  [key: string]: unknown;
};

const perSlot: Record<string, number> = {};
const artifactSubset = (good.artifacts ?? []).filter((artifact) => {
  if ((artifact.rarity ?? 0) !== 5 || (artifact.level ?? 0) < 20 || !artifact.slotKey) return false;
  const count = (perSlot[artifact.slotKey] ?? 0) + 1;
  perSlot[artifact.slotKey] = count;
  return count <= 8;
});

const weaponKeys = new Set(catalog.entries.map((entry) => entry.key));
const weaponSubset = (good.weapons ?? [])
  .filter((weapon) => weapon.key && weaponKeys.has(weapon.key))
  .slice(0, 8);

const goodSubset = {
  ...good,
  artifacts: artifactSubset,
  weapons: weaponSubset,
  characters: (good.characters ?? []).slice(0, 1),
};

/**
 * Los artefactos ya vienen filtrados (5 estrellas, nivel 20+). `minRarity` no
 * puede quedarse en 5: desde que tambien filtra armas, descartaria las 4
 * estrellas del GOOD y la ranura de arma quedaria vacia.
 */
const imported = importGood(goodSubset, gacha, catalog, { minLevel: 20, minRarity: 0 });

const solveOnce = (template: typeof gacha, items: typeof imported.items, objectiveId: string) => {
  const req = {
    template,
    items,
    profileId: template.baseProfiles[0].id,
    objectiveId,
    constraints: [],
    topN: 3,
  };

  expect(prepareRequest(req)).toBe(req);
  const before = solve(req, { deadlineMs: 30_000 });
  const after = solve(prepareRequest(req), { deadlineMs: 30_000 });

  return { before, after };
};

describe('FG10 · Gacha no cambia sin modificadores/efectos', () => {
  it('importa artifacts GOOD reales y resuelve', () => {
    expect(gacha.extensions?.['modifiers']).toBeUndefined();
    expect(gacha.extensions?.['effects']).toBeUndefined();
    expect(imported.items.length).toBeGreaterThan(20);
    expect(imported.items.filter((item) => item.slot === 'weapon').length).toBeLessThanOrEqual(8);

    const report = validateTemplate(gacha, imported.items);
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    expect(errors).toEqual([]);

    const { before, after } = solveOnce(gacha, imported.items, 'maxAtk');
    expect(before.builds.length).toBeGreaterThan(0);
    expect(after.builds.map((build) => build.itemIds)).toEqual(
      before.builds.map((build) => build.itemIds),
    );
    expect(after.builds.map((build) => build.score)).toEqual(before.builds.map((build) => build.score));
  }, 120_000);
});

describe('FG10 · GOOD import/export con datos reales', () => {
  it('conserva las piezas de Gacha en el ida y vuelta', () => {
    const artifacts = imported.items.filter((item) => item.slot !== 'weapon');

    // Exportar solo artefactos evita mezclar la reconstruccion de armas, que el
    // contrato ya prueba por separado en `good-roundtrip.spec.ts`.
    const exported = exportGood(artifacts, gacha, imported.characters);
    const reimported = importGood(exported.file, gacha, catalog);

    expect(reimported.items.map((item) => item.id).sort()).toEqual(
      artifacts.map((item) => item.id).sort(),
    );
    expect(reimported.items.map((item) => item.slot).sort()).toEqual(
      artifacts.map((item) => item.slot).sort(),
    );
  }, 120_000);
});

describe('FG10 · juego no-gacha (piloto) no cambia', () => {
  const pilotRaw = readJson('libs/core-engine/test-fixtures/pilot-game.json') as {
    template: unknown;
    items?: unknown[];
  };
  const pilot = GameTemplateSchema.parse(pilotRaw.template);
  const pilotItems = (pilotRaw.items ?? []).map((item) => ItemSchema.parse(item));

  it('resuelve igual antes y despues del resolvedor', () => {
    expect(pilot.extensions?.['modifiers']).toBeUndefined();
    expect(pilot.extensions?.['effects']).toBeUndefined();

    const req = {
      template: pilot,
      items: pilotItems,
      profileId: pilot.baseProfiles[0].id,
      objectiveId: 'dps',
      constraints: [],
      topN: 3,
    };
    expect(prepareRequest(req)).toBe(req);

    const before = solve(req, { deadlineMs: 30_000 });
    const after = solve(prepareRequest(req), { deadlineMs: 30_000 });

    expect(before.stats.provenOptimal).toBe(true);
    expect(after.builds.map((build) => build.itemIds)).toEqual(
      before.builds.map((build) => build.itemIds),
    );
    expect(after.builds.map((build) => build.score)).toEqual(before.builds.map((build) => build.score));
  }, 120_000);
});

describe('FG10 · fixtures existentes', () => {
  for (const file of [
    'libs/core-engine/test-fixtures/gacha.zenith.json',
    'demo/public/examples/arpg.zenith.json',
    'demo/public/examples/sandbox.zenith.json',
  ]) {
    it(`${file} sigue en schemaVersion 0.1 y valida`, () => {
      const raw = readJson(file) as { template: unknown; items?: unknown[] };
      const template = GameTemplateSchema.parse(raw.template);
      const items = (raw.items ?? []).map((item) => ItemSchema.parse(item));

      expect(template.schemaVersion).toBe('0.1');

      // Gacha no trae items en el paquete: su validacion con inventario real
      // es el primer caso de esta suite. Los otros dos si traen su inventario.
      if (items.length > 0) {
        const report = validateTemplate(template, items);
        const errors = report.issues.filter((issue) => issue.severity === 'error');
        expect(errors).toEqual([]);
      }
    });
  }
});

describe('FG10 · Minecraft usa el camino nuevo', () => {
  const minecraft = parsePackage(
    readJson('apps/web/public/seeds/minecraft.zenith.json'),
  );

  it('declara modificadores y efectos, y el resolvedor deja de ser identidad', () => {
    const extensions = minecraft.template.extensions ?? {};
    expect(extensions['modifiers']).toBeTruthy();
    expect(extensions['effects']).toBeTruthy();

    const req = {
      template: minecraft.template,
      items: minecraft.items,
      profileId: minecraft.template.baseProfiles[0].id,
      objectiveId: 'general',
      constraints: [],
      topN: 1,
    };

    expect(prepareRequest(req)).not.toBe(req);
  });

  it('valida y resuelve con el mismo motor', () => {
    const report = validateTemplate(minecraft.template, minecraft.items);
    const errors = report.issues.filter((issue) => issue.severity === 'error');
    expect(errors).toEqual([]);
    expect(report.selfTests.every((test) => test.passed)).toBe(true);

    const result = solve(
      {
        template: minecraft.template,
        items: minecraft.items,
        profileId: minecraft.template.baseProfiles[0].id,
        objectiveId: 'general',
        constraints: [],
        topN: 1,
      },
      { deadlineMs: 30_000 },
    );

    expect(result.builds).toHaveLength(1);
    expect(result.stats.provenOptimal).toBe(true);
  }, 120_000);
});
