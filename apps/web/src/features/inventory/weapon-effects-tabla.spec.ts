/**
 * La tabla revisada del 3.3, anclada al dataset real.
 *
 * POR QUE ESTA PRUEBA
 * -------------------
 * Las demas pruebas usan cadenas escritas a mano. Si alguien cambia una regla del mapa y la tabla
 * de armas cambia, nada avisaba: el numero del inventario se movia en silencio. Esta prueba recorre
 * las 253 armas con el resolutor de verdad y compara la tabla COMPLETA.
 *
 * Si falla, no se "arregla" el test: se revisa la arma que cambio y se actualiza la tabla a mano.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { claveDe } from '@zenith/inventory';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from '../optimizer/referencia';
import { crearResolver } from './useWeaponEffects';

/** Solo lo que el inventario suma: el catalogo manda y el texto rellena huecos. */
const ESPERADO: Record<string, string> = {
  Absolution: "critDMG_=20",
  "Angelos' Heptades": "atk_=12",
  "Aqua Simulacra": "hp_=16",
  "Aquila Favonia": "atk_=20",
  "Breezeborne Refrain": "enerRech_=20",
  "Calamity Queller": "allDmg_=12",
  "Cashflow Supervision": "atk_=16",
  "Everlasting Moonglow": "heal_=10",
  "Golden Frostbound Oath": "def_=16",
  "Haran Geppaku Futsu": "allDmg_=12",
  "Hunter's Path": "allDmg_=12",
  "Hymn of the Maelstrom": "heal_=4",
  "Key of Khaj-Nisut": "hp_=20",
  "Light of Foliar Incision": "critRate_=4",
  "Lightbearing Moonshard": "def_=20",
  "Lumidouce Elegy": "atk_=15",
  "Mistsplitter Reforged": "allDmg_=12",
  "Primordial Jade Cutter": "hp_=20",
  "Redhorn Stonethresher": "def_=28",
  "Reliquary of Truth": "critRate_=8",
  "Skyward Atlas": "allDmg_=12",
  "Skyward Blade": "critRate_=4",
  "Skyward Harp": "critDMG_=20",
  "Skyward Pride": "allDmg_=8",
  "Skyward Spine": "critRate_=8",
  "Staff of Homa": "hp_=20",
  "Starsealed Edict": "critDMG_=24",
  "Surf's Up": "hp_=20",
  "Thundering Pulse": "atk_=20",
  "Tome of the Eternal Flow": "hp_=16",
  "Uraku Misugiri": "def_=20",
  Verdict: "atk_=20",
  "Vivid Notions": "atk_=28",
  "Wolf's Gravestone": "atk_=20",
};

describe('la tabla de efectos del texto no cambia sola', () => {
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const plantilla = leer(rutaPlantillaDeReferencia()).template;
  const config = plantilla.extensions.inventory.weaponEffects;
  const armas = leer(resolve(rutaDatosDelJuego(), 'weapons.json')).entries;
  const catalogo = leer(resolve(rutaDatosDelJuego(), 'catalog.json')).entries;
  const resolver = crearResolver(armas, config);

  const yaPorArma = new Map<string, Set<string>>();
  for (const entrada of catalogo) {
    yaPorArma.set(
      claveDe(entrada.name ?? entrada.key),
      new Set((entrada.passives ?? []).map((p: { statId: string }) => p.statId)),
    );
  }

  it('coincide arma por arma', () => {
    const obtenido: Record<string, string> = {};
    for (const arma of armas) {
      const ya = yaPorArma.get(claveDe(arma.name)) ?? new Set<string>();
      const neto = resolver(arma.name, 1).filter((efecto) => !ya.has(efecto.statId));
      if (neto.length) obtenido[arma.name] = neto.map((e) => `${e.statId}=${e.value}`).join(' ');
    }
    expect(obtenido).toEqual(ESPERADO);
  });

  it('las armas excluidas no aportan nada, ni siquiera un efecto que el catalogo no tenga', () => {
    for (const nombre of Object.keys(config.exclude as Record<string, string>)) {
      expect(resolver(nombre, 1), nombre).toEqual([]);
    }
  });
});
