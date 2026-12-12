#!/usr/bin/env node
/**
 * Guardia del principio de F6.3: el producto conoce generos, no juegos.
 *
 * Recorre el codigo y los datos que se publican (apps/ y libs/), y falla si
 * encuentra el nombre de un juego concreto o el CDN que estaba hardcodeado.
 * `demo/` queda fuera: es el prototipo archivado y no forma parte del build.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = join(import.meta.dirname, '..');

const targets = [
  'apps/web/src',
  'apps/web/public',
  'apps/web/tests',
  'apps/web-e2e/src',
  'apps/web-e2e/fixtures',
  'libs/inventory/src',
  'libs/shared-types/src',
  'libs/data-access/src',
  'libs/datasets/src',
  'libs/core-engine/src',
];

const extensions = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.html', '.css']);
const skip = new Set(['node_modules', 'dist', 'out-tsc', 'test-output', 'coverage', '.nx']);

const deny = [
  [/\bgenshin\b/i, 'juego concreto'],
  [/\bwuva\b/i, 'juego concreto'],
  [/\bwuthering\b/i, 'juego concreto'],
  [/\bdeadlock\b/i, 'juego concreto'],
  [/\bhonkai\b/i, 'juego concreto'],
  [/\bzenless\b/i, 'juego concreto'],
  [/\bwarframe\b/i, 'juego concreto'],
  [/\bterraria\b/i, 'juego concreto'],
  [/\bpath of exile\b/i, 'juego concreto'],
  [/\bmonster hunter\b/i, 'juego concreto'],
  [/\bdestiny 2\b/i, 'juego concreto'],
  [/\blast epoch\b/i, 'juego concreto'],
  [/\belden ring\b/i, 'juego concreto'],
  [/\bdark souls\b/i, 'juego concreto'],
  [/\bworld of warcraft\b/i, 'juego concreto'],
  [/\bleague of legends\b/i, 'juego concreto'],
  [/gi\.yatta\.moe/i, 'CDN hardcodeado'],
];

/**
 * Reglas que no pueden vivir en la libreria generica. Los tests usan datos
 * sinteticos, asi que tambien se revisan.
 *
 * `wt_` NO esta aqui a proposito: es una convencion de requisito que declara la
 * propia plantilla (`wt_` + clave de arma), igual que `sel_`. El motor la usa
 * sin saber que armas existen, asi que nombrarla en un comentario no es
 * especifico de ningun juego. Lo que si lo es: los elementos y las ranuras.
 */
const ruleDeny = [
  [/\bpyro\b/i, 'elemento de un juego concreto'],
  [/\bhydro\b/i, 'elemento de un juego concreto'],
  [/\belectro\b/i, 'elemento de un juego concreto'],
  [/\bcryo\b/i, 'elemento de un juego concreto'],
  [/\banemo\b/i, 'elemento de un juego concreto'],
  [/\bgeo\b/i, 'elemento de un juego concreto'],
  [/\bdendro\b/i, 'elemento de un juego concreto'],
  [/\bflower\b/i, 'ranura de un juego concreto'],
  [/\bplume\b/i, 'ranura de un juego concreto'],
  [/\bsands\b/i, 'ranura de un juego concreto'],
  [/\bgoblet\b/i, 'ranura de un juego concreto'],
  [/\bcirclet\b/i, 'ranura de un juego concreto'],
  [/\b4780\b/, 'valor de un juego concreto'],
  [/\b717\b/, 'valor de un juego concreto'],
  [/\bMAIN_STAT\b/, 'tabla de un juego concreto'],
  [/\bELEMENTAL_DMG\b/, 'tabla de un juego concreto'],
  [/\bSLOT_NAMES\b/, 'tabla de un juego concreto'],
  /**
   * CLAVES DEL PERFIL LEIDAS A PELO
   * ------------------------------
   * El motor no puede saber como llama un juego a la clave que guarda el nivel,
   * la ascension o el nivel de talento: eso lo declara la plantilla
   * (`leveling.levelKey`, `leveling.ascensionKey`, `talentVars.levelContext`) y,
   * si no lo declara, hay un defecto de compatibilidad en `shared-types`.
   *
   * Un acceso por literal —`base['level']`, `base['ascension']`— es la forma de
   * volver a cablearlo, y su sintoma no es un error sino un numero plausible y
   * falso: el efecto se descarta en silencio o el nivel del jugador se pierde al
   * hidratar. Se prohibe el ACCESO por corchetes, no la palabra en un comentario
   * ni en un nombre de campo del esquema.
   */
  [/\[\s*['"`]level['"`]\s*\]/, 'clave del perfil cableada: debe salir de la plantilla'],
  [/\[\s*['"`]ascension['"`]\s*\]/, 'clave del perfil cableada: debe salir de la plantilla'],
  [/\[\s*['"`]talent_level['"`]\s*\]/, 'clave de contexto cableada: debe salir de la plantilla'],
];

const files = [];

/**
 * Excepciones para las reglas de PLANTILLA (`ruleDeny`), no para las de juego.
 *
 * Un spec necesita datos de ejemplo: medir un buff con `flower` o `pyro` como
 * texto es normal, porque esta probando que el codigo NO sabe que juego es.
 *
 * Lo que NO se exime nunca es `deny` (nombres de juego reales). Antes esta lista
 * hacia `continue` sobre el archivo entero, asi que un spec con "Genshin Impact"
 * pasaba la guardia: se cerro el agujero del 90% del codigo y se abrio otro que
 * tapaba el 100% de los tests. Ahora solo se saltan las reglas de plantilla.
 */
const plantillaPermitida = [/\.spec\.(ts|tsx)$/, /^tools\/check-genres\.mjs$/];

/**
 * Los datos NO son codigo.
 *
 * Una plantilla o un save GOOD describe un juego concreto y es exactamente
 * donde eso debe vivir (`demo/`, `apps/web/public/seeds`). La guardia vigila el
 * codigo que se compila, no el contenido que el autor trae.
 */
const dataDirs = [
  /^apps\/web\/public\//,
  /^apps\/web\/tests\/fixtures\//,
  /^apps\/web-e2e\/fixtures\//,
  /^demo\//,
];

const walk = (dir) => {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (skip.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!entry.isFile()) continue;
    const dot = entry.name.lastIndexOf('.');
    if (dot < 0 || !extensions.has(entry.name.slice(dot))) continue;
    files.push(full);
  }
};

for (const target of targets) {
  const full = join(root, target);
  try {
    if (statSync(full).isDirectory()) walk(full);
  } catch {
    // Un target que aun no existe no invalida la guardia.
  }
}

const hits = [];

for (const file of files) {
  /**
   * Ruta SIEMPRE con `/`, venga de Windows o de Linux.
   *
   * `relative()` devuelve `libs\ventory\...` en Windows y `libs/inventory/...`
   * en Linux. Comparado contra un literal con `/`, en Windows nunca coincidia y
   * las reglas de `ruleDeny` no se aplicaban a `libs/inventory`: la guardia
   * pasaba en local y fallaba en CI, que es lo peor que puede hacer una
   * guardia —decir que todo esta bien cuando no lo miro—.
   */
  const relativePath = relative(root, file).split(sep).join('/');
  /**
   * `deny` (nombres de juego y CDNs) se aplica SIEMPRE, en todo el producto y en
   * los tests. Un spec no es excusa para nombrar un juego real.
   *
   * `ruleDeny` (elementos, ranuras) si admite la excepcion de los specs: ahi los
   * nombres aparecen como datos de ejemplo para probar que el codigo NO sabe que
   * juego es. Antes la excepcion se aplicaba al ARCHIVO ENTERO y con ella se
   * colaba tambien `deny`: comprobado con un spec que decia "Genshin Impact".
   */
  if (dataDirs.some((pattern) => pattern.test(relativePath))) continue;
  const esSpec = plantillaPermitida.some((pattern) => pattern.test(relativePath));
  const patterns = esSpec ? deny : [...deny, ...ruleDeny];
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const [pattern, reason] of patterns) {
      if (pattern.test(line)) {
        hits.push(`${relativePath}:${index + 1}: ${reason} -> ${line.trim()}`);
      }
    }
  });
}

if (hits.length > 0) {
  console.error('check:genres encontro nombres, reglas o CDNs de juegos en el producto:\n');
  for (const hit of hits) console.error(`  ${hit}`);
  console.error('\nMueve ese dato a la plantilla, al catalogo o a demo/. Ver F6.4.');
  process.exit(1);
}

console.log(`check:genres OK (${files.length} archivos revisados)`);
