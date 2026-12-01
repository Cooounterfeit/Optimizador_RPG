#!/usr/bin/env node
/**
 * Mete los datasets dentro de un `.zenith.json`.
 *
 * Un paquete exportado se lleva la plantilla, y la plantilla apunta a sus
 * datasets con URLs. En otra maquina esas URLs pueden no existir, y entonces el
 * codex no carga y las constelaciones aparecen vacias sin decir por que. Con el
 * contenido dentro, el paquete se basta a si mismo el primer dia.
 *
 * Uso:
 *   node tools/embed-datasets.mjs <paquete.zenith.json> [carpeta-datasets]
 *
 * La carpeta es opcional: sin ella se resuelven las rutas relativas a la raiz
 * del sitio (`/datasets/...`), que es como las sirve la app.
 *
 * Precedencia: si un ref ya trae `content`, manda y no se descarga nada. Es la
 * misma regla que el catalogo de inventario, y la que permite re-ejecutar sin
 * red sobre un paquete ya embebido.
 *
 * Que hace y que NO hace:
 *  - descarga cada ref cuyo `kind` lo permita y guarda `content`;
 *  - **no valida el contenido** contra su esquema: eso lo hace la app al leerlo,
 *    y meter aqui una segunda validacion seria una segunda opinion;
 *  - si un dataset no se puede descargar, lo deja como estaba y lo cuenta. Un
 *    paquete a medias es visible; uno que pierde refs en silencio, no.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , pkgPath, datasetsDir] = process.argv;

if (!pkgPath) {
  console.error('Uso: node tools/embed-datasets.mjs <paquete.zenith.json> [carpeta-datasets]');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const refs = pkg?.template?.datasets;

if (!refs || typeof refs !== 'object') {
  console.error('La plantilla no declara `datasets`: no hay nada que embeber.');
  process.exit(1);
}

/**
 * Convierte la URL del ref en algo legible desde disco.
 *
 * Una URL `http(s)://` se descarga. Una ruta servida por el sitio
 * (`/datasets/x.json`) se busca en la carpeta indicada, quitando la barra
 * inicial: `join(dir, 'datasets/x.json')`.
 *
 * `isAbsolute` NO sirve aqui y fue el primer error del script: en POSIX
 * `/datasets/x.json` es "absoluta" para Node, asi que la comprobacion la
 * descartaba y el archivo se intentaba bajar por red con una ruta sin origen
 * ("Failed to parse URL"). Lo que distingue una URL de una ruta del sitio es el
 * esquema, no la barra inicial.
 */
const rutaLocal = (url) => {
  if (!datasetsDir) return null;
  if (/^https?:/i.test(url)) return null;
  return join(datasetsDir, url.replace(/^\/+/, ''));
};

const leer = async (url) => {
  const local = rutaLocal(url);
  if (local) {
    return JSON.parse(readFileSync(local, 'utf8'));
  }
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`status ${respuesta.status}`);
  return respuesta.json();
};

let embebidos = 0;
let saltados = 0;
let fallidos = 0;

for (const [id, ref] of Object.entries(refs)) {
  if (ref?.content !== undefined) {
    // Ya venia dentro: se respeta y no se toca la red.
    console.log(`  ${id}: ya estaba embebido, se deja igual`);
    saltados += 1;
    continue;
  }
  if (!ref?.url) {
    console.log(`  ${id}: sin url, se omite`);
    saltados += 1;
    continue;
  }

  try {
    ref.content = await leer(ref.url);
    embebidos += 1;
    console.log(`  ${id}: embebido desde ${ref.url}`);
  } catch (cause) {
    fallidos += 1;
    const motivo = cause instanceof Error ? cause.message : String(cause);
    console.error(`  ${id}: NO se pudo embeber (${motivo}); se deja la url`);
  }
}

writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const kb = Math.round((readFileSync(pkgPath).length / 1024) * 10) / 10;
console.log(
  `\nembebidos: ${embebidos} · ya estaban: ${saltados} · fallidos: ${fallidos}`,
);
console.log(`paquete: ${pkgPath} (${kb} KB)`);

// Un fallo de descarga no corrompe nada, pero deja el paquete sin ese contenido:
// se sale con error para que un `&&` en un script no lo de por bueno.
if (fallidos > 0) process.exit(1);
