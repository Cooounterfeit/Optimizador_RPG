#!/usr/bin/env node
/**
 * Saca los datasets EMBEBIDOS de una plantilla a sus propios archivos.
 *
 * POR QUE EXISTE
 * --------------
 * Es la operacion inversa de `embed-datasets.mjs`. Embeber fue una solucion
 * provisional: un paquete que viaja con 684 KB de texto dentro deja de ser un
 * contrato ligero y pasa a ser una copia de la base de datos del juego. Ademas,
 * cada fork del optimizador duplica ese texto entero.
 *
 * La forma correcta es la que declara el esquema: la plantilla guarda el PUNTERO
 * (`url` + `version` + `sha256`) y el contenido se sirve aparte.
 *
 * QUE ESCRIBE, Y SOLO ESO
 * -----------------------
 *   <carpeta>/<id>.json   el contenido de cada dataset que viniera embebido
 *   plantilla             mismo ref, sin `content`, con el sha256 recalculado
 *
 * El `sha256` se RECALCULA sobre el archivo escrito: dejarlo con el viejo haria
 * que la verificacion fallara al cargarlo, y ese error solo apareceria en el
 * navegador del usuario.
 *
 * Uso:
 *   node tools/extract-datasets.mjs <zenith.json> <carpeta-salida> [urlBase]
 *
 * `urlBase` se antepone al id: `urlBase=/datasets/genshin/` deja
 * `/datasets/genshin/codex.json`. Sin el, se respeta el `url` que ya tuviera.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , zenithPath, carpeta, urlBase] = process.argv;
if (!zenithPath || !carpeta) {
  console.error('Uso: node tools/extract-datasets.mjs <zenith.json> <carpeta> [urlBase]');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const refs = pkg?.template?.datasets;
if (!refs || typeof refs !== 'object') {
  console.error('La plantilla no declara `datasets`: nada que extraer.');
  process.exit(1);
}

mkdirSync(carpeta, { recursive: true });

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');
const kb = (texto) => Math.round(Buffer.byteLength(texto) / 1024);

let extraidos = 0;
let yaFuera = 0;

for (const [id, ref] of Object.entries(refs)) {
  if (ref?.content === undefined) {
    console.log(`  ${id}: ya estaba fuera, se deja igual`);
    yaFuera++;
    continue;
  }

  /**
   * SE ESCRIBE FORMATEADO, y el sha256 se calcula sobre los BYTES EXACTOS que se
   * escriben. Dos bugs reales en la primera version de este script:
   *
   *  1. Escribia compacto. El resto del ecosistema publica formateado, asi que
   *     el archivo extraido no era el mismo que genero `gen-codex`, y el hash
   *     publicado dejaba de casar con el archivo servido.
   *  2. Hasheaba el texto compacto pero escribia texto + salto de linea. El
   *     sha256 nunca casaba con su propio archivo, y `loadDataset` lo rechaza
   *     en todas las cargas. Lo detecta el test de punteros de dataset.
   *
   * El `version` del contenido se PRESERVA si venia: identifica el contenido y
   * lo calculo quien lo genero. Recalcularlo aqui lo haria distinto del que la
   * plantilla anuncia.
   */
  const cuerpo = { ...ref.content };
  const versionContenido = typeof cuerpo.version === 'string' ? cuerpo.version : '';

  const texto = `${JSON.stringify(cuerpo, null, 2)}\n`;
  const ruta = join(carpeta, `${id}.json`);
  writeFileSync(ruta, texto, 'utf8');

  /**
   * La URL: la del argumento si se paso, si no la que el ref ya declaraba.
   *
   * Un dataset sin URL no se puede servir, y quitarlo del ref lo dejaria
   * inaccesible: es peor que dejarlo embebido.
   */
  const url = urlBase ? `${urlBase}${id}.json` : ref.url;
  if (!url) {
    console.error(`\n${id}: no tiene url y no se paso urlBase. No se puede quitar el contenido.`);
    process.exit(1);
  }

  delete ref.content;
  ref.url = url;
  ref.sha256 = sha256(texto);
  /**
   * Si el contenido no traia `version`, se deriva del hash del cuerpo vacio de
   * version, igual que hace el generador: el navegador usa `version` para
   * invalidar cache, y sin ella serviria la copia vieja para siempre.
   */
  ref.version = versionContenido || sha256(`${JSON.stringify({ ...cuerpo, version: '' }, null, 2)}\n`).slice(0, 12);

  console.log(`  ${id}: extraido (${kb(texto)} KB) -> ${url}`);
  console.log(`      version ${ref.version} · sha256 ${ref.sha256.slice(0, 16)}...`);
  extraidos++;
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const peso = Math.round(Buffer.byteLength(readFileSync(zenithPath)) / 1024);
console.log(`\ndatasets extraidos: ${extraidos}`);
console.log(`ya estaban fuera: ${yaFuera}`);
console.log(`plantilla: ${peso} KB`);
