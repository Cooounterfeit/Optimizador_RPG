import { afterEach, describe, expect, it } from 'vitest';

import { createDb, type ZenithDatabase } from './db.js';
import { createInventoryRepository } from './inventory.repo.js';

/**
 * Ida y vuelta del inventario
 * ===========================
 * El fallo que se cierra aqui: `toItem` enumeraba nueve campos a mano y perdia
 * `lock`, `mainStatKey`, `sourceSubstats`, `refinement`, `passives` y
 * `location` al leer. Se guardaban bien y se devolvian sin ellos, asi que:
 *
 *  - el candado no se quedaba puesto (se marcaba, se releia desmarcado);
 *  - exportar un GOOD devolvia piezas sin stat principal ni subestadisticas.
 *
 * Ahora se copia todo menos las columnas de tabla, y esta prueba lo fija.
 */

let n = 0;
const abiertas: ZenithDatabase[] = [];

const repo = () => {
  const db = createDb(`inv-roundtrip-${n++}`);
  abiertas.push(db);
  return createInventoryRepository(db);
};

afterEach(() => {
  for (const db of abiertas.splice(0)) db.close();
});

/** Una pieza con TODOS los campos de procedencia que GOOD trae. */
const completa = () => ({
  id: 'a1',
  slot: 'flower',
  setId: 'ember',
  name: 'Petal',
  rarity: 5,
  level: 20,
  stats: { hp_: 46.6, critRate_: 7.8 },
  mainStatKey: 'hp_',
  sourceSubstats: [
    { key: 'critRate_', value: 7.8 },
    { key: 'critDMG_', value: 14.1 },
  ],
  lock: true,
  location: 'Ganyu',
  totalRolls: 9,
  refinement: 3,
  passives: [{ statId: 'dmg_skill_', value: 24, cond: 'always' }],
  requires: { wt_bow: 1 },
  exclusiveGroup: 'ring',
});

describe('inventario: ida y vuelta', () => {
  it('conserva la procedencia al leer', async () => {
    const r = repo();
    await r.addItem(completa() as never, 'g1');
    const [leida] = await r.getAll('g1');

    expect(leida.lock).toBe(true);
    expect(leida.mainStatKey).toBe('hp_');
    expect(leida.sourceSubstats).toEqual(completa().sourceSubstats);
    expect(leida.location).toBe('Ganyu');
    expect(leida.totalRolls).toBe(9);
    expect(leida.refinement).toBe(3);
    expect(leida.passives).toEqual(completa().passives);
    expect(leida.requires).toEqual({ wt_bow: 1 });
    expect(leida.exclusiveGroup).toBe('ring');
  });

  it('no filtra las columnas de la tabla', async () => {
    const r = repo();
    await r.addItem(completa() as never, 'g1');
    const [leida] = await r.getAll('g1');
    // `gameId` y `updatedAt` son de la fila, no del objeto.
    expect((leida as unknown as { gameId?: string }).gameId).toBeUndefined();
    expect((leida as unknown as { updatedAt?: number }).updatedAt).toBeUndefined();
  });

  it('el candado se queda puesto al releer', async () => {
    // Es el sintoma que se veia: marcar el candado y volver a entrar sin el.
    const r = repo();
    await r.addItem({ ...completa(), lock: false } as never, 'g1');
    const [antes] = await r.getAll('g1');
    expect(antes.lock).toBe(false);

    await r.updateItem({ ...antes, lock: true }, 'g1');
    const [despues] = await r.getAll('g1');
    expect(despues.lock).toBe(true);
  });

  it('updateItem no pierde los campos que no se tocan', async () => {
    const r = repo();
    await r.addItem(completa() as never, 'g1');
    const [antes] = await r.getAll('g1');

    await r.updateItem({ ...antes, name: 'Renamed' }, 'g1');
    const [despues] = await r.getAll('g1');

    expect(despues.name).toBe('Renamed');
    expect(despues.mainStatKey).toBe('hp_');
    expect(despues.sourceSubstats).toEqual(completa().sourceSubstats);
    expect(despues.lock).toBe(true);
  });

  it('borra varias de una vez', async () => {
    const r = repo();
    await r.addMany(
      ['a', 'b', 'c'].map((id) => ({ id, slot: 'flower', setId: null, name: id, stats: {} })) as never,
      'g1',
    );
    await r.removeMany(['a', 'c']);
    const quedan = await r.getAll('g1');
    expect(quedan.map((i) => i.id)).toEqual(['b']);
  });
});
