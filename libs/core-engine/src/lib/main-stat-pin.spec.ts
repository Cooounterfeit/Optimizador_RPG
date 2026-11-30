import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item, SolveRequest } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * Principal fijado por ranura
 * ===========================
 * Es la decision mas comun al optimizar: "quiero un goblet de dano de ese tipo",
 * "una corona de critico". Sin esto el motor exploraba piezas con CUALQUIER
 * principal y el jugador tenia que descartar el podio a mano.
 *
 * Lo que se fija aqui:
 *
 *  - solo entran las piezas cuyo principal coincide;
 *  - una pieza SIN principal declarado queda fuera, en vez de colarse;
 *  - el espacio de busqueda BAJA de verdad (no es un filtro del podio);
 *  - fijar un principal peor da una puntuacion menor, que es la prueba de que
 *    el pin se respeta y no se ignora en silencio.
 */

const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'pin',
  name: 'Pin',
  description: '',
  stats: [
    { id: 'atk', name: 'ATK', unit: 'flat' },
    { id: 'critRate', name: 'Crit Rate', unit: 'percent' },
    { id: 'critDMG', name: 'Crit DMG', unit: 'percent' },
  ],
  slots: [
    { id: 'crown', name: 'Crown' },
    { id: 'cup', name: 'Cup' },
  ],
  sets: [],
  derived: [],
  objectives: [
    {
      id: 'score',
      name: 'Score',
      description: '',
      kind: 'linear',
      formula: 'atk + critRate + critDMG',
    },
  ],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
  constrainableStats: [],
});

/**
 * Coronas: la de critico es MEJOR para este objetivo que la de ataque.
 *
 * Los numeros estan elegidos para que la conclusion sea inequivoca: con el
 * principal de critico se puntua mas que con el de ataque, asi que fijar el
 * principal cambia la puntuacion. En la primera version `crown-atk` daba 200 de
 * atk y `crown-crit` 131 en total, y el "principal peor" puntuaba MAS: el
 * fixture no modelaba lo que el test decia comprobar.
 */
const piezas = (): Item[] => [
  // 150 de critico frente a 120 de ataque: la de critico gana.
  { id: 'crown-crit', slot: 'crown', setId: null, name: 'Crown crit', mainStatKey: 'critRate', stats: { critRate: 150 } } as Item,
  { id: 'crown-atk', slot: 'crown', setId: null, name: 'Crown atk', mainStatKey: 'atk', stats: { atk: 120 } } as Item,
  { id: 'crown-nokey', slot: 'crown', setId: null, name: 'Crown sin principal', stats: { atk: 50 } } as Item,
  { id: 'cup-crit', slot: 'cup', setId: null, name: 'Cup crit', mainStatKey: 'critDMG', stats: { critDMG: 60 } } as Item,
  { id: 'cup-atk', slot: 'cup', setId: null, name: 'Cup atk', mainStatKey: 'atk', stats: { atk: 15 } } as Item,
];

const pedir = (extra: Partial<SolveRequest> = {}): SolveRequest =>
  ({
    template: plantilla(),
    items: piezas(),
    profileId: 'hero',
    objectiveId: 'score',
    constraints: [],
    topN: 3,
    ...extra,
  }) as SolveRequest;

describe('mainStatPin', () => {
  it('sin pin, el podio mezcla principales', () => {
    const r = solve(pedir());
    const usados = r.builds.flatMap((b) => b.itemIds);
    expect(usados).toContain('crown-atk');
  });

  it('con pin, solo entran las piezas de ese principal', () => {
    const r = solve(pedir({ mainStatPin: { crown: 'critRate' } }));

    for (const build of r.builds) {
      const corona = build.itemIds.find((id) => id.startsWith('crown'));
      expect(corona).toBe('crown-crit');
    }
  });

  it('una pieza SIN principal declarado no se cuela', () => {
    /**
     * `crown-nokey` no declara `mainStatKey`. Pedir un principal y recibir una
     * pieza que no declara ninguno seria justo el error que esto evita.
     */
    const r = solve(pedir({ mainStatPin: { crown: 'critRate' } }));
    expect(r.builds.flatMap((b) => b.itemIds)).not.toContain('crown-nokey');
  });

  it('el pin recorta el espacio de busqueda, no solo el podio', () => {
    /**
     * La prueba de que filtra ANTES de explorar: con el pin, `candidatesPerSlot`
     * de la corona baja. Mirar `searchSpace` no servia: con un inventario tan
     * pequeno la dominancia ya lo deja en 1 en los dos casos, y el test no
     * distinguiria nada. `candidatesPerSlot` cuenta las piezas que de verdad
     * llegan al arbol.
     */
    const libre = solve(pedir());
    const pinada = solve(pedir({ mainStatPin: { crown: 'critRate' } }));

    const coronas = (r: typeof libre) =>
      r.stats.candidatesPerSlot?.find((c) => c.slotId === 'crown')?.after ?? 0;

    expect(coronas(libre)).toBeGreaterThan(coronas(pinada));
    // Solo `crown-crit` pasa el pin; `crown-nokey` tampoco, aunque no tenga clave.
    expect(coronas(pinada)).toBe(1);
  });

  it('fijar el principal peor baja la puntuacion', () => {
    // Si el pin se ignorara en silencio, la puntuacion seria la misma y el
    // jugador creeria haber pedido algo que no se aplico.
    const crit = solve(pedir({ mainStatPin: { crown: 'critRate' }, topN: 1 }));
    const atk = solve(pedir({ mainStatPin: { crown: 'atk' }, topN: 1 }));

    expect(atk.builds[0].score).toBeLessThan(crit.builds[0].score);
  });

  it('se puede fijar el principal de varias ranuras a la vez', () => {
    const r = solve(pedir({ mainStatPin: { crown: 'critRate', cup: 'critDMG' }, topN: 1 }));
    expect(r.builds[0].itemIds).toEqual(expect.arrayContaining(['crown-crit', 'cup-crit']));
  });

  it('un principal que no existe deja el podio vacio, no lo ignora', () => {
    /**
     * Devolver una build cualquiera seria peor que no devolver ninguna: el
     * jugador pediria algo imposible y la app diria "aqui esta".
     */
    const r = solve(pedir({ mainStatPin: { crown: 'no-existe' } }));
    expect(r.builds).toEqual([]);
  });

  it('un pin en una ranura que no existe no afecta a las demas', () => {
    const r = solve(pedir({ mainStatPin: { 'ranura-fantasma': 'atk' }, topN: 1 }));
    expect(r.builds.length).toBeGreaterThan(0);
  });

  it('el pin se respeta aunque la pieza este repartida entre hilos', () => {
    /**
     * `slotRestriction` es el reparto entre hilos y se aplica DESPUES del pin.
     * Si el pin se perdiera al partir, cada hilo exploraria principales que el
     * jugador descarto.
     */
    const r = solve(
      pedir({
        mainStatPin: { crown: 'critRate' },
        slotRestriction: { slotId: 'crown', ids: ['crown-crit', 'crown-atk'] },
      }),
    );
    for (const build of r.builds) {
      expect(build.itemIds.find((id) => id.startsWith('crown'))).toBe('crown-crit');
    }
  });
});
