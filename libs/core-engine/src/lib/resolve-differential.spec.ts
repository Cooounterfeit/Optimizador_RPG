/**
 * Diferencial de FG2
 * ==================
 * El resolvedor solo puede ser seguro si una plantilla SIN modificadores
 * devuelve exactamente lo mismo que antes. No basta comparar contra una copia de
 * la logica: aqui se comparan los fixtures reales, que es el contenido que ya
 * existe en produccion (gacha, arpg, sandbox), contra la peticion preparada.
 *
 * Si algun dia el paso deja de ser identidad, esta prueba cae primero y dice
 * cual de los tres juegos cambio.
 */

import { describe, expect, it } from 'vitest';

import { loadExample } from './example-fixture.js';
import { solve } from './optimizer.js';
import { prepareRequest } from './resolve.js';

const TIMEOUT = 120_000;

describe('FG2 · identidad sin modificadores', () => {
  for (const file of ['gacha.zenith.json', 'arpg.zenith.json', 'sandbox.zenith.json']) {
    it(`${file}: prepareRequest devuelve la MISMA peticion`, () => {
      const pkg = loadExample(file);
      const template = pkg.template;
      const objective = template.objectives[0]?.id;
      if (!objective) return;

      const req = {
        template,
        items: pkg.items ?? [],
        profileId: template.baseProfiles[0].id,
        objectiveId: objective,
        constraints: [],
        topN: 1,
      };

      expect(prepareRequest(req)).toBe(req);
    });
  }
});

describe('FG2 · resultados identicos en fixtures reales', () => {
  it(
    'arpg: resolver no cambia score ni itemIds',
    () => {
      const pkg = loadExample('arpg.zenith.json');
      const template = pkg.template;
      const req = {
        template,
        items: pkg.items ?? [],
        profileId: template.baseProfiles[0].id,
        objectiveId: template.objectives[0].id,
        constraints: [],
        topN: 3,
      };

      const antes = solve(req, { deadlineMs: 20_000 });
      const despues = solve(prepareRequest(req), { deadlineMs: 20_000 });

      expect(despues.builds.map((b) => b.score)).toEqual(antes.builds.map((b) => b.score));
      expect(despues.builds.map((b) => b.itemIds)).toEqual(antes.builds.map((b) => b.itemIds));
      expect(despues.builds.map((b) => b.finalStats)).toEqual(antes.builds.map((b) => b.finalStats));
    },
    TIMEOUT,
  );

  it(
    'sandbox: resolver no cambia score ni itemIds',
    () => {
      const pkg = loadExample('sandbox.zenith.json');
      const template = pkg.template;
      const req = {
        template,
        items: pkg.items ?? [],
        profileId: template.baseProfiles[0].id,
        objectiveId: template.objectives[0].id,
        constraints: [],
        topN: 2,
      };

      const antes = solve(req, { deadlineMs: 20_000 });
      const despues = solve(prepareRequest(req), { deadlineMs: 20_000 });
      expect(despues.builds.map((b) => b.score)).toEqual(antes.builds.map((b) => b.score));
      expect(despues.builds.map((b) => b.itemIds)).toEqual(antes.builds.map((b) => b.itemIds));
    },
    TIMEOUT,
  );
});
