#!/usr/bin/env node
/**
 * Quita los stats base de los perfiles de una plantilla.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla es CONFIGURACION. Los 28 numeros de cada personaje (`hp`, `atk`,
 * `def`, las curvas, el elemento, el arma...) son DATOS y viven en
 * `characters.json`, al que la propia plantilla apunta por URL.
 *
 * Mientras estuvieran los dos, habia dos fuentes de verdad y la del dataset no
 * se usaba nunca: corregir `characters.json` no cambiaba nada.
 *
 * QUE DEJA EN LA PLANTILLA
 * ------------------------
 * Solo la identidad: `id`, `name` y `assetKey`. Eso sigue siendo configuracion:
 * es la lista de personajes que este optimizador conoce, con el nombre visible
 * ya traducido.
 *
 * QUE NO HACE
 * -----------
 * No borra perfiles. Un perfil sin `base` sigue existiendo y la app lo rellena
 * al cargar; borrarlo lo sacaria del optimizador.
 *
 * Uso:
 *   node tools/strip-profile-bases.mjs <zenith.json> [--dry]
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath, ...resto] = process.argv;
const dry = resto.includes('--dry');

if (!zenithPath) {
  console.error('Uso: node tools/strip-profile-bases.mjs <zenith.json> [--dry]');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;
const perfiles = t.baseProfiles ?? [];

if (perfiles.length === 0) {
  console.error('La plantilla no tiene perfiles.');
  process.exit(1);
}

/** Si no hay dataset declarado, quitar los numeros dejaria el juego sin ellos. */
if (!t.datasets?.['characters']) {
  console.error(
    'La plantilla no declara `datasets.characters`.\n' +
      'Sin el dataset, quitar los `base` dejaria a los personajes sin stats y el\n' +
      'equipo fallaria. Declara el dataset primero (tools/declare-game-datasets.mjs).',
  );
  process.exit(1);
}

const antes = Buffer.byteLength(JSON.stringify(t.baseProfiles));
let quitados = 0;
const sinBase = [];

for (const p of perfiles) {
  if (p.base === undefined) {
    sinBase.push(p.id);
    continue;
  }
  delete p.base;
  quitados++;
}

const despues = Buffer.byteLength(JSON.stringify(t.baseProfiles));

if (!dry) writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`perfiles: ${perfiles.length}`);
console.log(`  base quitado: ${quitados}`);
console.log(`  ya venian sin base: ${sinBase.length}${sinBase.length ? ' -> ' + sinBase.slice(0, 8).join(', ') : ''}`);
console.log(`  peso de baseProfiles: ${Math.round(antes / 1024)} KB -> ${Math.round(despues / 1024)} KB`);
console.log(`  plantilla entera: ${Math.round(Buffer.byteLength(JSON.stringify(t)) / 1024)} KB`);
console.log(dry ? '(dry-run) no se escribio nada' : `plantilla escrita: ${zenithPath}`);
