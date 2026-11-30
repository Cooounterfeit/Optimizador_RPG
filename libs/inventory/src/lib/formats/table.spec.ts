import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { buildItems, detectJsonFile, guessRoles, parseTable } from './table.js';

/**
 * Importacion de tablas
 * =====================
 * Es la via de entrada de cualquier juego sin export estandar. Lo que estas
 * pruebas protegen es que el parser NO adivine: una ranura desconocida se
 * descarta y se cuenta, porque una pieza en la ranura equivocada es peor que
 * una pieza ausente — el optimizador la usaria.
 */

const plantilla = (over: Partial<GameTemplate> = {}): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'critRate_', name: 'Crit Rate', unit: 'percent' },
  ],
  slots: [
    { id: 'weapon', name: 'Weapon' },
    { id: 'ring', name: 'Ring' },
  ],
  sets: [{ id: 'ember', name: 'Ember Set', tiers: [] }],
  derived: [],
  objectives: [{ id: 'dps', name: 'Dps', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
  constrainableStats: [],
  ...over,
});

describe('parseTable', () => {
  it('detecta tabuladores', () => {
    const table = parseTable('Name\tAttack\nSword\t10\nAxe\t20');
    expect(table?.delimiter).toBe('\t');
    expect(table?.headers).toEqual(['Name', 'Attack']);
    expect(table?.rows).toHaveLength(2);
  });

  it('detecta punto y coma', () => {
    const table = parseTable('Name;Attack\nSword;10');
    expect(table?.delimiter).toBe(';');
    expect(table?.rows[0]).toEqual(['Sword', '10']);
  });

  it('prefiere el separador consistente, no el que mas aparece', () => {
    // Las comas de una descripcion no deben ganar al tabulador real.
    const table = parseTable('Name\tDescription\tAttack\nSword\ta, b, c, d\t10\nAxe\te, f\t20');
    expect(table?.delimiter).toBe('\t');
    expect(table?.headers).toHaveLength(3);
  });

  it('una sola linea no es una tabla', () => {
    expect(parseTable('Name\tAttack')).toBeNull();
  });

  it('ignora lineas vacias', () => {
    const table = parseTable('Name\tAttack\n\nSword\t10\n\n');
    expect(table?.rows).toHaveLength(1);
  });
});

describe('guessRoles', () => {
  it('reconoce una estadistica por su nombre y por su id', () => {
    const roles = guessRoles(['Attack', 'critRate_'], plantilla());
    expect(roles[0]).toEqual({ kind: 'stat', statId: 'atk' });
    expect(roles[1]).toEqual({ kind: 'stat', statId: 'critRate_' });
  });

  it('reconoce nombre, ranura, conjunto, rareza y nivel', () => {
    const roles = guessRoles(
      ['Name', 'Slot', 'Set', 'Rarity', 'Level'],
      plantilla(),
    );
    expect(roles.map((r) => r.kind)).toEqual(['name', 'slot', 'set', 'rarity', 'level']);
  });

  it('una estadistica gana a una palabra clave', () => {
    // "Attack" es una estadistica, no una columna de nombre.
    expect(guessRoles(['Attack'], plantilla())[0]).toEqual({ kind: 'stat', statId: 'atk' });
  });

  it('solo toma una columna como nombre', () => {
    const roles = guessRoles(['Name', 'Nombre'], plantilla());
    expect(roles[0]).toEqual({ kind: 'name' });
    // La segunda se ignora en vez de pisar la primera.
    expect(roles[1].kind).toBe('ignore');
  });

  it('deja en ignore lo que no reconoce', () => {
    expect(guessRoles(['Notas'], plantilla())[0]).toEqual({ kind: 'ignore' });
  });
});

describe('buildItems', () => {
  /** Las tablas de estas pruebas son validas por construccion; si no, `null`. */
  const convertir = (text: string) => {
    const table = parseTable(text);
    if (!table) throw new Error(`tabla invalida en la prueba: ${text}`);
    return buildItems(table, guessRoles(table.headers, plantilla()), plantilla());
  };

  it('convierte una tabla completa', () => {
    const r = convertir('Name\tSlot\tAttack\nSword\tWeapon\t10\nBand\tRing\t5');
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({ slot: 'weapon', name: 'Sword', stats: { atk: 10 } });
    expect(r.items[1]).toMatchObject({ slot: 'ring', stats: { atk: 5 } });
  });

  it('reconoce la ranura por su nombre visible o por su id', () => {
    const r = convertir('Name\tSlot\tAttack\nA\tRing\t1\nB\tweapon\t2');
    expect(r.items.map((i) => i.slot)).toEqual(['ring', 'weapon']);
  });

  it('descarta una fila cuya ranura no existe, en vez de adivinar', () => {
    const r = convertir('Name\tSlot\tAttack\nBuena\tRing\t10\nMala\tCasco\t99');
    expect(r.items).toHaveLength(1);
    expect(r.items[0].name).toBe('Buena');
    expect(r.skipped).toBe(1);
    expect(r.problems.join(' ')).toContain('Casco');
  });

  it('sin columna de ranura, todo va a la primera', () => {
    const r = convertir('Name\tAttack\nA\t10\nB\t20');
    expect(r.items.every((i) => i.slot === 'weapon')).toBe(true);
  });

  it('lee porcentajes y signos', () => {
    const r = convertir('Name\tSlot\tCrit Rate\nA\tRing\t+12.5%');
    expect(r.items[0].stats.critRate_).toBeCloseTo(12.5, 5);
  });

  it('desambigua el separador de miles', () => {
    // 1.234 en una wiki inglesa son mil doscientos treinta y cuatro.
    const r = convertir('Name\tSlot\tAttack\nA\tRing\t1.234');
    expect(r.items[0].stats.atk).toBe(1234);
  });

  it('avisa si ninguna columna es una estadistica', () => {
    const table = parseTable('Name\tSlot\nA\tRing');
    if (!table) throw new Error('tabla invalida en la prueba');
    const r = buildItems(table, guessRoles(table.headers, plantilla()), plantilla());
    expect(r.problems.join(' ')).toContain('Ninguna columna');
  });

  it('no guarda stats con valor cero', () => {
    // Un cero es "no lo tiene", no "tiene cero": guardarlo ensuciaria el inventario.
    const r = convertir('Name\tSlot\tAttack\nA\tRing\t0');
    expect(r.items[0].stats).toEqual({});
  });

  it('avisa si ninguna fila produjo una pieza', () => {
    const r = convertir('Name\tSlot\tAttack\nA\tCasco\t1\nB\tCasco\t2');
    expect(r.items).toHaveLength(0);
    expect(r.problems.join(' ')).toContain('Ninguna fila');
  });

  it('da un nombre por defecto a las filas sin nombre', () => {
    const r = convertir('Name\tSlot\tAttack\n\tRing\t5');
    expect(r.items[0].name).toBe('Pieza 1');
  });
});

describe('detectJsonFile', () => {
  it('reconoce un paquete de esta app', () => {
    const d = detectJsonFile({ template: plantilla(), items: [] });
    expect(d.kind).toBe('package');
  });

  it('reconoce una plantilla suelta', () => {
    expect(detectJsonFile(plantilla()).kind).toBe('template');
  });

  it('reconoce un export GOOD y cuenta sus bloques', () => {
    const d = detectJsonFile({
      format: 'GOOD',
      artifacts: [{}, {}],
      weapons: [{}],
      characters: [{}],
    });
    expect(d).toMatchObject({ kind: 'good', artifacts: 2, weapons: 1, characters: 1 });
  });

  it('reconoce una lista suelta de piezas', () => {
    const d = detectJsonFile([{ slot: 'weapon', stats: { atk: 1 }, id: 'a', setId: null, name: 'A' }]);
    expect(d.kind).toBe('items');
  });

  it('explica por que no reconocio un objeto', () => {
    const d = detectJsonFile({ foo: 1, bar: 2 });
    expect(d.kind).toBe('unknown');
    if (d.kind === 'unknown') expect(d.reason).toContain('foo');
  });

  it('explica por que no reconocio una lista', () => {
    const d = detectJsonFile([1, 2, 3]);
    expect(d.kind).toBe('unknown');
  });
});
