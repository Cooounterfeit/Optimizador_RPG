import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * Conjuntos que CAMBIAN LA FORMULA (no solo suman stats)
 * =====================================================
 * El caso real: un conjunto de 4 piezas que no da "+20 % de ataque" sino que
 * **reescribe** como se calcula el dano. En un juego gacha seria "cada golpe
 * critico cura"; en un ARPG "tus ataques ignoran la armadura del enemigo".
 *
 * Por que no cabe como efecto numerico
 * ------------------------------------
 * `SetTier.effects` es un mapa stat -> numero: puede sumar, no puede cambiar una
 * formula. La forma de expresarlo es que el conjunto escriba en el CONTEXTO, que
 * ya es el tercer sitio (no es de la pieza ni del personaje), y que la formula
 * del objetivo lea ese contexto.
 *
 * Por que hay que PARTIR la busqueda
 * ----------------------------------
 * Si el conjunto escribe en el contexto, el contexto deja de ser fijo durante la
 * busqueda: una rama con el conjunto activo calcula con otra formula que una sin
 * el. Una sola cota no puede acotar dos formulas distintas, asi que el motor
 * hace una busqueda por configuracion y se queda con la mejor. Es exacto: el
 * optimo global es el mejor de los optimos de cada parte.
 *
 * Esto es lo que hace el proyecto de referencia.
 */

/**
 * Plantilla con un conjunto que cambia la formula.
 *
 * Sin el conjunto: dano = ataque.
 * Con 4 piezas:   dano = ataque * 1.5.
 */
const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'setformula',
  name: 'Set formula',
  description: 'Conjunto que reescribe como se calcula el dano.',
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'percent' },
  ],
  slots: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
    { id: 'd', name: 'D' },
  ],
  sets: [
    { id: 'plain', name: 'Plain', tiers: [] },
    {
      id: 'shifter',
      name: 'Shifter',
      tiers: [
        // El escalon no da stats: enciende un interruptor.
        { pieces: 4, label: '4 pieces: damage is 1.5x', effects: {}, context: { shifterActive: 1 } },
      ],
    },
  ],
  derived: [],
  objectives: [
    {
      id: 'damage',
      name: 'Damage',
      description: 'Ataque, con el multiplicador del conjunto si esta activo.',
      kind: 'nonlinear',
      formula: '(base_atk + atk) * if(cond_shifterActive, 1.5, 1)',
    },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: { atk: 100, crit: 0 } }],
  constrainableStats: ['atk'],
  context: {
    values: {},
    conditionals: { shifterActive: { label: 'Shifter active', default: 0 } },
  },
});

/** El conjunto tiene 4 piezas flojas; hay sueltas mucho mejores una a una. */
const piezas = (): Item[] => [
  { id: 's1', slot: 'a', setId: 'shifter', name: 'Shifter A', level: 1, stats: { atk: 10 } },
  { id: 's2', slot: 'b', setId: 'shifter', name: 'Shifter B', level: 1, stats: { atk: 10 } },
  { id: 's3', slot: 'c', setId: 'shifter', name: 'Shifter C', level: 1, stats: { atk: 10 } },
  { id: 's4', slot: 'd', setId: 'shifter', name: 'Shifter D', level: 1, stats: { atk: 10 } },
  { id: 'p1', slot: 'a', setId: 'plain', name: 'Plain A', level: 1, stats: { atk: 100 } },
  { id: 'p2', slot: 'b', setId: 'plain', name: 'Plain B', level: 1, stats: { atk: 100 } },
  { id: 'p3', slot: 'c', setId: 'plain', name: 'Plain C', level: 1, stats: { atk: 100 } },
  { id: 'p4', slot: 'd', setId: 'plain', name: 'Plain D', level: 1, stats: { atk: 100 } },
];

const resolver = (items: Item[] = piezas(), topN = 1) =>
  solve({
    template: plantilla(),
    items,
    profileId: 'hero',
    objectiveId: 'damage',
    constraints: [],
    topN,
  });

describe('conjunto que reescribe la formula', () => {
  it('el motor lo detecta como particion, no como busqueda unica', () => {
    // Dos configuraciones: sin el conjunto y con el.
    expect(resolver().stats.partition).toBe(2);
  });

  it('EXPLORA las dos ramas y devuelve la mejor', () => {
    /**
     * Los numeros:
     *   sueltas:  100 + 4x100 = 500
     *   shifter:  (100 + 4x10) * 1.5 = 210
     *
     * Ganan las sueltas. Lo que se comprueba es que el motor mire las dos y no
     * se quede con una: 500 es el maximo de {500, 210}.
     */
    const r = resolver();
    expect(r.builds[0].score).toBeCloseTo(500, 6);
    expect(r.builds[0].itemIds.sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('cuando el conjunto GANA, el motor lo elige', () => {
    /**
     * Ahora las sueltas son debiles (10) y las del conjunto fuertes (100), y
     * ademas el conjunto multiplica por 1.5:
     *
     *   sueltas:  100 + 4x10  = 140
     *   shifter:  (100 + 4x100) * 1.5 = 750
     *
     * Sin particion el motor veria un conjunto sin efectos numericos, lo
     * descartaria, y devolveria 140. Con particion devuelve 750.
     */
    const items: Item[] = [
      { id: 's1', slot: 'a', setId: 'shifter', name: 'S1', level: 1, stats: { atk: 100 } },
      { id: 's2', slot: 'b', setId: 'shifter', name: 'S2', level: 1, stats: { atk: 100 } },
      { id: 's3', slot: 'c', setId: 'shifter', name: 'S3', level: 1, stats: { atk: 100 } },
      { id: 's4', slot: 'd', setId: 'shifter', name: 'S4', level: 1, stats: { atk: 100 } },
      { id: 'p1', slot: 'a', setId: 'plain', name: 'P1', level: 1, stats: { atk: 10 } },
      { id: 'p2', slot: 'b', setId: 'plain', name: 'P2', level: 1, stats: { atk: 10 } },
      { id: 'p3', slot: 'c', setId: 'plain', name: 'P3', level: 1, stats: { atk: 10 } },
      { id: 'p4', slot: 'd', setId: 'plain', name: 'P4', level: 1, stats: { atk: 10 } },
    ];
    const r = resolver(items);

    expect(r.builds[0].score).toBeCloseTo(750, 6);
    expect(r.builds[0].itemIds.sort()).toEqual(['s1', 's2', 's3', 's4']);
    // Y el resultado dice que el conjunto esta activo, para poder explicarlo.
    expect(r.builds[0].activeSets?.map((s) => s.setId)).toContain('shifter');
  });

  it('una build que no lleva el conjunto NO se puntua con su bono', () => {
    /**
     * La trampa que hay que evitar: en la particion con el interruptor
     * encendido, si el motor aceptara builds sin el conjunto, las puntuaria
     * con un 1.5 que no se han ganado. Con estas piezas eso daria 500 * 1.5 =
     * 750 y elegiria las sueltas SIN el conjunto. El resultado correcto es 500.
     */
    const r = resolver();
    expect(r.builds[0].score).toBe(500);
    expect(r.builds[0].score).not.toBe(750);
  });

  it('el podio global mezcla las dos particiones y queda ordenado', () => {
    const r = resolver(piezas(), 3);
    expect(r.builds.length).toBeGreaterThan(0);
    for (let i = 1; i < r.builds.length; i++) {
      expect(r.builds[i - 1].score).toBeGreaterThanOrEqual(r.builds[i].score);
    }
  });

  it('sin conjuntos con contexto, la particion no cuesta nada', () => {
    // El caso comun: una sola busqueda y `partition` vale 1.
    const sinContexto: GameTemplate = {
      ...plantilla(),
      sets: [
        { id: 'shifter', name: 'Shifter', tiers: [{ pieces: 4, label: '4 fic', effects: { atk: 50 } }] },
      ],
    };
    const r = solve({
      template: sinContexto,
      items: piezas(),
      profileId: 'hero',
      objectiveId: 'damage',
      constraints: [],
      topN: 1,
    });
    expect(r.stats.partition).toBe(1);
  });

  it('el conteo de piezas exigido se respeta de verdad', () => {
    /**
     * Tener 3 piezas del conjunto no basta para 4. Si el motor aceptara la
     * particion con 3, aplicaria el 1.5 sin merecerlo.
     *
     * Aqui solo hay 3 del conjunto y 1 suelta, asi que ninguna build alcanza
     * las 4: la particion "activa" queda vacia y gana la de las sueltas.
     */
    const items: Item[] = [
      { id: 's1', slot: 'a', setId: 'shifter', name: 'S1', level: 1, stats: { atk: 100 } },
      { id: 's2', slot: 'b', setId: 'shifter', name: 'S2', level: 1, stats: { atk: 100 } },
      { id: 's3', slot: 'c', setId: 'shifter', name: 'S3', level: 1, stats: { atk: 100 } },
      { id: 'p4', slot: 'd', setId: 'plain', name: 'P4', level: 1, stats: { atk: 10 } },
    ];
    const r = resolver(items);
    // 100 + 3x100 + 10 = 410, sin multiplicador.
    expect(r.builds[0].score).toBeCloseTo(410, 6);
    expect(r.builds[0].activeSets ?? []).toHaveLength(0);
  });

  it('si el usuario fija el condicional a mano, su valor manda', () => {
    /**
     * El contexto de la particion se SUMA al del usuario, y el del usuario gana
     * en conflicto. Si alguien fuerza el interruptor, esta preguntando
     * explicitamente por ese escenario.
     */
    const r = solve({
      template: plantilla(),
      items: piezas(),
      profileId: 'hero',
      objectiveId: 'damage',
      constraints: [],
      topN: 1,
      context: { shifterActive: 1 },
    });
    // Todas las builds llevan el 1.5: (100 + 400) * 1.5 = 750.
    expect(r.builds[0].score).toBeCloseTo(750, 6);
  });
});

/**
 * Un conjunto con contexto en DOS escalones
 * ========================================
 * El caso que se me habia escapado: "2 piezas encienden `small`, 4 encienden
 * `big`". Son estados distintos y no se pueden fundir en uno.
 *
 * La primera version juntaba los dos contextos y exigia solo 2 piezas, asi que
 * una build con 2 piezas se llevaba `big` sin merecerlo. No salio en las demas
 * pruebas porque todas usan un unico escalon por conjunto.
 */
describe('conjunto con contexto en dos escalones', () => {
  const dosEscalones = (): GameTemplate => ({
    ...plantilla(),
    sets: [
      { id: 'plain', name: 'Plain', tiers: [] },
      {
        id: 'ladder',
        name: 'Ladder',
        tiers: [
          { pieces: 2, label: '2 pieces: x2', effects: {}, context: { small: 1 } },
          { pieces: 4, label: '4 pieces: x3', effects: {}, context: { big: 1 } },
        ],
      },
    ],
    objectives: [
      {
        id: 'damage',
        name: 'Damage',
        description: '',
        kind: 'nonlinear',
        // +50 % por cada escalon alcanzado, y los dos se suman.
        formula: '(base_atk + atk) * (1 + if(cond_small, 0.5, 0) + if(cond_big, 0.5, 0))',
      },
    ],
    context: {
      values: {},
      conditionals: {
        small: { label: '2 pieces', default: 0 },
        big: { label: '4 pieces', default: 0 },
      },
    },
  });

  /** Cuatro piezas del conjunto, todas iguales. */
  const cuatro = (): Item[] =>
    ['a', 'b', 'c', 'd'].map((slot, i) => ({
      id: `l${i}`,
      slot,
      setId: 'ladder',
      name: `L${i}`,
      level: 1,
      stats: { atk: 10 },
    })) as Item[];

  const correr = (items: Item[], topN = 1) =>
    solve({
      template: dosEscalones(),
      items,
      profileId: 'hero',
      objectiveId: 'damage',
      constraints: [],
      topN,
    });

  it('con 4 piezas cobra los DOS escalones, no solo el segundo', () => {
    // (100 + 40) * (1 + 0.5 + 0.5) = 280. Si no acumulara, (100+40)*1.5 = 210.
    const r = correr(cuatro());
    expect(r.builds[0].score).toBeCloseTo(280, 6);
  });

  it('con 2 piezas cobra solo el primero', () => {
    /**
     * Dos del conjunto y dos sueltas que no aportan: (100 + 20) * (1 + 0.5) =
     * 180. Si `big` se encendiera con 2 piezas, daria (100+20) * 2 = 240.
     */
    const items: Item[] = [
      { id: 'l0', slot: 'a', setId: 'ladder', name: 'L0', level: 1, stats: { atk: 10 } },
      { id: 'l1', slot: 'b', setId: 'ladder', name: 'L1', level: 1, stats: { atk: 10 } },
      { id: 'e0', slot: 'c', setId: 'plain', name: 'E0', level: 1, stats: {} },
      { id: 'e1', slot: 'd', setId: 'plain', name: 'E1', level: 1, stats: {} },
    ];
    const r = correr(items);
    expect(r.builds[0].score).toBeCloseTo(180, 6);
    expect(r.builds[0].score).not.toBe(240);
  });

  it('el numero de particiones es el producto de los estados, no 2^k', () => {
    // 3 estados (ninguno, small, big) en un solo eje = 3 busquedas.
    expect(correr(cuatro()).stats.partition).toBe(3);
  });
});
