import { describe, expect, it } from 'vitest';

import {
  GameTemplateSchema,
  physicalElementOf,
  statDeEscalado,
  talentLevelKeysOf,
} from './game-template.js';
import { ItemSchema } from './item.js';

const minimalTemplate = () => ({
  schemaVersion: '0.1',
  gameId: 'demo',
  name: 'Demo',
  description: 'Plantilla minima',
  stats: [{ id: 'atk', name: 'Ataque', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Arma' }],
  sets: [],
  derived: [],
  objectives: [
    {
      id: 'dano',
      name: 'Dano',
      description: 'Dano total',
      kind: 'linear',
      formula: 'atk',
    },
  ],
  baseProfiles: [{ id: 'base', name: 'Base', base: { atk: 10 } }],
  constrainableStats: ['atk'],
});

describe('GameTemplateSchema', () => {
  it('acepta una plantilla minima valida', () => {
    expect(GameTemplateSchema.safeParse(minimalTemplate()).success).toBe(true);
  });

  it('rechaza stats como objeto e indica la ruta', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      stats: { atk: { id: 'atk', name: 'Ataque', unit: 'flat' } },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.join('.') === 'stats')).toBe(true);
    }
  });

  it('rechaza un objetivo sin formula', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      objectives: [
        {
          id: 'dano',
          name: 'Dano',
          description: 'Dano total',
          kind: 'linear',
        },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'objectives')).toBe(true);
    }
  });

  it('no rompe cuando faltan los campos opcionales', () => {
    const parsed = GameTemplateSchema.parse(minimalTemplate());

    expect(parsed.selfTests).toBeUndefined();
    expect(parsed.skillTrees).toBeUndefined();
    expect(parsed.leveling).toBeUndefined();
    expect(parsed.budgets).toBeUndefined();
  });

  it('acepta assets y extensions sin interpretar el genero', () => {
    const parsed = GameTemplateSchema.parse({
      ...minimalTemplate(),
      assets: {
        sources: ['https://example.test/icons/', 'https://cdn.test/icons/'],
        characters: { base: 'base.png' },
        rarity: { characters: { base: 5 } },
      },
      extensions: { inventory: { kind: 'inventory', catalogUrl: '/catalog.json' } },
    });

    expect(parsed.assets?.sources).toHaveLength(2);
    expect(parsed.assets?.characters?.base).toBe('base.png');
    expect(parsed.extensions?.inventory).toEqual({
      kind: 'inventory',
      catalogUrl: '/catalog.json',
    });
  });

  it('rechaza assets con rutas que no son texto', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      assets: { characters: { base: 5 } },
    });

    expect(result.success).toBe(false);
  });

  it('acepta una calculadora declarada por el juego', () => {
    const parsed = GameTemplateSchema.parse({
      ...minimalTemplate(),
      damageCalculator: {
        title: 'Dano por golpe',
        fields: [{ id: 'ataque', label: 'Ataque', default: 0, min: 0 }],
        outputs: [{ id: 'golpe', label: 'Golpe', formula: 'max(0, ataque)' }],
      },
    });

    expect(parsed.damageCalculator?.outputs[0].formula).toBe('max(0, ataque)');
  });

  it('rechaza ids repetidos en la calculadora', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      damageCalculator: {
        title: 'Dano',
        fields: [
          { id: 'ataque', label: 'Ataque' },
          { id: 'ataque', label: 'Otro ataque' },
        ],
        outputs: [{ id: 'golpe', label: 'Golpe', formula: 'ataque' }],
      },
    });

    expect(result.success).toBe(false);
  });

  it('rechaza un valor por defecto fuera de los limites', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      damageCalculator: {
        title: 'Dano',
        fields: [{ id: 'ataque', label: 'Ataque', default: 150, max: 100 }],
        outputs: [{ id: 'golpe', label: 'Golpe', formula: 'ataque' }],
      },
    });

    expect(result.success).toBe(false);
  });
});

/**
 * EL CONTRATO NO CIERRA LISTAS DE UN JUEGO CONCRETO.
 *
 * Tres campos tenian el vocabulario de un juego dentro del esquema: los cuatro
 * stats de escalado, las tres claves de nivel de talento y el elemento de los
 * golpes no elementales. Un juego con otros nombres no podia declararlos.
 */
describe('GameTemplateSchema: los datos que aporta el juego', () => {
  it('acepta cualquier stat de escalado, no solo los cuatro de siempre', () => {
    const parsed = GameTemplateSchema.parse({
      ...minimalTemplate(),
      statScaling: { base: { normal: 'fuerza', burst: 'totalHp' } },
    });
    expect(parsed.statScaling?.base?.normal).toBe('fuerza');
  });

  it('el escalado sigue exigiendo un nombre', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      statScaling: { base: { normal: '' } },
    });
    expect(result.success).toBe(false);
  });

  /** Las dos formas del dano plano: la vieja (`hpScalePct`) y la nueva. */
  it('acepta un `flatDamage` con `hpScalePct` y con `scaleStat` + `scalePct`', () => {
    const vieja = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      declaradas: { base: [{ id: 'a4', name: 'A4', effects: [{ kind: 'flatDamage', hpScalePct: 0.0139 }] }] },
    });
    expect(vieja.success).toBe(true);

    const nueva = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      declaradas: {
        base: [
          {
            id: 'a4',
            name: 'A4',
            effects: [{ kind: 'flatDamage', scaleStat: 'vidaMax', scalePct: 0.0139 }],
          },
        ],
      },
    });
    expect(nueva.success).toBe(true);
  });

  it('rechaza un `flatDamage` sin ninguna de las dos formas', () => {
    const result = GameTemplateSchema.safeParse({
      ...minimalTemplate(),
      declaradas: { base: [{ id: 'a4', name: 'A4', effects: [{ kind: 'flatDamage' }] }] },
    });
    expect(result.success).toBe(false);
  });

  it('acepta las claves del jugador y el elemento no elemental declarados', () => {
    const parsed = GameTemplateSchema.parse({
      ...minimalTemplate(),
      talentVars: {
        dataset: 'talents',
        levelContext: 'nivel',
        abilities: ['golpe'],
        prefix: 't',
        physicalElement: 'fisico',
        talentLevelKeys: ['nivel_golpe'],
      },
    });
    expect(physicalElementOf(parsed.talentVars)).toBe('fisico');
    expect(talentLevelKeysOf(parsed.talentVars)).toEqual(['nivel_golpe']);
  });

  /** Sin declararlos, los defectos de las plantillas publicadas. */
  it('sin declararlos, los valores de siempre', () => {
    expect(physicalElementOf(undefined)).toBe('physical');
    expect(talentLevelKeysOf(undefined)).toEqual(['talent_auto', 'talent_skill', 'talent_burst']);
  });

  /**
   * Los cuatro nombres de escalado siguen significando lo mismo: se traducen a su
   * total. Cualquier otro id se usa tal cual, que es lo que el autor declaro.
   */
  it('`statDeEscalado` traduce los cuatro de siempre y deja el resto igual', () => {
    expect(statDeEscalado('atk')).toBe('totalAtk');
    expect(statDeEscalado('hp')).toBe('totalHp');
    expect(statDeEscalado('def')).toBe('totalDef');
    expect(statDeEscalado('em')).toBe('emTotal');
    expect(statDeEscalado('totalHp')).toBe('totalHp');
    expect(statDeEscalado('fuerza')).toBe('fuerza');
  });
});

describe('ItemSchema', () => {
  it('rechaza un item con stats como texto', () => {
    const result = ItemSchema.safeParse({
      id: 'i1',
      slot: 'weapon',
      setId: null,
      name: 'Espada',
      stats: '10',
    });

    expect(result.success).toBe(false);
  });
});
