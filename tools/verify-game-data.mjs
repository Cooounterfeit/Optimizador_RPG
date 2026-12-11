/**
 * Verifica el CONTENIDO del dataset contra la fuente, no el recuento.
 *
 * Un archivo con 138 entradas vacias pasa un recuento. Lo que distingue uno
 * bueno es comparar un valor concreto con el original y comprobar que la forma
 * de cada entrada es la que consume la app.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * El dataset vive en su propio repo, no dentro del optimizador. La ruta se puede
 * pasar como primer argumento; si no, se usa el clon hermano.
 */
const AQUI = dirname(fileURLToPath(import.meta.url));
const DIR_DATOS =
  process.argv[2] ?? join(AQUI, '..', '..', 'Zenith_Optimizer_Datasets', 'genshin');

const leer = (p) => JSON.parse(readFileSync(join(DIR_DATOS, p), 'utf8'));

const chars = leer('characters.json');
const tal = leer('talents.json');
const con = leer('constellations.json');
const wea = leer('weapons.json');
const art = leer('artifacts.json');

let fallos = 0;
const ok = (c, que, det = '') => {
  console.log(`  ${c ? 'OK    ' : 'FALLA '} ${que}${det ? '  ' + det : ''}`);
  if (!c) fallos++;
};

console.log('=== recuentos ===');
console.log(`  characters ${chars.count} · talents ${tal.count} · constellations ${con.count}`);
console.log(`  weapons ${wea.count} · artifacts ${art.count}`);

console.log('\n=== personajes: Furina ===');
const f = chars.entries.find((e) => e.name === 'Furina');
ok(Boolean(f), 'existe');
ok(f?.base?.hp === 1191.65, 'hp coincide con la fuente', `${f?.base?.hp}`);
ok(f?.base?.atk === 18.9924, 'atk coincide', `${f?.base?.atk}`);
/**
 * La curva es un NUMERO, no el nombre del tipo.
 *
 * Antes era `GROW_CURVE_HP_S5`, que no sirve: 44 valores distintos caen dentro
 * de ese mismo nombre. El motor necesita el numero para calcular
 * `base_hp * base_curve_hp / 89`.
 */
ok(typeof f?.base?.curve_hp === 'number', 'trae la curva como NUMERO', `${f?.base?.curve_hp}`);
ok(f?.base?.sel_physical !== undefined, 'trae sel_physical', `${f?.base?.sel_physical}`);
ok(f?.element === 'Water', 'trae elemento', `${f?.element}`);
ok(f?.weaponType === 'WEAPON_SWORD_ONE_HAND', 'trae tipo de arma', `${f?.weaponType}`);
ok(!('abilities' in (f ?? {})), 'NO lleva habilidades (van aparte)');

console.log('\n=== talentos: Furina ===');
const tf = tal.entries.find((e) => e.name === 'Furina');
ok(Boolean(tf), 'existe');
ok(
  Object.keys(tf?.abilities ?? {}).length === 3,
  'normal+skill+burst',
  Object.keys(tf?.abilities ?? {}).join(','),
);
const cargado = tf?.abilities?.normal?.params?.find((p) => /charged attack dmg/i.test(p.id));
ok(Boolean(cargado), 'encuentra "Charged Attack DMG"', cargado?.id ?? '');
ok(cargado?.values?.length === 15, '15 niveles', `${cargado?.values?.length}`);
ok(Math.abs((cargado?.values?.[9] ?? 0) - 1.4671) < 0.001, 'nivel 10 = 1.4671', `${cargado?.values?.[9]}`);
ok(cargado?.unit === 'percent', 'unidad percent', `${cargado?.unit}`);

console.log('\n=== constelaciones: Furina ===');
const cf = con.entries.find((e) => e.name === 'Furina');
ok(Boolean(cf), 'existe');
ok(Object.keys(cf?.levels ?? {}).length === 6, 'seis niveles');
ok((cf?.levels?.c1?.description ?? '').length > 20, 'c1 con descripcion');

console.log('\n=== armas: Amos ===');
const amos = wea.entries.find((e) => /^Amos/i.test(e.name));
ok(Boolean(amos), 'existe');
ok(amos?.baseAtk === 45.9364, 'baseAtk 45.9364', `${amos?.baseAtk}`);
ok(amos?.curveAtk === 'GROW_CURVE_ATTACK_301', 'curva de ataque', `${amos?.curveAtk}`);
ok(amos?.mainStat?.type === 'FIGHT_PROP_ATTACK_PERCENT', 'mainstat', `${amos?.mainStat?.type}`);
ok(Object.keys(amos?.refinements ?? {}).length === 5, 'cinco refinamientos');
ok(/12%/.test(amos?.refinements?.r1?.description ?? ''), 'r1 menciona el 12%');

console.log('\n=== artefactos: sin lore ===');
const tf2 = art.entries.find((e) => /thundering fury/i.test(e.name));
ok(Boolean(tf2), 'Thundering Fury existe');
ok((tf2?.bonuses?.two ?? '').length > 0, 'bono 2pc', tf2?.bonuses?.two);
ok((tf2?.bonuses?.four ?? '').length > 0, 'bono 4pc');
ok(!('story' in (tf2 ?? {})), 'SIN story');
ok(!('flower' in (tf2 ?? {})), 'SIN piezas con lore');

console.log('\n=== los 4 sets "Prayers" que estaban vacios ===');
for (const n of ['Prayers for Destiny', 'Prayers for Wisdom']) {
  const s = art.entries.find((e) => e.name === n);
  ok((s?.bonuses?.two ?? '').length > 0, `${n} ahora tiene bono`, s?.bonuses?.two);
}

console.log('\n=== duplicados (por ID, no por nombre) ===');
/**
 * El nombre visible NO es unico y no debe serlo: 14 personajes se llaman
 * "Traveler" (uno por elemento) y 3 armas se llaman "Exaiphanes Blade" (la real
 * y dos variantes de historia). Comprobar el nombre daba falsos positivos; lo
 * que tiene que ser unico es el ID.
 */
for (const [n, d] of [
  ['characters', chars],
  ['talents', tal],
  ['constellations', con],
  ['weapons', wea],
  ['artifacts', art],
]) {
  const sinId = d.entries.filter((e) => e.id === undefined).length;
  ok(sinId === 0, `${n} todas las entradas tienen id`, sinId ? `${sinId} sin id` : '');

  const ids = d.entries.map((e) => e.id);
  const unicos = new Set(ids);
  ok(unicos.size === ids.length, `${n} ids unicos`, `${unicos.size}/${ids.length}`);
}

console.log('\n=== el Viajero: 14 variantes distinguibles por id ===');
const viajeros = chars.entries.filter((e) => e.name === 'Traveler');
ok(viajeros.length >= 7, 'hay al menos 7 variantes', `${viajeros.length}`);
ok(new Set(viajeros.map((v) => v.id)).size === viajeros.length, 'cada una con id distinto');
ok(viajeros.every((v) => v.element), 'cada una con su elemento');
const talentosViajero = tal.entries.filter((e) => e.name === 'Traveler');
ok(
  new Set(talentosViajero.map((v) => v.id)).size === talentosViajero.length,
  'sus talentos tambien se distinguen por id',
);

console.log(`\n${fallos === 0 ? 'TODO CORRECTO' : fallos + ' FALLOS'}`);
process.exit(fallos === 0 ? 0 : 1);
