#!/usr/bin/env node
/**
 * Declara en la plantilla los datasets de datos de juego que ya existen en el
 * repositorio, con su hash y su version reales.
 *
 * POR QUE HACE FALTA
 * ------------------
 * Subir un archivo al repositorio no lo conecta a nada. La plantilla tiene que
 * declararlo en `template.datasets`, y para que la app lo verifique, con su
 * `sha256` y su `version` DESCARGADOS de verdad. Escribirlos a mano es como se
 * publica un hash que no corresponde, y ese fallo solo se ve al cargar.
 *
 * Uso:
 *   node tools/declare-game-datasets.mjs <zenith.json> <url-base> [--dry]
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath, urlBase, ...resto] = process.argv;
const dry = resto.includes('--dry');

if (!zenithPath || !urlBase) {
  console.error('Uso: node tools/declare-game-datasets.mjs <zenith.json> <url-base> [--dry]');
  process.exit(1);
}

const base = urlBase.replace(/\/$/, '');
if (!/@[0-9a-f]{7,64}(\/|$)/i.test(base)) {
  console.error('La URL base no fija un commit (@<commit>). Sin eso el hash deja de cuadrar en cada push.');
  process.exit(1);
}

/**
 * Los tipos de dato de juego que la app ya sabe leer.
 * El `kind` tiene que existir en `DATASET_SCHEMAS` o la app lo ignora en silencio.
 */
const KINDS = ['characters', 'talents', 'constellations', 'artifacts', 'weapons'];

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;
t.datasets ??= {};

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
let fallos = 0;

for (const kind of KINDS) {
  const url = `${base}/${kind}.json`;
  process.stdout.write(`  ${kind.padEnd(16)} `);

  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const texto = await r.text();
    const datos = JSON.parse(texto);

    if (!Array.isArray(datos.entries) || datos.entries.length === 0) {
      throw new Error('vino sin entradas');
    }

    /**
     * La version se deriva del hash del contenido: si el autor republica y
     * olvida subirla, el navegador seguiria con la copia vieja para siempre.
     */
    const hash = sha256(texto);
    t.datasets[kind] = {
      kind,
      url,
      version: hash.slice(0, 12),
      sha256: hash,
    };

    console.log(`${String(datos.entries.length).padStart(4)} entradas · ${hash.slice(0, 12)}`);
  } catch (cause) {
    console.log(`FALLO (${cause.message})`);
    fallos++;
  }
}

if (fallos > 0) {
  console.error(`\n${fallos} dataset(s) no se pudieron verificar. NO se escribio la plantilla.`);
  process.exit(1);
}

if (!dry) writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`\ndatasets declarados en la plantilla: ${Object.keys(t.datasets).join(', ')}`);
console.log(dry ? '(dry-run) no se escribio nada' : `plantilla escrita: ${zenithPath}`);
