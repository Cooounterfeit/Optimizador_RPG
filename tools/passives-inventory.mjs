/**
 * Inventario de pasivas de personaje: cuantas son declarables desde el dataset.
 *
 * POR QUE ESTE INSTRUMENTO
 * ------------------------
 * Antes de escribir entradas por personaje hay que medir cuantas se pueden leer del texto del
 * codex y cuantas no, y enseñar la lista entera. Un clasificador que acierta el 95 % es un fallo
 * silencioso en el 5 % restante (error 54).
 *
 * DOS CORRECCIONES QUE COSTARON UN "REVISALO DE NUEVO" CADA UNA
 * -------------------------------------------------------------
 * 1. La senal de dano manda sobre la de no-dano: una pasiva puede subir el DMG y reducir la
 *    stamina en el mismo parrafo (Kanten Senmyou Blessing, de Ayaka).
 * 2. La stat puede ir ANTES del verbo ("Max HP is increased by 6%"). Mirar solo
 *    "increases ... ATK" dejaba 73 entradas sin clasificar sin fallar.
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

/** Dano directo. Cubre "dealing", "deals", "DMG Bonus", "increased DMG", "increase X DMG by". */
const DAÑO =
  /DMG Bonus|DMG dealt|\bDMG of\b|increased DMG|deal(?:s|ing|t)? [^.]{0,80}?DMG|DMG (?:is |will be )?increased|increase [^.]{0,40}DMG/i;

/** Bonus de stat sin nombrar DMG, en cualquiera de los dos ordenes. */
const STAT_BUFF =
  /(?:increases?|increased|increases?|gains?|gain|boost(?:s|ed)?|decreases?|reduces?)[^.]{0,60}(?:ATK|HP|DEF|Max HP|Elemental Mastery|CRIT|Energy Recharge|DMG Bonus|Healing Bonus|Shield Strength|RES)|(?:ATK|HP|DEF|Max HP|Elemental Mastery|CRIT Rate|CRIT DMG|Energy Recharge|Shield Strength)[^.]{0,40}(?:is |are )?(?:increased|decreased|boosted)/i;

const CONDICIONAL =
  /when|after|for each|while|upon|on hit|if |stack|stacks|successive|decreases|for \d+s|lasts/i;

/**
 * Stat en valor plano, sin `%`: "Elemental Mastery of nearby party members by 125".
 * No es "sin cifra": es una cifra que el regex de porcentajes no ve.
 */
const STAT_PLANO =
  /(?:increases?|increased|gains?|gain|boost(?:s|ed)?|decreases?|reduces?)[^.]{0,60}(?:ATK|HP|DEF|Max HP|Elemental Mastery|CRIT|Energy Recharge|Healing Bonus|Shield Strength|RES)[^.]{0,40}\d|(?:ATK|HP|DEF|Max HP|Elemental Mastery|CRIT Rate|CRIT DMG|Energy Recharge)[^.]{0,40}(?:is |are )?(?:increased|decreased)[^.]{0,20}\d/i;

const filas = [];
for (const [nombre, p] of Object.entries(perfiles)) {
  for (const e of p.entries ?? []) {
    if (e.kind !== 'passive') continue;
    const texto = String(e.description ?? '');
    const numeros = [...texto.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
    let bucket;
    if (!numeros.length) bucket = STAT_PLANO.test(texto) ? 'stat-plano' : 'sin-cifra';
    else if (DAÑO.test(texto)) bucket = CONDICIONAL.test(texto) ? 'dano-condicional' : 'dano-estatico';
    else if (NO_DAÑO.test(texto)) bucket = 'no-dano';
    else if (STAT_BUFF.test(texto)) bucket = 'stat-buff';
    else bucket = 'dudosa';
    filas.push({ nombre, id: e.id, nombrePasiva: e.name, bucket, numeros, texto });
  }
}

const cuenta = filas.reduce((a, f) => ((a[f.bucket] = (a[f.bucket] ?? 0) + 1), a), {});
console.log('perfiles en el codex:', Object.keys(perfiles).length);
console.log('pasivas totales:', filas.length);
console.log('por cubeta:', cuenta);
console.log('perfiles con al menos una pasiva:', new Set(filas.map((f) => f.nombre)).size);

console.log('\n=== CONTROL INVERSO: dano Y no-dano en el mismo texto ===');
for (const f of filas.filter((x) => DAÑO.test(x.texto) && NO_DAÑO.test(x.texto))) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 180)}`);
}

console.log('\n=== DUDOSAS (no las reconoce ningun patron, y por que) ===');
for (const f of filas.filter((x) => x.bucket === 'dudosa')) {
  console.log(`[${f.nombre}] ${f.nombrePasiva} %=${f.numeros.join(',')}: ${f.texto.replace(/\s+/g, ' ').slice(0, 180)}`);
}

console.log('\n=== STAT-BUFF (declarable como statId) ===');
for (const f of filas.filter((x) => x.bucket === 'stat-buff')) {
  console.log(`[${f.nombre}] ${f.nombrePasiva} %=${f.numeros.join(',')}: ${f.texto.replace(/\s+/g, ' ').slice(0, 180)}`);
}

console.log('\n=== DANO ESTATICO ===');
for (const f of filas.filter((x) => x.bucket === 'dano-estatico')) {
  console.log(`[${f.nombre}] ${f.nombrePasiva} %=${f.numeros.join(',')}: ${f.texto.replace(/\s+/g, ' ').slice(0, 200)}`);
}

console.log('\n=== NO DANO (muestra de 20) ===');
for (const f of filas.filter((x) => x.bucket === 'no-dano').slice(0, 20)) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 150)}`);
}

console.log('\n=== STAT PLANO (sin %, pero con cifra) ===');
for (const f of filas.filter((x) => x.bucket === 'stat-plano')) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 180)}`);
}

console.log('\n=== SIN CIFRA UTIL (muestra de 15) ===');
for (const f of filas.filter((x) => x.bucket === 'sin-cifra').slice(0, 15)) {
  console.log(`[${f.nombre}] ${f.nombrePasiva}: ${f.texto.replace(/\s+/g, ' ').slice(0, 150)}`);
}
