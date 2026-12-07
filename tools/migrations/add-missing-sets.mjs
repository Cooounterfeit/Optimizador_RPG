/**
 * Anade los sets que el catalogo tiene y la plantilla no define.
 *
 * El aviso del validador lo decia: "Hay conjuntos en el inventario sin definir
 * en la plantilla (no daran bono)". Son 6, con piezas reales en la cuenta del
 * jugador, asi que una build con ellos se puntua como si no llevara set.
 *
 * Que se escribe:
 *  - el set con su nombre visible y su bono 2pc, que Enka da resuelto
 *    (`AddProps` sobre la clave de stat del juego);
 *  - el 4pc NO se escribe: Enka no trae su texto y es un efecto con condicion
 *    ("al golpear critico, ..."), no un numero fijo. Inventarlo seria peor que
 *    dejarlo anotado. El set queda con su 2pc, que es lo que se puede afirmar.
 *
 * Uso:
 *   node tools/add-missing-sets.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-missing-sets.mjs <zenith.json>');
  process.exit(1);
}

const GI = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/';
const getJson = async (f) => {
  const r = await fetch(GI + f);
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r.json();
};

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

const [relics, locs] = await Promise.all([getJson('relics.json'), getJson('locs.json')]);
const en = locs.en ?? {};

/**
 * Claves de `AddProps` de Enka a los ids de estadistica de la plantilla.
 *
 * Solo las que pueden ser bono de set a 2 piezas. Las de daño elemental y las
 * de porcentaje son las importantes aqui.
 */
const A_STAT = {
  1: 'hp',
  2: 'hp_',
  4: 'atk',
  5: 'atk_',
  6: 'def_',
  7: 'def',
  8: 'eleMas',
  9: 'enerRech_',
  20: 'critRate_',
  22: 'critDMG_',
  23: 'heal_',
  26: 'physical_dmg_',
  27: 'pyro_dmg_',
  28: 'hydro_dmg_',
  29: 'dendro_dmg_',
  30: 'electro_dmg_',
  31: 'anemo_dmg_',
  32: 'geo_dmg_',
  36: 'cryo_dmg_',
};

/** Los que el catalogo lista y la plantilla no define. */
const catalogo = t.extensions?.inventory?.catalog?.entries ?? {};
const definidos = new Set((t.sets ?? []).map((s) => s.id));
const faltan = Object.entries(catalogo)
  .filter(([, e]) => e?.type === null && !definidos.has(e.key))
  .map(([, e]) => e.key);

console.log(`sets en el catalogo sin definir: ${faltan.length}`);

/** Nombre visible de la plantilla, sin espacios ni signos, para cruzar. */
const normal = (s) => String(s).replace(/[^a-z0-9]/gi, '').toLowerCase();

const porNombre = new Map();
for (const [id, s] of Object.entries(relics.Sets ?? {})) {
  const nombre = en[String(s?.Name)];
  if (nombre) porNombre.set(normal(nombre), id);
}

/** La plantilla declara los stats con porcentaje como numero 100x. */
const esPorcentaje = (statId) => /_$|crit|heal|enerRech/.test(statId);

let anadidos = 0;
const sinDatos = [];

for (const clave of faltan) {
  const idEnka = porNombre.get(normal(clave));
  if (!idEnka) {
    sinDatos.push(clave);
    continue;
  }
  const set = relics.Sets[idEnka];
  const nombre = en[String(set.Name)];

  const effects = {};
  for (const [claveStat, valor] of Object.entries(set.AddProps ?? {})) {
    const statId = A_STAT[claveStat];
    if (!statId) continue;
    /** Enka da 0.18 (fraccion); la plantilla espera 18 (porcentaje). */
    const n = Number(valor);
    effects[statId] = esPorcentaje(statId) && Math.abs(n) <= 1 ? Number((n * 100).toFixed(4)) : n;
  }

  if (Object.keys(effects).length === 0) {
    sinDatos.push(clave);
    continue;
  }

  t.sets.push({
    id: clave,
    name: nombre,
    tiers: [
      {
        pieces: 2,
        label: '2 piezas',
        effects,
      },
    ],
  });
  anadidos++;
  console.log(`  + ${clave.padEnd(32)} 2pc ${JSON.stringify(effects)}`);
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log('');
console.log(`anadidos: ${anadidos}`);
if (sinDatos.length) console.log(`sin datos suficientes: ${sinDatos.join(', ')}`);
console.log('');
console.log('LIMITE: solo el bono 2pc. El 4pc de estos sets es un efecto con');
console.log('condicion que Enka no publica como numero; queda sin modelar y anotado.');
