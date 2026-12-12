import { describe, expect, it } from 'vitest';

import type { Item } from '@zenith/shared-types';

import type { InventoryCatalog } from './catalog';
import { refreshItemStats } from './refresh';
import { InventoryRulesSchema, type InventoryRules } from './rules';

const rules: InventoryRules = InventoryRulesSchema.parse({
  format: 'good',
  weaponSlot: 'weapon',
  rarities: [1, 2, 3, 4, 5],
  artifactLevelRange: { min: 0, max: 20 },
  itemLevelRange: { min: 0, max: 99 },
  ascensionLevels: [5, 10],
});

const catalog: InventoryCatalog = {
  kind: 'inventory',
  entries: [
    {
      key: 'star-blade',
      name: 'Star Blade',
      rarity: 5,
      type: 'blade',
      slot: 'weapon',
      maxLevel: 10,
      stats: {
        power: { base: 10, curve: 'growth' },
        hp_: { base: 0.0766, curve: 'crit', percent: true },
      },
    },
  ],
  curves: { '1': { growth: 1, crit: 1 }, '10': { growth: 2, crit: 4.594 } },
};

const pieza = (extra: Partial<Item> = {}): Item =>
  ({
    id: 'p1',
    slot: 'weapon',
    setId: null,
    name: 'Star Blade · Lv. 10',
    key: 'star-blade',
    rarity: 5,
    level: 10,
    stats: { power: 999 },
    location: 'Vodyanitsa',
    lock: true,
    ...extra,
  }) as Item;

describe('refreshItemStats', () => {
  /**
   * El caso real: la pieza se guardo cuando el catalogo no traia el substat de HP.
   * Al recargar debe aparecer, sin tocar nada mas.
   */
  it('anade el stat que el catalogo trae y la pieza guardada no tenia', () => {
    const refrescada = refreshItemStats(pieza(), catalog, rules);
    expect(refrescada.stats).toEqual({ power: 20, hp_: 35.2 });
  });

  it('conserva dueño, candado, id y nivel', () => {
    const refrescada = refreshItemStats(pieza(), catalog, rules);
    expect(refrescada).toMatchObject({
      id: 'p1',
      location: 'Vodyanitsa',
      lock: true,
      level: 10,
      key: 'star-blade',
    });
  });

  /** Una pieza de demo o de una tabla pegada no la conoce el catalogo: no se toca. */
  it('devuelve la misma pieza si el catalogo no la conoce', () => {
    const suelta = pieza({ key: 'inventada', name: 'Inventada' });
    expect(refreshItemStats(suelta, catalog, rules)).toBe(suelta);
  });

  /**
   * Un import viejo puede no traer `key` y guardar el nombre con "· Lv. 90".
   * Comparado entero no casa, y la pieza no se refrescaba: era el sintoma.
   */
  it('encuentra la entrada por el nombre sin el sufijo de nivel', () => {
    const sinKey = pieza({ key: undefined, name: 'Star Blade · Lv. 10' });
    expect(refreshItemStats(sinKey, catalog, rules).stats).toEqual({ power: 20, hp_: 35.2 });
  });

  /**
   * Un catalogo roto no puede tumbar la carga del inventario: la pieza se queda
   * como estaba. Era el sintoma de "el equipo esta puesto y los numeros son base".
   */
  it('si el recalculo falla, devuelve la pieza intacta', () => {
    const roto: InventoryCatalog = {
      kind: 'inventory',
      entries: [null as never],
      curves: {},
    };
    const original = pieza();
    expect(refreshItemStats(original, roto, rules)).toBe(original);
  });

  /**
   * EL FALLO REAL: un artefacto tambien se refrescaba. Su `key` es el nombre del
   * set, que casa con una entrada de set sin `stats`, y la pieza se quedaba con
   * aporte cero: la ficha enseñaba los numeros del personaje desnudo.
   */
  it('no toca los artefactos: sus substats viven en la pieza', () => {
    const flor = pieza({
      id: 'flor',
      slot: 'flower',
      key: 'tenacity-of-the-millelith',
      name: 'Tenacity of the Millelith · +20',
      stats: { hp: 4780, hp_: 46.6 },
    });
    expect(refreshItemStats(flor, catalog, rules)).toBe(flor);
  });

  /**
   * EL OTRO FALLO: una plantilla que NO declara `weaponSlot`.
   *
   * La guarda era `rules.weaponSlot && item.slot !== rules.weaponSlot`: sin
   * `weaponSlot` la condicion es falsa y se recalculaban TODAS las piezas, no solo
   * las armas. Una pieza con `stats` propios distintos de los del catalogo —un
   * artefacto, una tabla pegada, una demo— se quedaba con el calculo del catalogo
   * (o a cero si la entrada no trae `stats`). Sin saber cual es la ranura de arma
   * no se puede decidir, asi que no se toca nada.
   */
  it('sin weaponSlot en las reglas no recalcula: la pieza conserva sus stats', () => {
    const sinRanura: InventoryRules = InventoryRulesSchema.parse({
      format: 'good',
      rarities: [1, 2, 3, 4, 5],
      artifactLevelRange: { min: 0, max: 20 },
      itemLevelRange: { min: 0, max: 99 },
      ascensionLevels: [5, 10],
    });
    expect(sinRanura.weaponSlot).toBeUndefined();

    const propia = pieza({
      id: 'flor',
      slot: 'flower',
      key: 'star-blade',
      name: 'Star Blade · Lv. 10',
      stats: { hp: 4780, hp_: 46.6 },
    });
    expect(refreshItemStats(propia, catalog, sinRanura).stats).toEqual({ hp: 4780, hp_: 46.6 });
  });
});
