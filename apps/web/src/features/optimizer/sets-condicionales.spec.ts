/**
 * LOS SETS CONDICIONALES SE APLICAN SOLO CUANDO EL JUGADOR LOS ENCIENDE.
 *
 * POR QUE EXISTE
 * --------------
 * Un bono condicional ("tras usar la skill, +30 % al cargado") no se puede poner en
 * `effects`: el motor lee ese campo como un numero FIJO (`optimizer.ts:1173`) y lo aplicaria
 * siempre, que es peor que no tenerlo.
 *
 * El patron correcto es el de Tenacity: el tier de 4 piezas solo enciende un condicional, y
 * la formula del dano lo lee con `if()`. Esta prueba comprueba las dos mitades:
 *
 *   1. Con el condicional apagado, el bono NO entra.
 *   2. Con el encendido, entra exactamente lo que dice el texto del set.
 *
 * USA `evaluar`, EL CAMINO DE LA APP. No reimplementa la formula: si el motor cambia, esto
 * mide el cambio.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { hidratarPerfiles } from '@zenith/datasets';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

/**
 * Un equipo con 4 piezas de un set, montado sobre una plantilla minima: el perfil desnudo y
 * las piezas solo aportan lo del set. Asi el numero que sale es el bono, sin ruido.
 */
function conSet(setId: string, condicionales: Record<string, number>) {
  const cruda = leer(rutaPlantillaDeReferencia()).template;
  const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);
  const { template } = hidratarPerfiles(cruda, personajes);

  const perfil = template.baseProfiles[0];
  /**
   * Las ranuras de artefacto son las cinco conocidas. Se filtran por id y no por `type`
   * porque el esquema de `slots` no tiene `type`: comprobado leyendo la plantilla.
   */
  const ARTEFACTO = ['flower', 'plume', 'sands', 'goblet', 'circlet'];
  const ranuras = template.slots.filter((s: { id: string }) => ARTEFACTO.includes(s.id)).slice(0, 4);
  expect(ranuras.length, 'hacen falta 4 ranuras de artefacto').toBe(4);

  const items = ranuras.map((s: { id: string }, i: number) => ({
    id: `${setId}-${i}`,
    slot: s.id,
    set: setId,
    level: 0,
    rarity: 5,
    stats: {},
  }));
  const eq: Record<string, string> = Object.fromEntries(ranuras.map((s: { id: string }, i: number) => [s.id, `${setId}-${i}`]));

  const ev = evaluar(template as never, items as never, eq as never, perfil.id, {}, { context: condicionales });
  if (typeof ev === 'string') throw new Error(ev);
  return ev;
}

/** El bono de dano normal que ve el motor, en puntos de porcentaje. */
const normal = (ev: { vars: Map<string, number> }) => Number(ev.vars.get('dmgBonusNormal') ?? 0);
const charged = (ev: { vars: Map<string, number> }) => Number(ev.vars.get('dmgBonusCharged') ?? 0);
const crit = (ev: { vars: Map<string, number> }) => Number(ev.vars.get('critRateEff') ?? 0);

describe('sets condicionales: el bono entra solo si el jugador lo enciende', () => {
  /**
   * Los numeros son los del texto del set en `artifacts.json`, escritos a mano a proposito:
   * si el dataset cambiara, esta prueba debe avisar.
   */
  const CASOS = [
    { set: 'HeartOfDepth', cond: 'depthBuff', medir: normal, valor: 30 },
    { set: 'HeartOfDepth', cond: 'depthBuff', medir: charged, valor: 30 },
    { set: 'RetracingBolide', cond: 'bolideBuff', medir: normal, valor: 40 },
    { set: 'MartialArtist', cond: 'martialBuff', medir: normal, valor: 25 },
  ];

  for (const c of CASOS) {
    it(`${c.set} con ${c.cond} encendido aporta ${c.valor}`, () => {
      const apagado = c.medir(conSet(c.set, { [c.cond]: 0 }));
      const encendido = c.medir(conSet(c.set, { [c.cond]: 1 }));
      /** Diferencia = el bono del set. No se asume el valor base, se resta. */
      expect(encendido - apagado, `${c.set}: ${encendido} - ${apagado}`).toBeCloseTo(c.valor, 4);
    });
  }

  it('Berserker aporta 24 de CRIT Rate solo con el condicional', () => {
    const apagado = crit(conSet('Berserker', { berserkerBuff: 0 }));
    const encendido = crit(conSet('Berserker', { berserkerBuff: 1 }));
    expect(encendido - apagado, `${encendido} - ${apagado}`).toBeCloseTo(24, 4);
  });

  it('un set sin el condicional encendido no aporta nada al cargado', () => {
    /** Heart of Depth aporta al cargado solo con su casilla; sin ella, cero de diferencia. */
    const sinNada = conSet('HeartOfDepth', {});
    const apagadoExplicito = conSet('HeartOfDepth', { depthBuff: 0 });
    expect(charged(sinNada)).toBeCloseTo(charged(apagadoExplicito), 6);
  });

  /**
   * MARECHAUSSEE: 12 % de CRIT por carga, hasta 3. El 4pc NO da un numero fijo: da 12 por
   * carga, y el jugador elige cuantas tiene. Antes estaba declarado como `critRate_: 36`
   * fijo, asi que acertaba solo con 3 cargas y regalaba 36 con 0.
   */
  it('Marechaussee aporta 12 de CRIT por carga', () => {
    /**
     * El estado se pasa explicito, igual que en los demas casos: `evaluar` no aplica el
     * `context` del tier (eso lo hace la busqueda). Lo que se mide aqui es la formula.
     */
    const con = (stacks: number) =>
      crit(conSet('MarechausseeHunter', { marechausseeBuff: 1, marechaussee_stacks: stacks }));
    const cero = con(0);
    const uno = con(1);
    const dos = con(2);
    const tres = con(3);
    expect(uno - cero, `${uno} - ${cero}`).toBeCloseTo(12, 4);
    expect(dos - cero, `${dos} - ${cero}`).toBeCloseTo(24, 4);
    expect(tres - cero, `${tres} - ${cero}`).toBeCloseTo(36, 4);
  });

  it('sin el condicional del 4pc, las cargas no aportan', () => {
    /** El contador vive detras de la casilla: apagada, da igual cuantas cargas pongas. */
    const apagado = crit(
      conSet('MarechausseeHunter', { marechaussee_stacks: 3, marechausseeBuff: 0 }),
    );
    const cero = crit(conSet('MarechausseeHunter', { marechaussee_stacks: 0, marechausseeBuff: 0 }));
    expect(apagado).toBeCloseTo(cero, 4);
  });

  it('cada set declara su 4pc con el condicional y SIN el bono en effects', () => {
    const plantilla = leer(rutaPlantillaDeReferencia()).template;
    const porId: Record<string, string> = {
      HeartOfDepth: 'depthBuff',
      RetracingBolide: 'bolideBuff',
      MartialArtist: 'martialBuff',
      Berserker: 'berserkerBuff',
      MarechausseeHunter: 'marechausseeBuff',
    };
    for (const [id, cond] of Object.entries(porId)) {
      const set = plantilla.sets.find((s: { id: string }) => s.id === id);
      expect(set, `falta el set ${id}`).toBeDefined();
      const tier = set.tiers.find((t: { pieces: number }) => t.pieces === 4);
      expect(tier, `${id} sin tier de 4 piezas`).toBeDefined();
      expect(tier.context?.[cond], `${id} no enciende ${cond}`).toBe(1);
      /**
       * Y el bono NO puede estar en `effects`: ahi se aplicaria siempre, que es el defecto
       * que esta prueba existe para impedir.
       */
      expect(Object.keys(tier.effects ?? {}), `${id} tiene el bono en effects`).toHaveLength(0);
    }
  });
});
