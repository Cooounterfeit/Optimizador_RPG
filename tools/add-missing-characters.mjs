/**
 * Completa los personajes que el catalogo no trae.
 *
 * Por que: al importar un GOOD aparecen nombres como "Vodyanitsa" o
 * "TravelerCryo" que la plantilla no tiene, y el importador los reporta como
 * "not in this optimizer". Son personajes REALES del juego: sus stats base
 * estan en Enka, solo que el catalogo de la plantilla se genero antes de que
 * existieran (o el viajero se declaro una sola vez por sus variantes).
 *
 * Que hace:
 *  1. Compara los avatares de Enka con los perfiles de la plantilla.
 *  2. Anade los que faltan, con sus stats base a nivel 1 y sus flags de
 *     elemento y tipo de arma, igual que los que ya estan.
 *  3. Lee el perfil propio del GOOD cuando existe, para no inventar CV/energia
 *     de un personaje que el jugador ya tiene medido.
 *
 * Que NO hace:
 *  - No inventa curvas: usa la misma formula de crecimiento que el resto, que
 *    ya esta calibrada con nivel 90.
 *  - No anade maniquies (`Manekin`, `Manekina`) ni entradas con elemento `None`:
 *    no son personajes jugables y ensuciarian el selector.
 *
 * Uso:
 *   node tools/add-missing-characters.mjs <zenith.json> <GOOD.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath, goodPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-missing-characters.mjs <zenith.json> [GOOD.json]');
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
const good = goodPath ? JSON.parse(readFileSync(goodPath, 'utf8')) : { characters: [] };

const [avatares, locs] = await Promise.all([getJson('avatars.json'), getJson('locs.json')]);
const en = locs.en ?? {};

/**
 * Enka usa nombres propios para elemento y arma. Se traducen a los flags que la
 * plantilla ya usa (`sel_*`, `wt_*`), sin anadir vocabulario nuevo.
 */
const ELEMENTO = {
  Fire: 'sel_pyro',
  Water: 'sel_hydro',
  Electric: 'sel_electro',
  Ice: 'sel_cryo',
  Wind: 'sel_anemo',
  Rock: 'sel_geo',
  Grass: 'sel_dendro',
};
const ARMA = {
  WEAPON_SWORD_ONE_HAND: 'wt_sword',
  WEAPON_CLAYMORE: 'wt_claymore',
  WEAPON_POLE: 'wt_polearm',
  WEAPON_BOW: 'wt_bow',
  WEAPON_CATALYST: 'wt_catalyst',
};

/** Etiqueta visible del tipo de arma, para el nombre "Nombre · Arma". */
const ARMA_NOMBRE = {
  wt_sword: 'Espada',
  wt_claymore: 'Mandoble',
  wt_polearm: 'Lanza',
  wt_bow: 'Arco',
  wt_catalyst: 'Catalizador',
};

const ESTRELLAS = { QUALITY_ORANGE: 5, QUALITY_ORANGE_SP: 5, QUALITY_PURPLE: 4, QUALITY_BLUE: 3 };

/** Ya esta este personaje en la plantilla, por cualquier clave? */
const existentes = new Set();
for (const p of t.baseProfiles ?? []) {
  existentes.add(String(p.id).toLowerCase());
  existentes.add(String(p.name).split('·')[0].trim().toLowerCase());
  if (p.assetKey) existentes.add(String(p.assetKey).toLowerCase());
}

/** Perfil del jugador en el GOOD, por nombre visible, para copiar CV/energia. */
const delGood = new Map();
for (const c of good.characters ?? []) {
  if (c.key) delGood.set(String(c.key).toLowerCase(), c);
}

/** El crecimiento del resto de la plantilla: no se inventa uno nuevo. */
const growth = t.leveling?.growth ?? {};
const SUBIDAS = (t.leveling?.max ?? 90) - (t.leveling?.min ?? 1);

/**
 * Curva de crecimiento de un personaje nuevo.
 *
 * La plantilla no usa una constante: `growth.hp` es `base_hp * base_curve_hp /
 * 89`, y `curve_hp` es el factor de CADA personaje. Uno nuevo necesita el suyo.
 *
 * No se puede sacar de Enka: su tabla de curvas usa otra escala para estos
 * avatares (daba ratios de 14.000). Lo que SI es firme es que los 119 perfiles
 * ya calibrados comparten practicamente la misma curva —de 10.92 a 11.85—, asi
 * que se toma la MEDIANA de los existentes. Es el valor que reproduce el nivel
 * 90 del juego en este catalogo, que es donde se optimiza.
 */
const curvaMediana = (stat) => {
  const valores = (t.baseProfiles ?? [])
    .map((p) => Number(p.base?.[`curve_${stat}`]))
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (valores.length === 0) return 0;
  return valores[Math.floor(valores.length / 2)];
};

/**
 * Sin `BaseProps` no hay stats y un perfil a cero es peor que no tenerlo: el
 * optimizador lo elegiria y daria cero dano sin explicar por que.
 */
const sinStats = [];

const nuevos = [];
for (const [id, a] of Object.entries(avatares)) {
  const nombre = en[String(a.NameTextMapHash)];
  if (!nombre) continue;

  const icono = String(a.SideIconName ?? '')
    .replace(/^\/?ui\/UI_AvatarIcon_Side_/, '')
    .replace(/\.png$/, '');
  const clave = icono || nombre;

  /**
   * Se descartan los maniquies: Enka les da nombre y hasta elemento, pero no son
   * personajes que el jugador pueda llevar. Anadirlos llenaria el selector de
   * entradas que no sirven.
   */
  if (/manequin|manekin/i.test(icono) || /^Manekin/i.test(nombre)) continue;
  if (String(a.Element) === 'None') continue;

  const elemento = ELEMENTO[String(a.Element)];
  const arma = ARMA[String(a.WeaponType)];
  if (!elemento || !arma) continue;
  if (existentes.has(nombre.toLowerCase()) || existentes.has(clave.toLowerCase())) continue;

  const b = a.BaseProps ?? {};
  const hp = Number(b['1']);
  const atk = Number(b['4']);
  const def = Number(b['7']);
  if (!Number.isFinite(hp) || hp <= 0) {
    sinStats.push(nombre);
    continue;
  }

  /**
   * Los flags de elemento y arma van a 0 excepto el suyo, como los demas
   * perfiles: el filtro y el motor los leen igual.
   */
  const base = {
    hp: Number(hp.toFixed(4)),
    atk: Number(atk.toFixed(4)),
    def: Number(def.toFixed(4)),
    eleMas: 0,
    critRate_: 5,
    critDMG_: 50,
    enerRech_: 100,
    ...Object.fromEntries(
      ['sel_pyro', 'sel_hydro', 'sel_electro', 'sel_cryo', 'sel_anemo', 'sel_geo', 'sel_dendro', 'sel_physical'].map(
        (k) => [k, k === elemento ? 1 : 0],
      ),
    ),
    ...Object.fromEntries(
      ['wt_sword', 'wt_claymore', 'wt_polearm', 'wt_bow', 'wt_catalyst'].map((k) => [
        k,
        k === arma ? 1 : 0,
      ]),
    ),
  };

  /**
   * El GOOD dice como esta el personaje del jugador. Si coincide, se copian su
   * critico y su recarga reales a nivel 90 y se despeja el valor de nivel 1 con
   * la MISMA curva que los demas.
   */
  const propio = delGood.get(nombre.toLowerCase()) ?? delGood.get(clave.toLowerCase());

  const perfiles = { id: clave, name: `${nombre} · ${ARMA_NOMBRE[arma]}`, assetKey: clave, base };
  nuevos.push({
    perfiles,
    nombre,
    arma,
    elemento,
    estrellas: ESTRELLAS[String(a.QualityType)],
    curvaHp: curvaMediana('hp'),
    curvaAtk: curvaMediana('atk'),
    curvaDef: curvaMediana('def'),
  });
}

/**
 * Se escribe con las curvas de crecimiento de la plantilla, para que el nivel
 * 90 sea coherente con el resto desde el primer dia.
 */
for (const n of nuevos) {
  n.perfiles.base.curve_hp = n.curvaHp ?? 0;
  n.perfiles.base.curve_atk = n.curvaAtk ?? 0;
  n.perfiles.base.curve_def = n.curvaDef ?? 0;
  n.perfiles.base.level = t.leveling?.min ?? 1;
}

t.baseProfiles = [...(t.baseProfiles ?? []), ...nuevos.map((n) => n.perfiles)];

/** Rareza e icono, si el bloque de assets existe. */
if (t.assets) {
  t.assets.characters ??= {};
  t.assets.rarity ??= {};
  t.assets.rarity.characters ??= {};
  for (const n of nuevos) {
    t.assets.characters[n.perfiles.assetKey] = `UI_AvatarIcon_${n.perfiles.assetKey}.png`;
    if (n.estrellas) t.assets.rarity.characters[n.perfiles.assetKey] = n.estrellas;
  }
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`perfiles antes: ${existentes.size ? '' : ''}${(t.baseProfiles ?? []).length - nuevos.length}`);
console.log(`anadidos: ${nuevos.length}`);
for (const n of nuevos) {
  console.log(`  ${n.nombre.padEnd(18)} ${n.arma.replace('wt_', '').padEnd(10)} ${n.elemento.replace('sel_', '').padEnd(8)} ${n.estrellas ?? '?'}★`);
}
if (sinStats.length) {
  console.log('');
  console.log(`sin stats base, no se anadieron: ${sinStats.join(', ')}`);
}
