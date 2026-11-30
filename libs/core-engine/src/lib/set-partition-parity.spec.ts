import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve, solveBruteForceTop } from './optimizer.js';

/**
 * Paridad: la particion por conjuntos contra la fuerza bruta
 * =========================================================
 * La prueba mas importante de la fase 12, y la que el plan pedia por su nombre.
 *
 * La particion divide el problema en varias busquedas y une los podios. Si la
 * enumeracion de estados se deja alguno fuera, o se equivoca de rango de
 * piezas, el resultado NO seria el optimo y nada lo diria. La fuerza bruta
 * recorre todas las builds posibles y evalua cada una con la formula que sus
 * propios conjuntos imponen, asi que es un juez independiente del
 * particionador.
 *
 * La fuerza bruta se amplio para esto: antes evaluaba todas las hojas con la
 * formula del request, con lo que no podia ver el efecto de un conjunto que
 * cambia la formula. Ahora cada hoja trae la suya, calculada desde los escalones
 * y sin pasar por la enumeracion de particiones.
 */

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Plantilla con una sola ranura por pieza y hasta dos conjuntos condicionantes.
 *
 * Se generan 1 o 2 escalones con contexto por conjunto, en piezas 1..3, para
 * que haya estados inalcanzables (mas piezas que ranuras) y rangos que se
 * solapen entre conjuntos.
 */
const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'parity',
  name: 'Parity',
  description: '',
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'flat' },
  ],
  slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
  sets: [],
  derived: [],
  objectives: [],
  baseProfiles: [{ id: 'p', name: 'P', base: { atk: 100, crit: 0 } }],
  constrainableStats: [],
  context: { values: {}, conditionals: {} },
});

const N = 60;

describe('particion contra fuerza bruta', () => {
  it(`${N} instancias con conjuntos condicionantes coinciden (top 3)`, () => {
    let seed = 246810;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
    let conSets = 0;
    let coinciden = 0;

    for (let k = 0; k < N; k++) {
      const nSets = ri(1, 2);
      const conds: Record<string, { label: string; default: number }> = {};
      const sets: GameTemplate['sets'] = [];
      for (let s = 0; s < nSets; s++) {
        const nTiers = ri(1, 2);
        const tiers: GameTemplate['sets'][number]['tiers'] = [];
        for (let q = 0; q < nTiers; q++) {
          const key = `s${s}t${q}`;
          if (rnd() < 0.85) conds[key] = { label: key, default: 0 };
          const ctx: Record<string, number> = rnd() < 0.85 ? { [key]: 1 } : {};
          tiers.push({
            pieces: q + 1,
            label: key,
            effects: rnd() < 0.5 ? { atk: ri(-5, 25) } : {},
            ...(Object.keys(ctx).length ? { context: ctx } : {}),
          });
        }
        sets.push({ id: `set${s}`, name: `Set ${s}`, tiers });
      }

      /**
       * La formula suma un termino por cada interruptor declarado, con peso
       * distinto, para que encender uno u otro cambie el optimo y no solo el
       * valor. Si todos los pesos fueran iguales, una particion que se dejara un
       * estado fuera podria dar el mismo numero por casualidad.
       */
      const claves = Object.keys(conds);
      const terminos = claves.map((c, i) => `if(cond_${c}, ${(i + 2) * 7}, 0)`);
      const formula = `(base_atk + atk) * (1 + crit / 100) + ${terminos.length ? terminos.join(' + ') : '0'}`;

      const template: GameTemplate = {
        ...plantilla(),
        sets,
        objectives: [
          { id: 'o', name: 'O', description: '', kind: 'nonlinear', formula },
          { id: 'o2', name: 'O2', description: '', kind: 'nonlinear', formula: `(base_atk + atk) * crit` },
        ],
        context: { values: {}, conditionals: conds },
      };

      const items: Item[] = [];
      for (let i = 0; i < ri(3, 7); i++) {
        const setI = rnd() < 0.65 ? ri(0, nSets - 1) : -1;
        items.push({
          id: `i${i}`,
          slot: ['a', 'b', 'c'][ri(0, 2)],
          setId: setI >= 0 ? `set${setI}` : null,
          name: `i${i}`,
          level: 1,
          stats: { atk: ri(0, 40), crit: ri(0, 15) },
        });
      }
      // Una pieza por ranura como minimo, sin la cual la fuerza bruta no busca.
      for (const slot of ['a', 'b', 'c']) {
        if (!items.some((i) => i.slot === slot && i.setId === null)) {
          items.push({ id: `fill${slot}`, slot, setId: null, name: `fill${slot}`, level: 1, stats: { atk: 1 } });
        }
      }

      const rq = {
        template,
        items,
        profileId: 'p',
        objectiveId: rnd() < 0.8 ? 'o' : 'o2',
        constraints: [],
        topN: 3,
      };
      const res = solve(rq)
      const a = res.builds.map((b) => b.score)
      const b = solveBruteForceTop(rq).map((x) => x.score)
      if (a.length === b.length && a.every((x, i) => close(x, b[i]))) coinciden++
      if ((res.stats.partition ?? 1) > 1) conSets++
    }

    // Que las instancias SI ejerciten la particion: si todas fueran de una sola
    // busqueda, esta prueba no probaria nada.
    expect(conSets).toBeGreaterThan(N / 2);
    expect(coinciden, `${coinciden} de ${N} coinciden con la fuerza bruta`).toBe(N);
  });

  it('con dos conjuntos de dos escalones cada uno se descarta el estado imposible', () => {
    /**
     * 3 estados por conjunto, independientes = 9. Pero "los dos llegan a su
     * segundo escalon" pide 2+2 = 4 piezas y solo hay 3 ranuras, asi que esa
     * particion esta vacia y se descarta al enumerar: 8.
     *
     * No es un fallo, es la poda de configuraciones que ninguna build cumple.
     */
    const conds = {
      a1: { label: 'a1', default: 0 },
      a2: { label: 'a2', default: 0 },
      b1: { label: 'b1', default: 0 },
      b2: { label: 'b2', default: 0 },
    };
    const template: GameTemplate = {
      ...plantilla(),
      sets: [
        {
          id: 'sa',
          name: 'SA',
          tiers: [
            { pieces: 1, label: 'a1', effects: {}, context: { a1: 1 } },
            { pieces: 2, label: 'a2', effects: {}, context: { a2: 1 } },
          ],
        },
        {
          id: 'sb',
          name: 'SB',
          tiers: [
            { pieces: 1, label: 'b1', effects: {}, context: { b1: 1 } },
            { pieces: 2, label: 'b2', effects: {}, context: { b2: 1 } },
          ],
        },
      ],
      objectives: [
        { id: 'o', name: 'O', description: '', kind: 'nonlinear',
          formula: '(base_atk + atk) * (1 + if(cond_a1, 1, 0) + if(cond_a2, 2, 0) + if(cond_b1, 4, 0) + if(cond_b2, 8, 0))' },
      ],
      context: { values: {}, conditionals: conds },
    };
    const items: Item[] = [
      { id: 'x0', slot: 'a', setId: 'sa', name: 'X0', level: 1, stats: { atk: 10 } },
      { id: 'x1', slot: 'b', setId: 'sa', name: 'X1', level: 1, stats: { atk: 10 } },
      { id: 'y0', slot: 'c', setId: 'sb', name: 'Y0', level: 1, stats: { atk: 10 } },
      { id: 'y1', slot: 'c', setId: 'sb', name: 'Y1', level: 1, stats: { atk: 10 } },
    ];
    const rq = { template, items, profileId: 'p', objectiveId: 'o', constraints: [], topN: 1 };
    const r = solve(rq);
    expect(r.stats.partition).toBe(8);
    // Y sigue coincidiendo con la fuerza bruta.
    expect(close(r.builds[0].score, solveBruteForceTop(rq)[0].score)).toBe(true);
  });
});
