/**
 * Inventario de constelaciones: cuantas son un efecto y cuantas no.
 *
 * POR QUE NO SE EXTRAEN SOLAS
 * ---------------------------
 * El dataset trae la constelacion en prosa. Un `%` en el texto NO dice a que pertenece: "30% of
 * Physical DMG" es `physical_dmg_`, pero "50% chance" y "decreases the CD" tambien llevan numero y
 * no son un bono. Un clasificador que acierte la mayoria deja el resto en silencio, y un efecto
 * mal clasificado da un numero plausible y erroneo (errores 54, 62 y 86).
 *
 * Asi que esta herramienta NO declara nada: reparte por CUBETAS y escribe la lista completa para
 * que se revise a mano. La declaracion se hace leyendo el texto, una por una.
 *
 * Uso:
 *   node tools/constellations-inventory.mjs
 * Escribe tools/_constellations-inventory.json y resume por consola.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATOS = resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets', 'genshin', 'constellations.json');
const SALIDA = resolve(RAIZ, 'tools', '_constellations-inventory.json');

/** Una cubeta por motivo, no un cajon "otras". */
const CUBETAS = {
  nivelTalento: /Increases the Level of .+ by 3/i,
  probabilidad: /\bchance\b|\bprobability\b/i,
  enfriamiento: /CD\b|cooldown/i,
  energia: /\benergy\b|\bEnergy\b/i,
  curacion: /\bheal/i,
  escudo: /\bshield|\bAbsorption\b/i,
  resistencia: /\bRES\b|\bresistance\b/i,
  porcentaje: /\d+(\.\d+)?\s*%/,
};

const cubeta = (texto) => {
  for (const [nombre, re] of Object.entries(CUBETAS)) if (re.test(texto)) return nombre;
  return 'sinNumero';
};

const datos = JSON.parse(readFileSync(DATOS, 'utf8'));
const filas = [];
const totales = {};

for (const personaje of datos.entries ?? datos) {
  for (const [nivel, c] of Object.entries(personaje.levels ?? {})) {
    const texto = String(c.description ?? '');
    const nombre = cubeta(texto);
    filas.push({ personaje: personaje.name, nivel, nombreC: c.name, cubeta: nombre, texto });
    totales[nombre] = (totales[nombre] ?? 0) + 1;
  }
}

writeFileSync(SALIDA, `${JSON.stringify(filas, null, 2)}\n`, 'utf8');

console.log(`constelaciones: ${filas.length} en ${(datos.entries ?? datos).length} personajes`);
for (const [nombre, n] of Object.entries(totales).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(n).padStart(4)}  ${nombre}`);
}
console.log(`detalle: ${SALIDA}`);
console.log('');
console.log('Las que caen en "porcentaje" son candidatas, NO declaradas: hay que leer cada texto.');
