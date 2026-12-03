/**
 * Inventario de cobertura de genshin-db frente a lo que necesita la plantilla.
 *
 * POR QUE EXISTE
 * --------------
 * Antes de escribir extractores hay que saber si la fuente cubre de verdad
 * talentos, constelaciones, armas y artefactos. Si falta una carpeta, el plan
 * cambia; descubrirlo a mitad de la extraccion cuesta rehacerlo todo.
 *
 * La fuente es el datamine del juego (GenshinData via genshin-db), NO otro
 * optimizador. GO se usa solo para estudiar comportamiento.
 *
 * Uso: node tools/check-dataset-coverage.mjs [--guardar]
 */
import { writeFileSync } from 'node:fs';

const BASE = 'https://genshin-db-api.vercel.app/api/v5';
const CARPETAS = ['characters', 'talents', 'constellations', 'weapons', 'artifacts'];

const traer = async (carpeta) => {
  const url = `${BASE}/${carpeta}?query=names&matchCategories=true&verboseCategories=true`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${carpeta}: HTTP ${r.status}`);
  return r.json();
};

const kb = (o) => Math.round(Buffer.byteLength(JSON.stringify(o)) / 1024);

console.log('=== cobertura de la fuente ===\n');

const datos = {};
for (const carpeta of CARPETAS) {
  try {
    const lista = await traer(carpeta);
    datos[carpeta] = lista;
    console.log(`  ${carpeta.padEnd(16)} ${String(lista.length).padStart(4)} entradas   ${String(kb(lista)).padStart(5)} KB`);
  } catch (cause) {
    console.log(`  ${carpeta.padEnd(16)} FALLO: ${cause.message}`);
  }
}

/** Lo que se comprueba de verdad: que cada fila traiga lo necesario. */
const ejemplos = [
  ['talents', 'Furina', (t) => t.combat1?.attributes?.labels?.length, 'parametros con nombre en combat1'],
  ['talents', 'Furina', (t) => Object.keys(t.combat1?.attributes?.parameters ?? {}).length, 'series de valores en combat1'],
  ['constellations', 'Furina', (c) => (c.c1?.description ? 1 : 0), 'descripcion de c1'],
  ['weapons', "Amos' Bow", (w) => (w.r1?.values ? 1 : 0), 'valores de refinamiento r1'],
  ['artifacts', 'Gladiator\'s Finale', (a) => (a.effect2Pc ? 1 : 0) + (a.flower?.name ? 1 : 0), 'bono 2pc + nombre de pieza'],
];

console.log('\n=== la forma de cada fila sirve? ===');
for (const [carpeta, nombre, prueba, que] of ejemplos) {
  const fila = (datos[carpeta] ?? []).find((x) => x.name === nombre);
  if (!fila) {
    console.log(`  FALTA  ${carpeta}/${nombre}`);
    continue;
  }
  const n = prueba(fila);
  console.log(`  ${n > 0 ? 'OK    ' : 'FALTA '} ${que.padEnd(42)} (${n})`);
}

/**
 * Un talento sin `labels` no se puede nombrar: los valores existen pero no se
 * sabe que son. Se cuenta cuantos estan en ese caso antes de prometer nada.
 */
const talentos = datos.talents ?? [];
const sinLabels = talentos.filter((t) => !t.combat1?.attributes?.labels?.length);
const sinParams = talentos.filter((t) => !t.combat1?.attributes?.parameters);
console.log('\n=== calidad de los talentos ===');
console.log(`  ${talentos.length} personajes`);
console.log(`  sin labels (no se pueden nombrar): ${sinLabels.length}`);
console.log(`  sin parameters (no hay numeros):   ${sinParams.length}`);
if (sinLabels.length) {
  console.log(`  -> ${sinLabels.slice(0, 6).map((t) => t.name).join(', ')}`);
}

if (process.argv.includes('--guardar')) {
  writeFileSync('scratch-cobertura.json', JSON.stringify({ kb: Object.fromEntries(CARPETAS.map((c) => [c, kb(datos[c] ?? [])])) }, null, 2));
  console.log('\nresumen guardado en scratch-cobertura.json');
}
