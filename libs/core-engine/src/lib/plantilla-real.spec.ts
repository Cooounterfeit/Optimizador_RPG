import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { LevelingDef } from '@zenith/shared-types';

import { projectProfile } from './leveling.js';

/**
 * LA CADENA COMPLETA: plantilla publicada -> personaje -> motor.
 *
 * POR QUE ESTE TEST EXISTE ADEMAS DEL DE `leveling.spec.ts`
 * --------------------------------------------------------
 * Aquel prueba el motor con un fixture de 3 KB. Este lee la plantilla REAL que se
 * despliega (188 KB). Lo que puede romperse sin que el fixture lo note es justo eso:
 * que la plantilla publicada pierda las tablas. Si eso pasa, la app muestra un numero
 * equivocado y el otro test sigue en verde.
 *
 * POR QUE LEE DE `apps/web` Y ESO NO CONTRADICE `example-fixture.ts`
 * ----------------------------------------------------------------
 * Aquel comentario dice que el MOTOR no puede depender de la DEMO archivada. Esto es
 * un test de integracion y lee el artefacto que se publica de verdad, no una demo:
 * si `apps/web` no existiera, el producto tampoco. La ruta sube cuatro niveles desde
 * `libs/core-engine/src/lib`, y si la estructura cambia el test falla con ENOENT en
 * vez de pasar en falso.
 */
describe('plantilla real: la curva del juego llega hasta el motor', () => {
  const plantilla = JSON.parse(
    readFileSync(new URL('../../../../apps/web/public/examples/genshin.zenith.json', import.meta.url), 'utf8'),
  ) as { template: { leveling: LevelingDef } };

  const lv = plantilla.template.leveling;

  /** Personajes de control; sus datos se copian del dataset publicado. */
  const nahida = {
    id: 'nahida',
    name: 'Nahida',
    base: { hp: 806.5087, atk: 23.275, def: 49.0606, curve_hp: 11.845476107, curve_atk: 11.845216323, curve_def: 11.845476107, level: 1 },
  };
  const furina = {
    id: 'furina',
    name: 'Furina',
    base: { hp: 1191.65, atk: 26.068, def: 52.2405, curve_hp: 11.845476107, curve_atk: 11.845216323, curve_def: 11.845476107, level: 1 },
  };

  const close = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b));

  it('la plantilla publicada declara las 4 curvas y sus ascensiones', () => {
    /** Si esto falla, la plantilla se publico sin las tablas y todo cae en la recta. */
    expect(Object.keys(lv.curves ?? {}).length, 'curvas').toBe(4);
    expect(Object.keys(lv.ascension ?? {}).length, 'ascensiones').toBe(4);
    expect(lv.ascensionLevels, 'cortes de fase').toEqual([20, 40, 50, 60, 70, 80, 90]);
  });

  it('Nahida a nivel 12 cuadra con el motor de GO', () => {
    const r = projectProfile({ leveling: lv }, nahida, 12);
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    if (!r.ok) return;
    /**
     * Solo el HP: es lo unico que se puede comparar directo.
     *
     * NO se compara el ATK contra el `final.atk` de GO (346.21352) porque ese numero
     * incluye el ARMA y los artefactos: el motor de niveles solo aporta la parte del
     * personaje (44.66). Compararlo seria un test mal escrito que "falla" por medir
     * otra cosa, no por un defecto. El ATK del personaje se comprueba abajo con su
     * propio control.
     */
    expect(close(r.base.hp, 1547.6901953), `hp ${r.base.hp}`).toBe(true);
  });

  it('el ATK crece con su propia curva, no con la de HP', () => {
    /** Si el motor usara la tabla de HP para ATK, daria 44.66 igual que el HP relativo. */
    const r = projectProfile({ leveling: lv }, nahida, 12);
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    if (!r.ok) return;
    const esperado = 23.275 * (lv.curves?.GROW_CURVE_ATTACK_S5.values[11] ?? 0);
    expect(close(r.base.atk, esperado), `atk ${r.base.atk} vs ${esperado}`).toBe(true);
  });

  it('Nahida a nivel 90 cuadra con el total del dataset', () => {
    const r = projectProfile({ leveling: lv }, nahida, 90);
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    if (!r.ok) return;
    expect(close(r.base.hp, 10359.9882), `hp ${r.base.hp}`).toBe(true);
  });

  it('Furina a nivel 90 da los 15307 del proyecto', () => {
    const r = projectProfile({ leveling: lv }, furina, 90);
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    if (!r.ok) return;
    expect(close(r.base.hp, 15307.3116), `hp ${r.base.hp}`).toBe(true);
  });

  it('ningun nivel intermedio se dispara ni se hunde', () => {
    /**
     * Control de monotonía: el HP crece siempre, y nunca salta mas del 15 % de un
     * nivel al siguiente SALVO en un corte de ascension.
     *
     * El salto del corte es real: al pasar de 20 a 21 el personaje asciende y gana de
     * golpe un 36 % de su base (0.857 x 806 en Nahida). Eso NO es un fallo del indice
     * de la tabla; es como funciona el juego. Un indice fuera por uno daria un salto
     * fuera de los cortes, y eso si lo caza esta prueba.
     */
    const cortes = new Set((lv.ascensionLevels ?? []).map((n) => n + 1));

    let anterior = 0;
    for (let n = 2; n <= 90; n++) {
      const r = projectProfile({ leveling: lv }, nahida, n);
      expect(r.ok, `nivel ${n}: ${r.ok ? '' : r.error}`).toBe(true);
      if (!r.ok) return;
      const hp = r.base.hp;
      expect(hp > anterior, `hp crece en ${n} (${hp} > ${anterior})`).toBe(true);
      if (anterior > 0 && !cortes.has(n)) {
        expect(hp / anterior < 1.15, `salto inesperado en ${n}: x${(hp / anterior).toFixed(4)}`).toBe(true);
      }
      anterior = hp;
    }
  });
});
