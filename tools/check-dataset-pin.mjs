#!/usr/bin/env node
/**
 * Candado de la fuente doble: disco y CDN tienen que servir LO MISMO.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla publica apunta al CDN con un pin de commit, pero los tests y las
 * mediciones leen del disco (`../Zenith_Optimizer_Datasets`). Son dos fuentes de la misma
 * verdad, y ese es exactamente el patron que ya costo horas en este proyecto: `curve_hp`
 * = 11.845 (el incremento) y `ratio` = 12.845 (el multiplicador) parecen el mismo numero
 * y no lo son.
 *
 * Aqui el riesgo es distinto pero identico en forma: que el disco diga una cosa y el CDN
 * otra. Si eso pasa, la app calcula con un dato y los tests verifican con otro, y la
 * medicion de paridad contra el producto de referencia deja de significar nada.
 *
 * QUE COMPRUEBA
 * -------------
 * Para cada dataset que la plantilla declara:
 *   1. Que la URL fije un commit (`@<sha>`), no una rama.
 *   2. Que el `sha256` que declara la plantilla coincida con lo que sirve el CDN.
 *   3. Que el archivo local, si existe, tenga ese mismo `sha256`.
 *
 * El tercero es el que importa para el plan: es el que detecta que alguien regenero el
 * dataset y no subio el pin.
 *
 * QUE NO HACE
 * -----------
 * No escribe nada. No descarga si falta el archivo local y `--solo-local`. Falla con el
 * codigo 1 si algo no cuadra, para poder encadenarlo al cierre de bloque.
 *
 * Uso:
 *   node tools/check-dataset-pin.mjs [zenith.json] [--solo-local]
 *
 * Sin argumentos usa la plantilla de ejemplos que ya usa el resto de `tools/`.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const soloLocal = args.includes('--solo-local');
const zenithPath = resolve(RAIZ, args.find((a) => a.endsWith('.json')) ?? 'apps/web/public/examples/genshin.zenith.json');

if (!existsSync(zenithPath)) {
  console.error(`no existe la plantilla: ${zenithPath}`);
  process.exit(1);
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template ?? {};

const problemas = [];
const lineas = [];

/**
 * De donde sale el archivo local de un dataset.
 *
 * La URL del CDN termina en `.../<juego>/<archivo>.json`; el disco tiene la misma forma
 * bajo `../Zenith_Optimizer_Datasets`. Se deduce del penultimo tramo, igual que hace
 * `rutaDatosDelJuego` en la app, para no escribir el nombre del juego aqui.
 */
const localDe = (url) => {
  const tramos = String(url).split('/').filter(Boolean);
  const archivo = tramos[tramos.length - 1];
  const juego = tramos[tramos.length - 2];
  if (!archivo || !juego) return null;
  return resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets', juego, basename(archivo));
};

const comprobar = async (que, url, hashDeclarado) => {
  const etiqueta = que.padEnd(22);

  /** 1. El pin tiene que ser un commit, nunca una rama. */
  if (!/@[0-9a-f]{7,64}(\/|$)/i.test(String(url))) {
    problemas.push(`${que}: la URL no fija un commit (@<sha>). Apunta a una rama.`);
    lineas.push(`${etiqueta} PIN INVALIDO`);
    return;
  }

  const local = localDe(url);
  if (!local || !existsSync(local)) {
    /** Un dataset sin copia local no se puede comparar: se avisa, no se finge que cuadra. */
    lineas.push(`${etiqueta} sin copia local (${local ?? 'ruta no deducible'})`);
    return;
  }

  const hashLocal = sha256(readFileSync(local));
  if (hashDeclarado && hashLocal !== hashDeclarado) {
    problemas.push(
      `${que}: el disco NO coincide con el sha256 declarado.\n` +
        `    disco:    ${hashLocal}\n` +
        `    plantilla:${hashDeclarado}`,
    );
    lineas.push(`${etiqueta} DISCO != PLANTILLA`);
  } else {
    lineas.push(`${etiqueta} disco ok ${hashLocal.slice(0, 12)}`);
  }

  if (soloLocal) return;

  /** 2 y 3. El CDN tiene que servir exactamente esos bytes. */
  try {
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error(`el CDN respondio ${respuesta.status}`);
    const bytes = Buffer.from(await respuesta.arrayBuffer());
    const hashCdn = sha256(bytes);
    if (hashCdn !== hashLocal) {
      problemas.push(
        `${que}: el CDN sirve algo DISTINTO del disco.\n` +
          `    cdn:   ${hashCdn}\n` +
          `    disco: ${hashLocal}`,
      );
      lineas.push(`${etiqueta} CDN != DISCO`);
    } else {
      lineas.push(`${etiqueta} cdn ok ${hashCdn.slice(0, 12)}`);
    }
  } catch (cause) {
    problemas.push(`${que}: no se pudo descargar del CDN (${cause.message})`);
    lineas.push(`${etiqueta} CDN INALCANZABLE`);
  }
};

const trabajos = [];
const inv = t.extensions?.inventory;
if (inv?.catalogUrl) trabajos.push(comprobar('catalog', inv.catalogUrl, undefined));
for (const [id, ref] of Object.entries(t.datasets ?? {})) {
  if (ref?.url) trabajos.push(comprobar(id, ref.url, ref.sha256));
}

if (trabajos.length === 0) {
  console.error('la plantilla no declara datasets que comprobar');
  process.exit(1);
}

await Promise.all(trabajos);

console.log(`=== disco vs CDN: ${basename(zenithPath)} ===\n`);
for (const l of lineas) console.log(`  ${l}`);

if (problemas.length > 0) {
  console.error('\nNO CUADRA:');
  for (const p of problemas) console.error(`  - ${p}`);
  console.error(
    '\nSi el dataset cambio, vuelve a fijar el pin:\n' +
      '  node tools/point-template-at.mjs <zenith.json> <url-base@commit>\n' +
      'Y sube el commit al repo de datasets. No edites el sha256 a mano.',
  );
  process.exit(1);
}

console.log('\nOK: disco, plantilla y CDN coinciden.');
