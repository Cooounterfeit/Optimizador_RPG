#!/usr/bin/env node
/**
 * Mete el catalogo dentro de un `.zenith.json`.
 *
 * Un paquete exportado se lleva la plantilla, y la plantilla apunta al catalogo
 * con una URL. En otra maquina esa URL puede no existir —o existir y ser otro
 * catalogo— y el archivo llega sin sus entradas. Con el catalogo dentro, el
 * paquete se basta a si mismo.
 *
 * Uso:
 *   node tools/embed-catalog.mjs <paquete.zenith.json> <catalogo.json>
 *
 * El paquete se reescribe en el sitio. Si el catalogo ya estaba embebido, se
 * reemplaza por el nuevo.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , pkgPath, catalogPath] = process.argv;

if (!pkgPath || !catalogPath) {
  console.error('Uso: node tools/embed-catalog.mjs <paquete.zenith.json> <catalogo.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const inventory = pkg?.template?.extensions?.inventory;
if (!inventory) {
  console.error('La plantilla no declara `extensions.inventory`: no hay nada que embeber.');
  process.exit(1);
}

if (!Array.isArray(catalog.entries)) {
  console.error('El catalogo no tiene una lista `entries`.');
  process.exit(1);
}

inventory.catalog = catalog;

/**
 * `catalogUrl` se borra: el paquete embebido no apunta a ningun archivo.
 *
 * Dejarlo invitaba a pensar que el catalogo externo seguia haciendo falta, y en
 * otra maquina esa ruta relativa no existe. El catalogo que viaja dentro es la
 * unica fuente; si hay que regenerarlo, el generador del juego ya sabe de donde
 * salio.
 */
delete inventory.catalogUrl;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const kb = Math.round((readFileSync(pkgPath).length / 1024) * 10) / 10;
console.log(`catalogo embebido: ${catalog.entries.length} entradas`);
console.log(`paquete: ${pkgPath} (${kb} KB)`);
