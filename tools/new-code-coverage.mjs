import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Cobertura de codigo nuevo.
 *
 * NO es el gate: el gate lo aplica Sonar con su propia definicion de "codigo
 * nuevo" (lineas del diff respecto a la rama destino, con sus exclusiones). Esto
 * es una aproximacion local para no subir a ciegas, y se compara con la misma
 * lista de exclusiones de `sonar-project.properties`.
 *
 * Vive en `tools/` y no en la raiz porque su unico consumidor es una persona
 * decidiendo si hace falta mas cobertura antes de abrir el PR.
 */

const diff = execSync('git diff --unified=0 origin/main...HEAD -- apps libs', {
  maxBuffer: 1024 * 1024 * 120,
}).toString();

/** Lineas anadidas, por archivo. */
const nuevas = new Map();
let archivo = null;
for (const linea of diff.split('\n')) {
  if (linea.startsWith('+++ b/')) {
    archivo = linea.slice(6);
    nuevas.set(archivo, new Set());
  } else if (linea.startsWith('@@') && archivo) {
    const m = linea.match(/\+(\d+)(?:,(\d+))?/);
    if (m) {
      const inicio = Number(m[1]);
      const cuantas = Number(m[2] ?? 1);
      for (let i = 0; i < cuantas; i++) nuevas.get(archivo).add(inicio + i);
    }
  }
}

/** Lineas ejecutadas, segun el lcov combinado. */
const lcov = readFileSync('coverage/lcov.info', 'utf8');
const cubiertas = new Map();
for (const bloque of lcov.split('end_of_record')) {
  const sf = (bloque.match(/SF:(.*)/) ?? [])[1];
  if (!sf) continue;
  const ruta = sf.replace(/\\/g, '/').replace(/^.*Optimizador_RPG\//, '');
  const mapa = new Map();
  for (const m of bloque.matchAll(/DA:(\d+),(\d+)/g)) mapa.set(Number(m[1]), Number(m[2]));
  cubiertas.set(ruta, mapa);
}

/** Mismas exclusiones que `sonar-project.properties`. */
const excluidas = [
  /\.(spec|test)\.tsx?$/,
  /\.config\./,
  /\.d\.ts$/,
  /\/index\.ts$/,
  /database\.types\.ts$/,
  /shared-types\/src\/lib\/solve\.ts$/,
  /apps\/web\/src\/main\.tsx$/,
];

let total = 0;
let hechas = 0;
const peores = [];

for (const [ruta, lineas] of nuevas) {
  if (!/\.(ts|tsx)$/.test(ruta)) continue;
  if (excluidas.some((r) => r.test(ruta))) continue;
  const mapa = cubiertas.get(ruta);
  if (!mapa) continue;

  let n = 0;
  let c = 0;
  for (const linea of lineas) {
    if (!mapa.has(linea)) continue;
    n++;
    if ((mapa.get(linea) ?? 0) > 0) c++;
  }
  if (n === 0) continue;
  total += n;
  hechas += c;
  peores.push([c / n, n - c, ruta]);
}

const pct = (hechas / total) * 100;
console.log(`lineas nuevas medidas: ${total}`);
console.log(`cubiertas: ${hechas}`);
console.log(`COBERTURA DE CODIGO NUEVO: ${pct.toFixed(2)}%  (gate de Sonar: 80%)`);

if (pct < 80) {
  peores.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  console.log('\npeores archivos:');
  for (const [p, faltan, ruta] of peores.slice(0, 8)) {
    console.log(`  ${(p * 100).toFixed(0).padStart(3)}%  ${String(faltan).padStart(4)} sin cubrir  ${ruta}`);
  }
  process.exit(1);
}
