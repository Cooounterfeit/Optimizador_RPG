import { describe, expect, it } from 'vitest';

import type { SetTier } from '@zenith/shared-types';

import { tiersFrom, tierToDraft } from './SetsEditor';

/**
 * El ida y vuelta del editor de conjuntos
 * ======================================
 * Un Maestro declara un conjunto que enciende un interruptor del contexto, y
 * tiene que poder volver a abrirlo y verlo igual. `tiersFrom` (borrador -> dato)
 * y `tierToDraft` (dato -> borrador) son la pareja que lo hace.
 *
 * Se prueban aqui y no a traves del componente porque aqui vive el riesgo: un
 * condicional mal escrito se pierde al guardar y el conjunto deja de cambiar la
 * formula sin que nada avise.
 */

const borrador = (over: Partial<Parameters<typeof tiersFrom>[0]> = {}) =>
  ({
    name: 'Set',
    tiers: [{ pieces: 2, label: '', effects: [], context: [] }],
    ...over,
  }) as Parameters<typeof tiersFrom>[0];

describe('borrador -> dato', () => {
  it('un escalon sin nada da un efecto vacio y ninguna clave de contexto', () => {
    const [tier] = tiersFrom(borrador());
    expect(tier).toEqual({ pieces: 2, label: '2 pieces', effects: {} });
    // Sin interruptores no se escribe `context`: el dato queda igual que antes
    // de que esta funcion existiera.
    expect('context' in tier).toBe(false);
  });

  it('un interruptor encendido se guarda como 1', () => {
    const [tier] = tiersFrom(
      borrador({
        tiers: [
          {
            pieces: 4,
            label: 'Shifter',
            effects: [],
            context: [{ key: 'critHeals', on: true }],
          },
        ],
      }),
    );
    expect(tier.context).toEqual({ critHeals: 1 });
  });

  it('un interruptor apagado NO se guarda', () => {
    // Apagado es el estado por defecto del condicional: escribirlo seria ruido
    // en el dato y haria creer que el escalon lo toca cuando no lo hace.
    const [tier] = tiersFrom(
      borrador({
        tiers: [
          { pieces: 4, label: '', effects: [], context: [{ key: 'critHeals', on: false }] },
        ],
      }),
    );
    expect('context' in tier).toBe(false);
  });

  it('una clave vacia no se guarda', () => {
    const [tier] = tiersFrom(
      borrador({
        tiers: [{ pieces: 4, label: '', effects: [], context: [{ key: '', on: true }] }],
      }),
    );
    expect('context' in tier).toBe(false);
  });

  it('efectos y contexto conviven en el mismo escalon', () => {
    // El caso que importa: un conjunto que SUMA stats y ADEMAS cambia la
    // formula. Son dos mecanismos distintos y no se pisan.
    const [tier] = tiersFrom(
      borrador({
        tiers: [
          {
            pieces: 4,
            label: 'Both',
            effects: [{ statId: 'atk', value: '20' }],
            context: [{ key: 'critHeals', on: true }],
          },
        ],
      }),
    );
    expect(tier.effects).toEqual({ atk: 20 });
    expect(tier.context).toEqual({ critHeals: 1 });
  });

  it('los escalones quedan ordenados por piezas', () => {
    const tiers = tiersFrom(
      borrador({
        tiers: [
          { pieces: 4, label: 'four', effects: [], context: [] },
          { pieces: 2, label: 'two', effects: [], context: [] },
        ],
      }),
    );
    expect(tiers.map((t) => t.pieces)).toEqual([2, 4]);
  });
});

describe('dato -> borrador', () => {
  it('un escalon sin contexto no inventa entradas', () => {
    const draft = tierToDraft({ pieces: 2, label: 'Two', effects: {} });
    expect(draft.context).toEqual([]);
  });

  it('el contexto se convierte en interruptores', () => {
    const draft = tierToDraft({
      pieces: 4,
      label: 'Four',
      effects: {},
      context: { critHeals: 1 },
    } as SetTier);
    expect(draft.context).toEqual([{ key: 'critHeals', on: true }]);
  });

  it('ida y vuelta: el contexto sobrevive', () => {
    const dato: SetTier = {
      pieces: 4,
      label: 'Shifter',
      effects: { atk: 20 },
      context: { critHeals: 1 },
    } as SetTier;
    const [vuelta] = tiersFrom({ name: 'S', tiers: [tierToDraft(dato)] });
    expect(vuelta).toEqual(dato);
  });

  it('cada escalon lleva SU contexto: dos escalones no se pisan', () => {
    /**
     * El motor trata cada escalon con contexto como un estado distinto (2
     * piezas -> `small`, 4 -> `big`), y el editor es por-escalon, asi que esto
     * sale bien por construccion. Se comprueba igualmente porque fundir los dos
     * fue justo el fallo que hubo que arreglar en el motor.
     */
    const draft = {
      name: 'Ladder',
      tiers: [
        { pieces: 2, label: 'two', effects: [], context: [{ key: 'small', on: true }] },
        { pieces: 4, label: 'four', effects: [], context: [{ key: 'big', on: true }] },
      ],
    } as Parameters<typeof tiersFrom>[0];

    const tiers = tiersFrom(draft);
    expect(tiers.map((t) => t.context)).toEqual([{ small: 1 }, { big: 1 }]);
    // Y al reabrirlo cada uno muestra solo su interruptor.
    expect(tiers.map((t) => tierToDraft(t).context)).toEqual([
      [{ key: 'small', on: true }],
      [{ key: 'big', on: true }],
    ]);
  });
});
