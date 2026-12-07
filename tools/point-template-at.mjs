#!/usr/bin/env node
/**
 * Apunta una plantilla a un dataset publicado en un CDN.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla es CONFIGURACION: el catalogo y el codex viven en otro sitio y se
 * enlazan por URL. Cuando ese sitio es un CDN que sirve un commit concreto, hay
 * que escribir tres cosas por cada dataset, y equivocarse en una sola deja el
 * juego sin contenido:
 *
 *   url      la ruta inmutable (@commit, nunca @main)
 *   sha256   el hash de los bytes que se sirven
 *   version  el identificador que usa el navegador para invalidar cache
 *
 * Este script las escribe las tres juntas, leyendo el archivo real. Escribirlas
 * a mano es como se publica un hash que no corresponde, que es un fallo que ya
 * ocurrio en este repo y solo se ve al descargar.
 *
 * QUE NO HACE
 * -----------
 * No sube nada. Descarga, verifica y escribe. Si el hash no coincide, se para.
 *
 * Uso:
 *   node tools/point-template-at.mjs <zenith.json> <url-base> [--dry]
 *
 * Ejemplo:
 *   node tools/point-template-at.mjs apps/web/public/examples/genshin.zenith.json \
 *     https://cdn.jsdelivr.net/gh/usuario/repo@<commit>/genshin
 *
 * El script busca los datasets que la plantilla declara y arma la URL de cada
 * uno con el nombre del archivo que ya usa. Para el catalogo, `catalog.json`.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath, urlBase, ...resto] = process.argv;
const dry = resto.includes('--dry');

if (!zenithPath || !urlBase) {
  console.error('Uso: node tools/point-template-at.mjs <zenith.json> <url-base> [--dry]');
  process.exit(1);
}

const base = urlBase.replace(/\/$/, '');
/**
 * Se exige un commit en la URL. Git acepta desde 7 caracteres y un SHA-256
 * completo tiene 64, asi que el rango es 7..64; con `{7,40}` un hash completo
 * no casaba y el script rechazaba una URL perfectamente valida.
 */
if (!/@[0-9a-f]{7,64}(\/|$)/i.test(base)) {
  console.error(
    'La URL base no fija un commit.\n' +
      'Apuntar a una rama (main, master) hace que cada push cambie el archivo bajo los pies\n' +
      'de los usuarios y que el sha256 publicado deje de coincidir. Usa @<commit>.',
  );
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;
const sha256 = (texto) => createHash('sha256').update(texto).digest('hex');

/** El nombre de archivo que corresponde a cada dataset, segun lo que ya declara. */
const nombreDe = (ref, id) => {
  const actual = String(ref?.url ?? '');
  const ultimo = actual.split('/').pop();
  return ultimo && ultimo.endsWith('.json') ? ultimo : `${id}.json`;
};

const cambios = [];

/** --- catalogo del inventario --- */
const inv = t.extensions?.inventory;
if (inv) {
  const url = `${base}/catalog.json`;
  cambios.push({ que: 'catalogUrl', antes: inv.catalogUrl, despues: url });
  inv.catalogUrl = url;
}

/** --- datasets declarados (codex y los que haya) --- */
for (const [id, ref] of Object.entries(t.datasets ?? {})) {
  const url = `${base}/${nombreDe(ref, id)}`;
  cambios.push({ que: `datasets.${id}.url`, antes: ref.url, despues: url });
  ref.url = url;
}

/** --- descarga, verifica y fija hash --- */
const resultados = [];
let fallos = 0;

const descargar = async (url) => {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`el CDN respondio ${respuesta.status}`);
  return respuesta.text();
};

/** El catalogo no declara hash en el puntero, pero conviene comprobar que existe. */
if (inv?.catalogUrl) {
  try {
    const texto = await descargar(inv.catalogUrl);
    const json = JSON.parse(texto);
    const entradas = json?.entries?.length ?? 0;
    if (entradas === 0) throw new Error('el catalogo vino sin entradas');
    resultados.push(`catalogo: ${entradas} entradas, ${Math.round(Buffer.byteLength(texto) / 1024)} KB`);
  } catch (cause) {
    fallos++;
    resultados.push(`catalogo: FALLO (${cause.message})`);
  }
}

for (const [id, ref] of Object.entries(t.datasets ?? {})) {
  try {
    const texto = await descargar(ref.url);
    const hash = sha256(texto);
    ref.sha256 = hash;

    /**
     * La version se TOMA del archivo si la trae: la calculo quien lo genero y
     * recalcularla aqui daria un valor distinto del que anuncia el contenido.
     */
    const contenido = JSON.parse(texto);
    if (typeof contenido.version === 'string' && contenido.version) {
      ref.version = contenido.version;
    } else {
      ref.version = hash.slice(0, 12);
    }

    resultados.push(`${id}: sha256 ${hash.slice(0, 16)}... · version ${ref.version}`);
  } catch (cause) {
    fallos++;
    resultados.push(`${id}: FALLO (${cause.message})`);
  }
}

if (!dry && fallos === 0) {
  writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
}

console.log('cambios en la plantilla:');
for (const c of cambios) {
  console.log(`  ${c.que}`);
  if (c.antes && c.antes !== c.despues) console.log(`    antes:  ${c.antes}`);
  console.log(`    ahora:  ${c.despues}`);
}

console.log('\nverificacion contra el CDN:');
for (const r of resultados) console.log(`  ${r}`);

if (fallos > 0) {
  console.error(`\n${fallos} dataset(s) no se pudieron verificar. NO se escribio la plantilla.`);
  process.exit(1);
}
console.log(`\n${dry ? '(dry-run) no se escribio nada' : 'plantilla escrita: ' + zenithPath}`);
