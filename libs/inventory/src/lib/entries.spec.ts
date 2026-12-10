import { describe, expect, it } from 'vitest';

import type { InventoryCatalog } from './catalog';
import {
  InventoryEntrySchema,
  entryItem,
  entryPassives,
  entryStats,
  entryStatsByKey,
  listEntries,
  type InventoryEntry,
} from './entries';
import { InventoryRulesSchema, mainStatValue, type InventoryRules } from './rules';

const rules: InventoryRules = InventoryRulesSchema.parse({
  format: 'good',
  weaponSlot: 'slot-a',
  rarities: [1, 2, 3, 4, 5],
  artifactLevelRange: { min: 0, max: 20 },
  itemLevelRange: { min: 0, max: 99 },
  ascensionLevels: [5, 10],
});

const entry: InventoryEntry = {
  key: 'star-blade',
  name: 'Star Blade',
  rarity: 5,
  type: 'blade',
  slot: 'slot-a',
  maxLevel: 10,
  stats: {
    power: { base: 10, curve: 'growth' },
    haste: { base: 0.05, curve: 'growth', percent: true },
    armor: { value: 7 },
    focus: { base: 10, curve: 'growth', ascension: [0, 5, 10] },
  },
  requires: { blade: 1 },
};

const catalog: InventoryCatalog = {
  kind: 'inventory',
  entries: [
    { ...entry, key: 'zeta', name: 'Zeta' },
    { ...entry, key: 'star-blade', name: 'Star Blade' },
  ],
  curves: {
    '1': { growth: 1 },
    '10': { growth: 2 },
    '11': { growth: 2 },
  },
};

describe('entryPassives con efectos del texto', () => {
  const conPasiva: InventoryEntry = {
    ...entry,
    passives: [{ statId: 'hp_', values: [10, 20, 30, 40, 50] }],
  };

  /**
   * El catalogo manda. Un stat que ya declara no se pisa ni se suma dos veces: el texto solo
   * rellena huecos. Sin esta regla, el Tome ganaria hp_ y ademas duplicaria dmg_charged_.
   */
  it('no duplica ni pisa lo que ya declara el catalogo', () => {
    expect(
      entryPassives(conPasiva, 2, [
        { statId: 'hp_', value: 99 },
        { statId: 'atk_', value: 7 },
      ]),
    ).toEqual([
      { statId: 'hp_', value: 20 },
      { statId: 'atk_', value: 7 },
    ]);
  });

  /** Hay 93 armas sin pasivas en el catalogo: el texto puede ser la unica fuente. */
  it('el texto puede ser la unica fuente', () => {
    expect(entryPassives(entry, 1, [{ statId: 'atk_', value: 16 }])).toEqual([
      { statId: 'atk_', value: 16 },
    ]);
  });

  it('sin catalogo ni texto sigue siendo undefined', () => {
    expect(entryPassives(entry, 1)).toBeUndefined();
  });

  /**
   * El motor multiplica un `porCarga` por `ctx_<cond>`, pero solo si la pasiva declara `cond`.
   * El catalogo no lo trae: sin este enganche, el Tome da 14 con una carga aunque el texto
   * permita 3.
   */
  it('una pasiva por carga recibe el contexto de cargas de la plantilla', () => {
    const porCarga: InventoryEntry = {
      ...entry,
      passives: [{ statId: 'atk_', values: [12, 24, 36, 48, 60], porCarga: true }],
    };
    expect(entryPassives(porCarga, 1, [], 'weapon_stacks')).toEqual([
      { cond: 'weapon_stacks', porCarga: true, statId: 'atk_', value: 12 },
    ]);
  });

  it('sin contexto de cargas la pasiva queda como hoy', () => {
    const porCarga: InventoryEntry = {
      ...entry,
      passives: [{ statId: 'atk_', values: [12], porCarga: true }],
    };
    expect(entryPassives(porCarga, 1)).toEqual([{ porCarga: true, statId: 'atk_', value: 12 }]);
  });
});

describe('listEntries', () => {
  it('ordena por nombre', () => {
    expect(listEntries(catalog).map((item) => item.name)).toEqual(['Star Blade', 'Zeta']);
  });
});

describe('entryStats', () => {
  it('aplica curva, porcentaje, valor fijo y ascension', () => {
    expect(entryStats(entry, catalog.curves, 10, 1, rules)).toEqual({
      power: 20,
      haste: 10,
      armor: 7,
      focus: 25,
    });
  });

  it('usa el escalon de ascension de las reglas si no se indica', () => {
    expect(entryStats(entry, catalog.curves, 10, undefined, rules)).toMatchObject({
      focus: 25,
    });
  });

  it('devuelve vacio si la entrada no existe', () => {
    expect(entryStatsByKey(catalog, rules, 'nope', 10)).toEqual({});
  });
});

describe('entryItem', () => {
  it('crea la pieza con ranura, requisito y stats', () => {
    const item = entryItem(catalog, rules, 'star-blade', 10);

    expect(item).not.toBeNull();
    expect(item?.slot).toBe('slot-a');
    expect(item?.name).toBe('Star Blade · Lv. 10');
    expect(item?.rarity).toBe(5);
    expect(item?.requires).toEqual({ blade: 1 });
    expect(item?.stats.power).toBe(20);
  });

  it('respeta la ranura indicada', () => {
    expect(entryItem(catalog, rules, 'star-blade', 10, 'slot-b')?.slot).toBe('slot-b');
  });

  /**
   * La pieza guarda la clave, no solo el nombre.
   *
   * `name` es texto visible y se traduce; el icono y la ficha del catalogo se
   * resuelven por `key`. Una pieza sin clave depende del nombre para siempre.
   */
  it('guarda la clave del catalogo en la pieza', () => {
    expect(entryItem(catalog, rules, 'star-blade', 10)?.key).toBe('star-blade');
  });

  it('devuelve null si la entrada no existe', () => {
    expect(entryItem(catalog, rules, 'nope', 10)).toBeNull();
  });

  /**
   * El catalogo usa el nombre visible (`Star Blade`) y los formatos de
   * importacion usan el id del juego de origen (`StarBlade`). Comparar en crudo
   * descartaba 401 de 449 armas de un GOOD real —todas las espadas— y el
   * optimizador devolvia cero builds porque el slot `weapon` es obligatorio.
   */
  it('encuentra la entrada aunque el formato de origen no lleve espacios', () => {
    const item = entryItem(catalog, rules, 'StarBlade', 10);

    expect(item).not.toBeNull();
    /** Guarda la clave CANONICA del catalogo, no la que llego. */
    expect(item?.key).toBe('star-blade');
  });

  it('acepta la clave exacta antes que la normalizada', () => {
    expect(entryItem(catalog, rules, 'star-blade', 10)?.key).toBe('star-blade');
  });
});

describe('InventoryEntrySchema', () => {
  it('rechaza un stat sin value ni base', () => {
    const result = InventoryEntrySchema.safeParse({
      ...entry,
      stats: { power: {} },
    });

    expect(result.success).toBe(false);
  });
});

/**
 * LAS STATS SECUNDARIAS DE ARMA: `percent` lo decide el id de destino.
 *
 * POR QUE ESTAS PRUEBAS
 * ---------------------
 * El extractor marcaba `percent: true` en TODAS las stats secundarias
 * (`tools/extract-game-data.mjs`), y el motor multiplica por 100 cuando lo ve.
 * Vale para los ids que acaban en `_`, pero el EM es PLANO: la Espada de Hierro
 * Negro daba 3060 de EM en vez de 30,6, y el error tocaba a las 30 armas con EM.
 */
describe('armas: una stat plana no se multiplica por 100', () => {
  const catalogoArmas: InventoryCatalog = {
    kind: 'inventory',
    entries: [
      {
        key: 'iron-sword',
        name: 'Iron Sword',
        rarity: 3,
        type: 'weapon',
        slot: 'weapon',
        maxLevel: 90,
        stats: {
          weaponAtk: { base: 38.7413, curve: 'GROW_CURVE_ATTACK_101' },
          /** Plana: sin `percent`. 30.6 de EM es 30.6, no 3060. */
          eleMas: { base: 30.6, curve: 'GROW_CURVE_CRITICAL_101' },
        },
        requires: {},
      },
      {
        key: 'atk-sword',
        name: 'Atk Sword',
        rarity: 3,
        type: 'weapon',
        slot: 'weapon',
        maxLevel: 90,
        stats: {
          weaponAtk: { base: 38.7413, curve: 'GROW_CURVE_ATTACK_101' },
          /** Porcentual: con `percent`, 0.0766 es 7.66 %. */
          atk_: { base: 0.0766, curve: 'GROW_CURVE_CRITICAL_101', percent: true },
        },
        requires: {},
      },
    ],
    /** La tabla real de ambr, recortada: nivel 1 -> 1, nivel 90 -> 4.594. */
    curves: {
      '1': { GROW_CURVE_ATTACK_101: 1, GROW_CURVE_CRITICAL_101: 1 },
      '90': { GROW_CURVE_ATTACK_101: 7.346, GROW_CURVE_CRITICAL_101: 4.594 },
    },
  };

  const reglasArmas = InventoryRulesSchema.parse({
    format: 'good',
    weaponSlot: 'weapon',
    rarities: [1, 2, 3, 4, 5],
    artifactLevelRange: { min: 0, max: 20 },
    itemLevelRange: { min: 0, max: 99 },
    ascensionLevels: [20, 40, 50, 60, 70, 80],
  });

  it('el EM se queda en 30,6 y no en 3060', () => {
    const s = entryStatsByKey(catalogoArmas, reglasArmas, 'iron-sword', 1);
    expect(s.eleMas, `eleMas ${s.eleMas}`).toBeCloseTo(30.6, 1);
  });

  it('el EM a nivel 90 sigue la curva y no lleva ascension', () => {
    /** El juego: 30.6 x 4.594 = 140.6. Ninguna arma con EM tiene ascension de EM. */
    const s = entryStatsByKey(catalogoArmas, reglasArmas, 'iron-sword', 90);
    expect(s.eleMas, `eleMas ${s.eleMas}`).toBeCloseTo(140.6, 1);
  });

  it('el %ATK si se multiplica por 100: 0,0766 -> 7,7', () => {
    /**
     * El motor redondea a UN decimal, asi que 7.66 se publica como 7.7. Es a
     * proposito: GOOD guarda un decimal y el juego muestra uno.
     */
    const s = entryStatsByKey(catalogoArmas, reglasArmas, 'atk-sword', 1);
    expect(s.atk_, `atk_ ${s.atk_}`).toBeCloseTo(7.7, 1);
  });

  it('y el ATK del arma usa la tabla, no una recta', () => {
    /** 38.7413 x 7.346 = 284.6, el ATK de un arma de 3* a nivel 90. */
    const s = entryStatsByKey(catalogoArmas, reglasArmas, 'iron-sword', 90);
    expect(s.weaponAtk, `weaponAtk ${s.weaponAtk}`).toBeCloseTo(284.6, 0);
  });
});

/**
 * ARTEFACTOS: los techos por stat, contra los del juego.
 *
 * El motor interpola entre los 21 puntos de la tabla de 5* (niveles 0..20), asi
 * que un techo mal puesto se ve en el valor final.
 */
describe('artefactos: techos de 5 estrellas', () => {
  const techos: Array<[string, number]> = [
    ['hp', 4780],
    ['atk', 311],
    ['hp_', 46.6],
    ['atk_', 46.6],
    ['def_', 58.3],
    ['critRate_', 31.1],
    ['critDMG_', 62.2],
    ['eleMas', 186.5],
    ['enerRech_', 51.8],
  ];

  const reglasArtefacto = InventoryRulesSchema.parse({
    format: 'good',
    weaponSlot: 'weapon',
    rarities: [1, 2, 3, 4, 5],
    artifactLevelRange: { min: 0, max: 20 },
    itemLevelRange: { min: 0, max: 99 },
    ascensionLevels: [20, 40, 50, 60, 70, 80],
    mainStats: Object.fromEntries(techos.map(([stat, techo]) => [stat, { '5': [[0, 0], [20, techo]] }])),
  });

  for (const [stat, techo] of techos) {
    it(`${stat} llega a ${techo} al nivel 20`, () => {
      const v = mainStatValue(reglasArtefacto, stat, 5, 20);
      expect(v, `${stat} = ${v}`).toBeCloseTo(techo, 1);
    });
  }

  it('un nivel fuera del rango de la rareza se recorta al tope', () => {
    /**
     * Un artefacto de 1* llega a nivel 4, no a 20. Pedir 20 no inventa un valor:
     * devuelve el del tope. El importador deberia rechazarlo (deuda declarada en
     * docs/escalado-armas-artefactos.md), pero el calculo al menos no dispara.
     */
    const reglas = InventoryRulesSchema.parse({
      ...reglasArtefacto,
      mainStats: { hp: { '1': [[0, 129], [4, 324]] } },
    });
    expect(mainStatValue(reglas, 'hp', 1, 4)).toBe(324);
    expect(mainStatValue(reglas, 'hp', 1, 20), 'recorta al tope').toBe(324);
  });
});
