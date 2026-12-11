import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { compileSimple, teamContext } from './team.js';

/**
 * Equipos con buffs de aliado (fase 11)
 * =====================================
 * Lo que se fija aqui:
 *
 *  - un aliado aporta el valor de SU build, no de la del receptor;
 *  - `others` excluye al que emite el buff, `team` no;
 *  - los buffs no acumulables toman el maximo, no se suman;
 *  - un aliado sin build no aporta y se avisa;
 *  - una formula del buff no puede ejecutar codigo arbitrario.
 */

const plantilla = (extra: Partial<GameTemplate> = {}): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 't',
    name: 'T',
    description: '',
    stats: [
      { id: 'atk', name: 'ATK', unit: 'flat' },
      { id: 'hp', name: 'HP', unit: 'flat' },
    ],
    slots: [{ id: 'weapon', name: 'Arma' }],
    sets: [],
    derived: [
      { id: 'totalHp', name: 'HP total', formula: 'base_hp + hp' },
      { id: 'totalAtk', name: 'ATK total', formula: 'base_atk + atk' },
    ],
    objectives: [
      { id: 'o', name: 'O', description: '', kind: 'linear', formula: 'totalAtk' },
    ],
    baseProfiles: [
      { id: 'main', name: 'Main', base: { atk: 0, hp: 100 } },
      { id: 'zhongli', name: 'Zhongli', base: { atk: 0, hp: 30000 } },
      { id: 'bennett', name: 'Bennett', base: { atk: 0, hp: 10000 } },
    ],
    constrainableStats: [],
    team: { maxSize: 3, stacking: 'max' },
    allies: [
      {
        profileId: 'zhongli',
        buffs: [
          { id: 'shield', label: 'Escudo', target: 'team', formula: '0.24 * totalHp', stack: 'max' },
          { id: 'atk_bonus', label: 'ATK', target: 'others', formula: '0.5 * totalAtk', stack: 'max' },
        ],
      },
    ],
    ...extra,
  }) as unknown as GameTemplate;

const pieza = (id: string, hp: number): Item =>
  ({
    id,
    slot: 'weapon',
    setId: null,
    name: id,
    level: 1,
    stats: { hp },
  }) as Item;

const builds = {
  zhongli: { weapon: 'zeta' },
};

describe('compileSimple', () => {
  it('evalua aritmetica con variables', () => {
    const vars = new Map([['totalHp', 30000]]);
    expect(compileSimple('0.24 * totalHp', vars)).toBeCloseTo(7200, 6);
    expect(compileSimple('(1 + 2) * 3', new Map())).toBe(9);
    expect(compileSimple('-5 + 10', new Map())).toBe(5);
  });

  it('respeta los parentesis y la precedencia', () => {
    expect(compileSimple('2 + 3 * 4', new Map())).toBe(14);
    expect(compileSimple('(2 + 3) * 4', new Map())).toBe(20);
  });

  it('rechaza una variable desconocida', () => {
    expect(() => compileSimple('0.24 * noExiste', new Map())).toThrow(/desconocida/);
  });

  it('rechaza llamadas a funciones y texto arbitrario', () => {
    // Esto es lo que impide ejecutar codigo de una plantilla ajena.
    expect(() => compileSimple('alert(1)', new Map())).toThrow();
    expect(() => compileSimple('globalThis.x', new Map())).toThrow();
    expect(() => compileSimple('[]', new Map())).toThrow();
  });

  it('rechaza division por cero', () => {
    expect(() => compileSimple('1 / 0', new Map())).toThrow(/division/);
  });
});

describe('teamContext', () => {
  it('el aliado aporta el valor de SU build', () => {
    /**
     * `totalHp = base_hp + hp`, y el perfil de Zhongli tiene 30000 de base. La
     * pieza aporta 0 para que el total sea el del perfil y la cuenta se lea.
     */
    const items = [pieza('zeta', 0)];
    const { context, aportes } = teamContext(plantilla(), items, builds, 'o');

    // 24 % de 30000 = 7200
    expect(context['party_all_shield']).toBeCloseTo(7200, 6);
    expect(aportes[0].buffs.some((b) => b.id === 'shield')).toBe(true);
  });

  it('`others` y `team` producen prefijos distintos', () => {
    const items = [pieza('zeta', 0)];
    const { context } = teamContext(plantilla(), items, builds, 'o');

    expect(context['party_all_shield']).toBeDefined();
    expect(context['party_others_atk_bonus']).toBeDefined();
    // Un buff `others` NO debe aparecer como `team`.
    expect(context['party_all_atk_bonus']).toBeUndefined();
  });

  /**
   * Un buff que usa un ratio del contexto (`ctx_*`) tiene que poder evaluarse.
   *
   * Antes de esto, `vars` solo llevaba `finalStats`, `derivedStats` y `base_*`:
   * la formula fallaba con `variable desconocida "ctx_..."` y el buff valia 0 EN
   * SILENCIO. Se midio con Bennett y Mona: aportaban nada mientras la interfaz
   * decia que estaban puestos, y solo sumaba el que llevaba una constante.
   */
  it('un buff puede leer una variable de contexto', () => {
    const t = plantilla({
      context: {
        values: { ratio: { label: 'ratio', default: 0.5 } },
        conditionals: {},
      },
      allies: [
        {
          profileId: 'zhongli',
          buffs: [
            { id: 'por_ratio', label: 'x', target: 'team', formula: 'ctx_ratio * 100', stack: 'max' },
          ],
        },
      ],
    });
    const { context, avisos } = teamContext(t, [pieza('zeta', 0)], builds, 'o');

    expect(avisos).toEqual([]);
    expect(context['party_all_por_ratio']).toBeCloseTo(50, 6);
  });

  /**
   * El id del buff se usa TAL CUAL al prefijar, asi que una declaracion del
   * contexto tiene que escribirse con la misma forma.
   *
   * `allyResShred` + `others` produce `party_others_allyResShred`; la plantilla
   * declaraba `party_others_ally_res`, que no coincide, y el valor se perdia.
   */
  it('la clave declarada coincide con la que genera, mayusculas incluidas', () => {
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [
            { id: 'allyResShred', label: 'x', target: 'others', formula: '15', stack: 'max' },
          ],
        },
      ],
    });
    const { context, template } = teamContext(t, [pieza('zeta', 0)], builds, 'o');

    const generada = 'party_others_allyResShred';
    expect(context[generada]).toBe(15);
    /** Y queda declarada en el contexto, para que una formula pueda compilar. */
    expect(template.context?.values?.[generada]).toBeDefined();
  });

  /**
   * El buff usa el `base_*` del aliado a SU nivel, no el del nivel 1.
   *
   * Se midio: Bennett daba 16.15 en vez de 192.70, doce veces menos. El numero
   * era plausible y nadie lo veia.
   */
  it('el aliado aporta con su base al nivel maximo, no al nivel 1', () => {
    const t = plantilla({
      leveling: {
        levelKey: 'level',
        max: 90,
        growth: { atk: 'base_atk * base_curve_atk / 89' },
      } as never,
      allies: [
        {
          profileId: 'bennett',
          buffs: [{ id: 'atk', label: 'x', target: 'team', formula: 'base_atk', stack: 'max' }],
        },
      ],
    });
    /** 10 al nivel 1 con curva 8.9 -> al 90 crece. */
    t.baseProfiles = [
      { id: 'main', name: 'Main', base: { atk: 1, hp: 100, level: 1, curve_atk: 8.9 } },
      { id: 'bennett', name: 'Bennett', base: { atk: 10, hp: 100, level: 1, curve_atk: 8.9 } },
    ] as never;
    t.derived = [{ id: 'totalAtk', name: 'ATK', formula: 'base_atk + atk' }] as never;
    t.objectives = [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'totalAtk' }] as never;
    t.slots = [{ id: 'weapon', name: 'Weapon' }] as never;

    const { context } = teamContext(t, [pieza('zeta', 0)], { bennett: { weapon: 'zeta' } }, 'o');

    /** Al nivel 90 el ATK base es mucho mayor que 10. */
    expect(context['party_all_atk']).toBeGreaterThan(10);
  });

  it('un buff `self` no viaja al contexto del receptor', () => {
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [{ id: 'propio', label: 'Propio', target: 'self', formula: '10', stack: 'sum' }],
        },
      ],
    } as never);
    const { context } = teamContext(t, [pieza('zeta', 30000)], builds, 'o');

    expect(Object.keys(context).filter((k) => k.includes('propio'))).toHaveLength(0);
  });

  it('los buffs no acumulables toman el MAXIMO, no la suma', () => {
    /**
     * Es la regla del escudo: dos aliados con escudo no suman, gana el mas
     * fuerte. Con `max`, 7200 y 2400 dan 7200 y no 9600.
     */
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [{ id: 'shield', label: 'E', target: 'team', formula: '0.24 * totalHp', stack: 'max' }],
        },
        {
          profileId: 'bennett',
          buffs: [{ id: 'shield', label: 'E', target: 'team', formula: '0.24 * totalHp', stack: 'max' }],
        },
      ],
    } as never);
    const items = [pieza('zeta', 0)];
    const { context } = teamContext(t, items, { zhongli: { weapon: 'zeta' }, bennett: { weapon: 'zeta' } }, 'o');

    // Zhongli da 7200 y Bennett 2400 (su HP base es 10000); con max queda 7200.
    expect(context['party_all_shield']).toBeCloseTo(7200, 6);
  });

  it('los buffs acumulables se suman', () => {
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [{ id: 'flat', label: 'A', target: 'team', formula: '100', stack: 'sum' }],
        },
        {
          profileId: 'bennett',
          buffs: [{ id: 'flat', label: 'A', target: 'team', formula: '250', stack: 'sum' }],
        },
      ],
    } as never);
    const { context } = teamContext(t, [pieza('zeta', 0)], { zhongli: { weapon: 'zeta' }, bennett: { weapon: 'zeta' } }, 'o');

    expect(context['party_all_flat']).toBeCloseTo(350, 6);
  });

  it('un aliado sin build no aporta y se avisa', () => {
    const { context, avisos } = teamContext(plantilla(), [pieza('zeta', 30000)], {}, 'o');

    expect(Object.keys(context)).toHaveLength(0);
    expect(avisos.some((a) => /sin build/.test(a))).toBe(true);
  });

  it('respeta maxSize: los aliados de mas se ignoran', () => {
    const t = plantilla({
      team: { maxSize: 1, stacking: 'max' },
      allies: [
        {
          profileId: 'zhongli',
          buffs: [{ id: 'a', label: 'A', target: 'team', formula: '1', stack: 'sum' }],
        },
        {
          profileId: 'bennett',
          buffs: [{ id: 'b', label: 'B', target: 'team', formula: '2', stack: 'sum' }],
        },
      ],
    } as never);
    const { context } = teamContext(t, [pieza('zeta', 1)], { zhongli: { weapon: 'zeta' }, bennett: { weapon: 'zeta' } }, 'o');

    expect(context['party_all_a']).toBeDefined();
    expect(context['party_all_b']).toBeUndefined();
  });

  it('un buff puede usar las variables base_* del aliado', () => {
    /**
     * Un buff real del juego es "56 % del ATK BASE de Bennett", no del total.
     * Sin las variables `base_*` en el mapa, la formula falla con "variable
     * desconocida" y el buff vale 0 EN SILENCIO. Fue el fallo de Bennett.
     */
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [
            { id: 'base_buff', label: 'B', target: 'team', formula: 'min(0.56 * base_hp, 674)', stack: 'max' },
          ],
        },
      ],
    } as never);
    const { context, avisos } = teamContext(t, [pieza('zeta', 0)], { zhongli: { weapon: 'zeta' } }, 'o');

    expect(avisos.some((a) => /desconocida/.test(a))).toBe(false);
    // Zhongli tiene 30000 de HP base: 56 % da 16800, y el tope `min` lo deja en 674.
    expect(context['party_all_base_buff']).toBe(674);
  });

  it('un buff cuyo valor es 0 aparece igual en el contexto', () => {
    // El valor existe aunque sea 0: es distinto de "el buff fallo".
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [{ id: 'cero', label: 'C', target: 'team', formula: 'base_hp * 0', stack: 'max' }],
        },
      ],
    } as never);
    const { context, avisos } = teamContext(t, [pieza('zeta', 0)], { zhongli: { weapon: 'zeta' } }, 'o');

    expect(avisos.some((a) => /desconocida/.test(a))).toBe(false);
    expect(context['party_all_cero']).toBe(0);
  });

  it('un buff `others` y uno `team` con el mismo id no se pisan', () => {
    /**
     * El prefijo separa los destinos: `party_all_x` y `party_others_x` son
     * variables distintas, y un aliado puede dar el mismo nombre a dos publicos.
     */
    const t = plantilla({
      allies: [
        {
          profileId: 'zhongli',
          buffs: [
            { id: 'x', label: 'X', target: 'team', formula: '10', stack: 'max' },
            { id: 'x', label: 'X', target: 'others', formula: '20', stack: 'max' },
          ],
        },
      ],
    } as never);
    const { context } = teamContext(t, [pieza('zeta', 0)], { zhongli: { weapon: 'zeta' } }, 'o');

    expect(context['party_all_x']).toBe(10);
    expect(context['party_others_x']).toBe(20);
  });
});
