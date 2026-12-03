#!/usr/bin/env node
/**
 * Saca el catalogo embebido de una plantilla a su propio archivo.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla es CONFIGURACION; el contenido (catalogo de objetos, curvas) va
 * fuera y se enlaza por `catalogUrl`. Cuando un paquete se publica con todo
 * dentro, el archivo deja de ser un contrato ligero y pasa a ser una copia de la
 * base de datos del juego.
 *
 * Este script separa las dos cosas sin perder nada: escribe el catalogo a un
 * archivo y deja en la plantilla solo el puntero.
 *
 * QUE NO HACE
 * -----------
 * No toca `datasets` (el codex). Para eso esta `embed-datasets.mjs`, que hace lo
 * contrario: embeber. Aqui solo se extrae el catalogo del inventario.
 *
 * Uso:
 *   node tools/extract-catalog.mjs <zenith.json> <salida-catalogo.json> [catalogUrl]
 *
 * Sin `catalogUrl` se conserva el que la plantilla ya declaraba.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [, , zenithPath, salidaPath, urlNueva] = process.argv;
if (!zenithPath || !salidaPath) {
  console.error('Uso: node tools/extract-catalog.mjs <zenith.json> <salida.json> [catalogUrl]');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const inv = pkg?.template?.extensions?.inventory;
if (!inv) {
  console.error('La plantilla no declara inventario.');
  process.exit(1);
}

const catalogo = inv.catalog;
if (!catalogo?.entries) {
  console.error('No hay catalogo embebido: nada que extraer.');
  process.exit(1);
}

const armas = catalogo.entries.filter((e) => e.type === 'weapon').length;
const curvas = Object.keys(catalogo.curves ?? {}).length;
const kb = (o) => Math.round(Buffer.byteLength(JSON.stringify(o)) / 1024);

writeFileSync(salidaPath, `${JSON.stringify(catalogo)}\n`, 'utf8');
console.log(`catalogo extraido: ${salidaPath}`);
console.log(`  entradas: ${catalogo.entries.length} (armas: ${armas})`);
console.log(`  curvas: ${curvas} niveles`);
console.log(`  peso: ${kb(catalogo)} KB`);

/**
 * La URL se toma del argumento o se conserva la que ya hubiera.
 *
 * Se deja SIEMPRE el puntero: sin `catalog` ni `catalogUrl` el esquema rechaza
 * el inventario, y el juego se queda sin poder importar piezas.
 */
const url = urlNueva ?? inv.catalogUrl;
if (!url) {
  console.error('\nFalta la URL: la plantilla no declaraba `catalogUrl` y no se paso una.');
  console.error('El inventario necesita un puntero o el esquema lo rechaza.');
  process.exit(1);
}

delete inv.catalog;
inv.catalogUrl = url;

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const t = pkg.template;
console.log(`\nplantilla actualizada: ${resolve(zenithPath)}`);
console.log(`  catalogUrl: ${url}`);
console.log(`  catalog embebido: NO`);
console.log(`  peso de la plantilla: ${kb(t)} KB`);
