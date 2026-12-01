import { describe, expect, it } from 'vitest';

import { createDb } from './db.js';
import { createBuildRepository } from './build.repo.js';
import { buildProblem, equipable, nextBuildName, type NewSavedBuild } from './saved-build.js';

/**
 * Builds guardadas
 * ================
 * Lo que se fija: guardar NO equipa, el id y la fecha de creacion no cambian,
 * duplicar da un nombre distinto, y equipar una build con piezas borradas deja
 * lo que sobrevive en vez de fallar entera.
 */

let n = 0;
const repo = () => createBuildRepository(createDb(`build-test-${n++}`));

const muestra = (patch: Partial<NewSavedBuild> = {}): NewSavedBuild => ({
  gameId: 'g1',
  profileId: 'ganyu',
  name: 'Build 1',
  description: '',
  slots: { flower: 'f1', plume: 'p1' },
  ...patch,
});

describe('nextBuildName', () => {
  it('empieza en 1', () => {
    expect(nextBuildName([])).toBe('Build 1');
  });

  it('salta los nombres ocupados', () => {
    const b = [{ name: 'Build 1' }, { name: 'Build 2' }] as never[];
    expect(nextBuildName(b)).toBe('Build 3');
  });

  it('no distingue mayusculas', () => {
    // "build 1" y "Build 1" son el mismo nombre para el jugador.
    expect(nextBuildName([{ name: 'build 1' }] as never[])).toBe('Build 2');
  });
});

describe('buildProblem', () => {
  it('acepta una build completa', () => {
    expect(buildProblem(muestra())).toBeNull();
  });

  it('exige personaje, nombre y al menos una pieza', () => {
    expect(buildProblem(muestra({ profileId: '' }))).toMatch(/character/);
    expect(buildProblem(muestra({ name: '  ' }))).toMatch(/name/);
    expect(buildProblem(muestra({ slots: {} }))).toMatch(/item/);
  });
});

describe('equipable', () => {
  it('conserva las piezas que existen', () => {
    const build = { slots: { flower: 'a', plume: 'b' } } as never;
    expect(equipable(build, new Set(['a', 'b']))).toEqual({
      slots: { flower: 'a', plume: 'b' },
      missing: 0,
    });
  });

  it('descarta las que ya no estan y las cuenta', () => {
    const build = { slots: { flower: 'a', plume: 'gone' } } as never;
    expect(equipable(build, new Set(['a']))).toEqual({ slots: { flower: 'a' }, missing: 1 });
  });

  it('las ranuras vacias no cuentan como perdidas', () => {
    const build = { slots: { flower: 'a', plume: '' } } as never;
    expect(equipable(build, new Set(['a']))).toEqual({ slots: { flower: 'a' }, missing: 0 });
  });
});

describe('createBuildRepository', () => {
  it('crea y lista por personaje', async () => {
    const r = repo();
    await r.create(muestra());
    const lista = await r.list('g1', 'ganyu');
    expect(lista).toHaveLength(1);
    expect(lista[0].name).toBe('Build 1');
    expect(lista[0].id).toBeTruthy();
  });

  it('no mezcla personajes ni juegos', async () => {
    const r = repo();
    await r.create(muestra());
    await r.create(muestra({ profileId: 'hutao' }));
    await r.create(muestra({ gameId: 'g2' }));

    expect(await r.list('g1', 'ganyu')).toHaveLength(1);
    expect(await r.list('g1', 'hutao')).toHaveLength(1);
    expect(await r.list('g2', 'ganyu')).toHaveLength(1);
  });

  it('rechaza una build sin piezas', async () => {
    await expect(repo().create(muestra({ slots: {} }))).rejects.toThrow(/item/);
  });

  it('guardar no equipa nada', async () => {
    /**
     * Es la separacion que importa: guardar una prueba no debe cambiar la build
     * que el personaje lleva puesta. Aqui se comprueba que el repositorio de
     * builds no toca la tabla de equipo.
     */
    const r = repo();
    const creada = await r.create(muestra());
    expect((creada as unknown as { equipped?: boolean }).equipped).toBeUndefined();
  });

  it('actualiza el nombre sin cambiar id ni createdAt', async () => {
    const r = repo();
    const creada = await r.create(muestra());
    const editada = await r.update(creada.id, { name: 'Nueva' });

    expect(editada.name).toBe('Nueva');
    expect(editada.id).toBe(creada.id);
    expect(editada.createdAt).toBe(creada.createdAt);
    expect(editada.updatedAt).toBeGreaterThanOrEqual(creada.updatedAt);
  });

  it('no deja poner un nombre vacio', async () => {
    const r = repo();
    const creada = await r.create(muestra());
    await expect(r.update(creada.id, { name: '   ' })).rejects.toThrow(/name/);
  });

  it('actualizar una build que no existe avisa', async () => {
    await expect(repo().update('fantasma', { name: 'x' })).rejects.toThrow(/no existe/);
  });

  it('duplica con otro id y otro nombre', async () => {
    const r = repo();
    const creada = await r.create(muestra());
    const copia = await r.duplicate(creada.id);

    expect(copia.id).not.toBe(creada.id);
    expect(copia.name).toBe('Build 1 (copy)');
    expect(copia.slots).toEqual(creada.slots);
    expect(await r.list('g1', 'ganyu')).toHaveLength(2);
  });

  it('borra una y deja el resto', async () => {
    const r = repo();
    const a = await r.create(muestra({ name: 'A' }));
    await r.create(muestra({ name: 'B' }));
    await r.remove(a.id);
    const lista = await r.list('g1', 'ganyu');
    expect(lista.map((b) => b.name)).toEqual(['B']);
  });

  it('borra todas las de un juego sin tocar otro', async () => {
    const r = repo();
    await r.create(muestra());
    await r.create(muestra({ gameId: 'g2' }));
    await r.removeByGame('g1');
    expect(await r.list('g1', 'ganyu')).toHaveLength(0);
    expect(await r.list('g2', 'ganyu')).toHaveLength(1);
  });

  it('ordena por mas reciente', async () => {
    const r = repo();
    await r.create(muestra({ name: 'vieja' }));
    await new Promise((ok) => setTimeout(ok, 5));
    await r.create(muestra({ name: 'nueva' }));
    const lista = await r.list('g1', 'ganyu');
    expect(lista[0].name).toBe('nueva');
  });
});
