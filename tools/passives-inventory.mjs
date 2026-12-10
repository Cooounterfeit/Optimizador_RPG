/**
 * Inventario de pasivas de personaje: cuantas son declarables desde el dataset.
 *
 * POR QUE ESTE INSTRUMENTO
 * ------------------------
 * El plan dice "pasivas A1-A4: 1 de 131". Antes de escribir 130 entradas hay que medir cuantas
 * se pueden leer del texto del codex y cuantas no, y enseñar la lista entera. Un clasificador que
 * acierta el 95 % es un fallo silencioso en el 5 % restante (error 54).
 *
 * FUENTE: codex.en.json -> profiles[<nombre>].entries[] con kind === "passive".
 * Nada se escribe: esto solo imprime.
 */
import { readFileSync } from 'node:fs';

const D = 'C:/Users/Counterfeit/Desktop/ZenithOptimizer/Zenith_Optimizer_Datasets/genshin';
const codex = JSON.parse(readFileSync(`${D}/codex.en.json`, 'utf8'));
const perfiles = codex.profiles ?? {};

const NO_DAÑO =
  /sprint|stamina|exploration|mining|fish|climb|glide|forge|cook|wood|material|chest|dispatch|expedition/i;
/**
 * Señal POSITIVA de daño. Manda sobre `NO_DAÑO`: una pasiva puede subir el daño Y reducir la
 * stamina en el mismo párrafo (Kanten Senmyou Blessing, de Ayaka). Mirar solo la palabra
 * "stamina" la marcaba como no-daño, que es el error 54 en el propio instrumento.
 */
const DAÑO = /DMG Bonus|DMG is increased|DMG dealt|\bDMG of\b|deal [^.]*DMG|deals [^.]*DMG|increased DMG/i;
const CONDICIONAL =
  /when|after|for each|while|upon|on hit|triggers|if |stack|stacks|successive|decreases/i;

const filas = [];
for (const [nombre, p] of Object.entries(perfiles)) {
  for (const e of p.entries ?? []) {
    if (e.kind !== 'passive') continue;
    const texto = String(e.description ?? '');
    const numeros = [...texto.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
    const bucket = !numeros.length
      ? 'sin-numeros'
      : DAÑO.test(texto)
        ? CONDICIONAL.test(texto)
          ? 'condicional'
          : 'estatico'
        : NO_DAÑO.test(texto)
          ? 'no-dano'
          : 'dudosa';
    filas.push({ nombre, id: e.id, nombrePasiva: e.name, bucket, numeros, texto });
  }
}

const cuenta = filas.reduce((a, f) => ((a[f.bucket] = (a[f.bucket] ?? 0) + 1), a), {});
console.log('perfiles en el codex:', Object.keys(perfiles).length);
console.log('pasivas totales:', filas.length);
console.log('por cubeta:', cuenta);
const porPerfil = new Set(filas.map((f) => f.nombre));
console.log('perfiles con al menos una pasiva:', porPerfil.size);

console.log('\n=== CONTROL INVERSO: dano Y no-dano en el mismo texto ===');
for (const f of filas.filter((x) => DAÑO.test(x.texto) && NO_DAÑO.test(x.texto))) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 200)}`);
}

console.log('\n=== DUDOSAS (ni dano ni no-dano reconocido) ===');
for (const f of filas.filter((x) => x.bucket === 'dudosa')) {
  console.log(`[${f.nombre}] ${f.nombrePasiva} %=${f.numeros.join(',')}: ${f.texto.replace(/\s+/g, ' ').slice(0, 200)}`);
}

console.log('\n=== ESTATICAS (sin condicion aparente) ===');
for (const f of filas.filter((x) => x.bucket === 'estatico')) {
  console.log(`\n[${f.nombre}] ${f.nombrePasiva} %=${f.numeros.join(',')}`);
  console.log(`  ${f.texto.replace(/\s+/g, ' ').slice(0, 260)}`);
}

console.log('\n=== CONDICIONALES (muestra de 25) ===');
for (const f of filas.filter((x) => x.bucket === 'condicional').slice(0, 25)) {
  console.log(`\n[${f.nombre}] ${f.nombrePasiva} %=${f.numeros.join(',')}`);
  console.log(`  ${f.texto.replace(/\s+/g, ' ').slice(0, 220)}`);
}

console.log('\n=== NO DAÑO (muestra de 15) ===');
for (const f of filas.filter((x) => x.bucket === 'no-dano').slice(0, 15)) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 160)}`);
}

console.log('\n=== SIN NUMEROS (muestra de 15) ===');
for (const f of filas.filter((x) => x.bucket === 'sin-numeros').slice(0, 15)) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 160)}`);
}
