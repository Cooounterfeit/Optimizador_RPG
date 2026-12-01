import { describe, expect, it } from 'vitest';

import { inventoryState, parseNumbers, parsePairs } from './InventoryEditor';
import { coverageOf, esUrlDeDataset } from './DatasetsEditor';
import { BLOCK_EDITORS } from './block-editors';
import { CONFIG_BLOCKS } from './blocks';

/**
 * Editores del Maestro
 * ====================
 * Dos cosas se fijan aqui, y la primera es la que faltaba:
 *
 *  - **todo bloque que la lista muestra se puede abrir**. `blocks.ts` listaba
 *    `inventory` y `datasets` y `BLOCK_EDITORS` no los tenia: la lista los
 *    mostraba y no habia forma de tocarlos. Esto lo impide volver a pasar;
 *  - los lectores de texto de los formularios (`clave = id`, listas de numeros)
 *    y la previsualizacion de cobertura, que es lo unico que evita aplicar un
 *    dataset a ciegas.
 */

describe('todo bloque listado tiene editor', () => {
  it('cada entrada de CONFIG_BLOCKS aparece en BLOCK_EDITORS', () => {
    const sinEditor = CONFIG_BLOCKS.filter((block) => !BLOCK_EDITORS[block.id]).map((b) => b.id);
    // Si esto falla, la configuracion muestra una seccion que no se puede tocar.
    expect(sinEditor).toEqual([]);
  });

  it('inventory y datasets se pueden abrir', () => {
    expect(BLOCK_EDITORS['inventory']?.Create).toBeDefined();
    expect(BLOCK_EDITORS['datasets']?.Create).toBeDefined();
  });
});

describe('parsePairs', () => {
  it('lee clave = id por lineas', () => {
    expect(parsePairs('Flower = flower\nPlume = plume')).toEqual({
      Flower: 'flower',
      Plume: 'plume',
    });
  });

  it('ignora lineas vacias y comentarios', () => {
    expect(parsePairs('# comentario\n\nHP = hp\n')).toEqual({ HP: 'hp' });
  });

  it('descarta lineas sin separador en vez de inventar una clave', () => {
    expect(parsePairs('basura\nATK = atk')).toEqual({ ATK: 'atk' });
  });

  it('el valor puede llevar espacios a los lados y se recorta', () => {
    expect(parsePairs('  HP   =   hp  ')).toEqual({ HP: 'hp' });
  });

  it('texto vacio da mapa vacio', () => {
    expect(parsePairs('')).toEqual({});
  });
});

describe('parseNumbers', () => {
  it('lee numeros separados por coma o espacio', () => {
    expect(parseNumbers('5, 4, 3')).toEqual([5, 4, 3]);
    expect(parseNumbers('5 4 3')).toEqual([5, 4, 3]);
  });

  it('lo que no es numero no entra', () => {
    expect(parseNumbers('5, x, 3')).toEqual([5, 3]);
  });

  it('texto vacio da lista vacia', () => {
    expect(parseNumbers('')).toEqual([]);
  });
});

describe('inventoryState', () => {
  const reglas = {
    format: 'good',
    slots: {},
    stats: {},
    rarities: [],
    artifactLevelRange: { min: 0, max: 0 },
    itemLevelRange: { min: 0, max: 0 },
    ascensionLevels: [],
    mainStats: {},
    labels: {},
  };

  it('sin puntero lo dice', () => {
    expect(inventoryState(null)).toBe('no inventory declared');
  });

  it('con catalogo embebido lo distingue de una URL', () => {
    expect(inventoryState({ kind: 'inventory', catalog: {}, rules: reglas })).toBe(
      'catalog travels with the file',
    );
  });

  it('con URL la muestra', () => {
    expect(
      inventoryState({ kind: 'inventory', catalogUrl: '/c.json', rules: reglas }),
    ).toBe('/c.json');
  });
});

describe('esUrlDeDataset', () => {
  /**
   * `fetch` acepta `file:`, `data:` y `javascript:`. Que una URL pegada por
   * error se convierta en una peticion es justo lo que se evita aqui.
   */
  it('acepta rutas del sitio y http(s)', () => {
    expect(esUrlDeDataset('/datasets/x.json')).toBe(true);
    expect(esUrlDeDataset('./x.json')).toBe(true);
    expect(esUrlDeDataset('https://example.com/x.json')).toBe(true);
    expect(esUrlDeDataset('http://localhost:4200/x.json')).toBe(true);
  });

  it('rechaza esquemas que no pueden servir un dataset', () => {
    expect(esUrlDeDataset('file:///C:/Windows/win.ini')).toBe(false);
    expect(esUrlDeDataset('javascript:alert(1)')).toBe(false);
    expect(esUrlDeDataset('data:application/json,{}')).toBe(false);
    expect(esUrlDeDataset('blob:http://x/y')).toBe(false);
  });

  it('rechaza lo que no es una URL', () => {
    expect(esUrlDeDataset('')).toBe(false);
    expect(esUrlDeDataset('   ')).toBe(false);
    expect(esUrlDeDataset('esto no es una url')).toBe(false);
    // `//host` es protocol-relative: sin esquema no se sabe a donde va.
    expect(esUrlDeDataset('//example.com/x.json')).toBe(false);
  });
});

describe('coverageOf', () => {
  const conocidos = new Set(['a', 'b', 'c']);

  it('cuenta los ids del dataset y marca los que no existen', () => {
    const contenido = {
      profiles: { a: {}, b: {} },
      items: { c: {}, fantasma: {} },
    };
    expect(coverageOf(contenido, conocidos)).toEqual({ total: 4, missing: ['fantasma'] });
  });

  it('sin ids no hay cobertura que medir', () => {
    expect(coverageOf({ profiles: {} }, conocidos)).toBeNull();
  });

  it('contenido que no es objeto no revienta', () => {
    expect(coverageOf(null, conocidos)).toBeNull();
    expect(coverageOf('texto', conocidos)).toBeNull();
  });

  it('si todo existe, no hay huecos', () => {
    expect(coverageOf({ profiles: { a: {} } }, conocidos)).toEqual({ total: 1, missing: [] });
  });
});
