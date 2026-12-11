import type { GameAssets, Item } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import {
  assetUrls,
  characterIconUrls,
  characterRarityOf,
  effectIconUrls,
  entryIconUrls,
  itemIconUrls,
  setIconUrls,
} from './images';

/**
 * Iconos de conjunto
 * ==================
 * El fallo: los 44 sets salian con monograma aunque sus iconos existian. La
 * causa no estaba en los datos sino en `setIconSlot`: sin declarar, caia en
 * `template.slots[0]`, que en un juego con armas es la ranura del ARMA, y un set
 * no tiene icono de arma.
 */
describe('setIconUrls', () => {
  const assets = {
    sources: ['https://cdn.example/'],
    artifacts: {
      ember: {
        flower: 'UI_RelicIcon_15001_4.png',
        plume: 'UI_RelicIcon_15001_2.png',
      },
    },
  } as unknown as GameAssets;

  it('usa la ranura declarada cuando existe', () => {
    expect(setIconUrls(assets, 'ember', 'plume')).toEqual([
      'https://cdn.example/UI_RelicIcon_15001_2.png',
    ]);
  });

  it('SIN ranura usa la primera que el set tiene', () => {
    const urls = setIconUrls(assets, 'ember', undefined);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('UI_RelicIcon_15001');
  });

  it('una ranura que el set no tiene cae a la primera disponible', () => {
    // `weapon` no esta en el set: antes devolvia lista vacia.
    expect(setIconUrls(assets, 'ember', 'weapon')).toHaveLength(1);
  });

  it('un set sin iconos no inventa nada', () => {
    expect(setIconUrls(assets, 'no-existe', 'flower')).toEqual([]);
  });

  it('sin assets tampoco', () => {
    expect(setIconUrls(undefined, 'ember', 'flower')).toEqual([]);
  });
});

const assets: GameAssets = {
  sources: ['https://storage.test/icons/', 'https://cdn.test/ui'],
  characters: { nova: 'characters/nova.png' },
  weapons: { StarlightBlade: 'weapons/blade.png' },
  artifacts: { 'astral-core': { flower: 'reliquary/flower.png' } },
  effects: { strength: 'effects/strength.png' },
  rarity: { characters: { nova: 5 }, weapons: { StarlightBlade: 4 } },
};

describe('assetUrls', () => {
  it('combina todas las fuentes en orden y normaliza las barras', () => {
    expect(assetUrls(assets, '/characters/nova.png')).toEqual([
      'https://storage.test/icons/characters/nova.png',
      'https://cdn.test/ui/characters/nova.png',
    ]);
  });

  it('devuelve vacio sin ruta o sin fuentes', () => {
    expect(assetUrls(assets, null)).toEqual([]);
    expect(assetUrls({}, 'x.png')).toEqual([]);
  });
});

describe('iconos', () => {
  it('busca el arma por clave GOOD', () => {
    expect(entryIconUrls(assets, 'Starlight Blade')[0]).toBe(
      'https://storage.test/icons/weapons/blade.png',
    );
  });

  it('resuelve personaje por assetKey o id', () => {
    expect(characterIconUrls(assets, { id: 'nova', name: 'Nova', base: {} })[0]).toBe(
      'https://storage.test/icons/characters/nova.png',
    );
  });

  it('resuelve conjunto y ranura', () => {
    expect(setIconUrls(assets, 'astral-core', 'flower')[0]).toBe(
      'https://storage.test/icons/reliquary/flower.png',
    );
  });

  it('resuelve el icono de un efecto por su id', () => {
    expect(effectIconUrls(assets, 'strength')[0]).toBe(
      'https://storage.test/icons/effects/strength.png',
    );
    expect(effectIconUrls(assets, 'no-existe')).toEqual([]);
    expect(effectIconUrls(undefined, 'strength')).toEqual([]);
  });

  it('prefiere el conjunto y cae al nombre del arma', () => {
    const artifact: Item = {
      id: 'a',
      slot: 'flower',
      setId: 'astral-core',
      name: 'Flower',
      stats: {},
    };
    const weapon: Item = {
      id: 'w',
      slot: 'weapon',
      setId: null,
      name: 'Starlight Blade',
      stats: {},
    };

    expect(itemIconUrls(assets, artifact)[0]).toContain('reliquary/flower.png');
    expect(itemIconUrls(assets, weapon)[0]).toContain('weapons/blade.png');
  });

  /**
   * El nombre visible se traduce; la clave no.
   *
   * `assets.weapons` esta indexado por clave ("Starlight Blade" en el dataset
   * canonico, pero la pieza puede llamarse "Hoja Estelar" tras traducir). Sin
   * `key` el icono se pierde, y el fallo es silencioso: la carta sale con el
   * monograma y nadie sabe por que.
   */
  it('resuelve el icono por la clave aunque el nombre este traducido', () => {
    expect(entryIconUrls(assets, 'Hoja Estelar', 'StarlightBlade')[0]).toBe(
      'https://storage.test/icons/weapons/blade.png',
    );

    const traducida: Item = {
      id: 'w2',
      slot: 'weapon',
      setId: null,
      name: 'Hoja Estelar · Lv. 90',
      key: 'StarlightBlade',
      stats: {},
    };
    expect(itemIconUrls(assets, traducida)[0]).toContain('weapons/blade.png');
  });

  it('cae al nombre si la pieza no trae clave (inventario antiguo)', () => {
    expect(entryIconUrls(assets, 'Starlight Blade')[0]).toBe(
      'https://storage.test/icons/weapons/blade.png',
    );
  });
});

describe('rarezas', () => {
  it('usa solo la rareza declarada por la plantilla', () => {
    expect(characterRarityOf(assets, { id: 'nova', name: 'Nova', base: {} })).toBe(5);
    expect(characterRarityOf(assets, { id: 'otro', name: 'Otro', base: {} })).toBeUndefined();
    expect(characterRarityOf(undefined, { id: 'nova', name: 'Nova', base: {} })).toBeUndefined();
  });
});
