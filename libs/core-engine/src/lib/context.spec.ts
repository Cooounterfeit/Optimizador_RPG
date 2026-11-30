import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve, solveBruteForceTop } from './optimizer.js';

/**
 * Contexto y enemigos en el motor
 * ===============================
 * El contexto son valores FIJOS durante una busqueda que no son estadisticas ni
 * del personaje. Lo que estas pruebas tienen que demostrar es que el motor los
 * trata como constantes:
 *
 *  - un valor de contexto CAMBIA el resultado (no se ignora),
 *  - NO anade dimensiones a la busqueda (el espacio no crece),
 *  - no rompe la exactitud: `solve` sigue coincidiendo con la fuerza bruta,
 *  - y la poda sigue siendo la rapida (monotona), no la de intervalos.
 *
 * Lo ultimo es lo que hace barato el bloque: `if(cond_x, a, b)` con `cond_x`
 * puntual resuelve a una rama concreta en vez de dejar el rango [0,1], y eso
 * conserva la cota por esquina.
 */

const pieza = (id: string, slot: string, stats: Record<string, number>): Item => ({
  id,
  slot,
  setId: null,
  name: id,
  stats,
});

const piezas: Item[] = [
  pieza('a1', 'weapon', { atk: 10 }),
  pieza('a2', 'weapon', { atk: 20 }),
  pieza('b1', 'ring', { atk: 5 }),
  pieza('b2', 'ring', { atk: 15 }),
];

/** Plantilla con contexto: el enemigo reduce el dano segun su defensa. */
const conContexto = (over: Partial<GameTemplate> = {}): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'percent' },
  ],
  slots: [
    { id: 'weapon', name: 'Weapon' },
    { id: 'ring', name: 'Ring' },
  ],
  sets: [],
  derived: [
    { id: 'totalAtk', name: 'Total attack', formula: 'base_atk + atk' },
    /**
     * La defensa del enemigo es contexto. Con defensa 0 el factor vale 1; con
     * 100 vale 0,5. No depende de nada que el motor elija, asi que es una
     * constante: eso es exactamente lo que hay que comprobar.
     */
    { id: 'factor', name: 'Defence factor', formula: '100 / (100 + ctx_enemyDef)' },
  ],
  objectives: [
    {
      id: 'dmg',
      name: 'Damage',
      description: '',
      kind: 'nonlinear',
      formula: 'totalAtk * factor',
    },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 100 } }],
  constrainableStats: ['atk'],
  context: {
    values: {
      enemyDef: { label: 'Enemy defence', default: 0, min: 0, max: 200 },
    },
    conditionals: {},
  },
  ...over,
});

const pedir = (over: Partial<Parameters<typeof solve>[0]> = {}) => ({
  template: conContexto(),
  items: piezas,
  profileId: 'hero',
  objectiveId: 'dmg',
  constraints: [],
  topN: 1,
  ...over,
});

describe('contexto en el motor', () => {
  it('un valor de contexto cambia el resultado', () => {
    const sinDefensa = solve(pedir());
    const conDefensa = solve(pedir({ context: { enemyDef: 100 } }));

    expect(sinDefensa.builds).toHaveLength(1);
    expect(conDefensa.builds).toHaveLength(1);
    // El optimo no cambia (todo escala igual) pero el numero si, y a la mitad.
    // Mejor build: arma de 20 + anillo de 15 sobre una base de 100 = 135.
    expect(sinDefensa.builds[0].score).toBeCloseTo(135, 5);
    expect(conDefensa.builds[0].score).toBeCloseTo(135 / 2, 5);
  });

  it('el contexto no anade dimensiones a la busqueda', () => {
    // El mismo objetivo con y sin contexto en la formula: el espacio explorado
    // tiene que ser identico, porque el contexto no es un eje de busqueda.
    const conCtx = solve(pedir());
    const sinCtx = solve(
      pedir({
        template: conContexto({
          derived: [{ id: 'totalAtk', name: 'Total attack', formula: 'base_atk + atk' }],
          objectives: [
            { id: 'dmg', name: 'Damage', description: '', kind: 'linear', formula: 'totalAtk' },
          ],
        }),
      }),
    );

    expect(conCtx.stats.searchSpace).toBe(sinCtx.stats.searchSpace);
    expect(conCtx.stats.relevantStats.sort()).toEqual(sinCtx.stats.relevantStats.sort());
  });

  it('quitar el contexto de la plantilla rompe las formulas que lo usan', () => {
    // Es el comportamiento correcto, no un fallo: una formula que nombra
    // `ctx_enemyDef` sin que nadie lo declare es una plantilla rota, y el motor
    // lo dice al compilar en vez de inventarse un valor.
    expect(() => solve(pedir({ template: conContexto({ context: undefined }) }))).toThrow(
      /ctx_enemyDef/,
    );
  });

  it('un contexto puntual no degrada la cota rapida a intervalos', () => {
    // Es la propiedad que hace barato el bloque: si `ctx_enemyDef` fuera un
    // rango, la formula dejaria de ser monotona y el motor caeria al camino
    // lento. Con valor fijo sigue siendo monotona.
    const r = solve(pedir());
    expect(r.stats.bound).toBe('monotono');
  });

  it('sigue siendo exacto: coincide con la fuerza bruta', () => {
    const req = pedir({ context: { enemyDef: 75 }, topN: 3 });
    const rapido = solve(req);
    const lento = solveBruteForceTop(req);

    expect(rapido.builds.map((b) => b.itemIds)).toEqual(lento.map((b) => b.itemIds));
    expect(rapido.stats.provenOptimal).toBe(true);
  });

  it('un valor fuera de rango se recorta en vez de romper la busqueda', () => {
    // 9999 esta fuera del maximo declarado (200). Se usa 200.
    const fuera = solve(pedir({ context: { enemyDef: 9999 } }));
    const alMaximo = solve(pedir({ context: { enemyDef: 200 } }));

    expect(fuera.builds[0].score).toBeCloseTo(alMaximo.builds[0].score, 5);
  });

  it('sin contexto en la peticion se usan los valores por defecto', () => {
    const sinPedir = solve(pedir());
    const explicito = solve(pedir({ context: { enemyDef: 0 } }));
    expect(sinPedir.builds[0].score).toBeCloseTo(explicito.builds[0].score, 5);
  });

  it('expone el contexto resuelto para poder auditar el resultado', () => {
    const r = solve(pedir({ context: { enemyDef: 50 } }));
    expect(r.stats.context).toEqual({ enemyDef: 50 });
  });

  it('una clave de contexto que la plantilla no declara se ignora', () => {
    // Un guardado viejo no debe invalidar una plantilla que cambio.
    const r = solve(pedir({ context: { noExiste: 123 } }));
    expect(r.builds).toHaveLength(1);
    expect(r.stats.context).toEqual({ enemyDef: 0 });
  });
});

describe('condicionales en el motor', () => {
  /** Plantilla con un interruptor que duplica el dano. */
  const conCondicional = (): GameTemplate =>
    conContexto({
      context: {
        values: { enemyDef: { label: 'Def', default: 0, min: 0, max: 200 } },
        conditionals: { shield: { label: 'Shield up', default: 0 } },
      },
      derived: [
        { id: 'totalAtk', name: 'Total attack', formula: 'base_atk + atk' },
        {
          id: 'factor',
          name: 'Factor',
          formula: '100 / (100 + ctx_enemyDef) * if(cond_shield, 1.5, 1)',
        },
      ],
    });

  it('el condicional apagado usa la rama falsa', () => {
    const r = solve(pedir({ template: conCondicional() }));
    expect(r.builds[0].score).toBeCloseTo(135, 5);
  });

  it('el condicional encendido usa la rama verdadera', () => {
    const r = solve(pedir({ template: conCondicional(), context: { shield: 1 } }));
    expect(r.builds[0].score).toBeCloseTo(135 * 1.5, 5);
  });

  it('un condicional a 0.7 se redondea a activo, no se interpreta como casi', () => {
    // Un condicional es 0 o 1: 0.7 significa que el dato esta mal, no "casi".
    const r = solve(pedir({ template: conCondicional(), context: { shield: 0.7 } }));
    expect(r.builds[0].score).toBeCloseTo(135 * 1.5, 5);
  });

  it('encender el condicional no degrada la cota a intervalos', () => {
    const r = solve(pedir({ template: conCondicional(), context: { shield: 1 } }));
    expect(r.stats.bound).toBe('monotono');
  });
});
