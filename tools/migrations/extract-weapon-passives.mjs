#!/usr/bin/env node
/**
 * Extrae las pasivas de arma a su propio archivo, UNA VEZ.
 *
 * DE DONDE SALEN Y POR QUE
 * ------------------------
 * De las formulas de genshin-optimizer. Es el UNICO dato del proyecto que no
 * se puede sacar de ambr: ambr publica el texto de la pasiva con los numeros
 * dentro, pero NO dice a que estadistica va cada bono, ni si es condicional,
 * ni si se acumula por cargas. Sin esa traduccion, 145 armas puntuan de menos.
 *
 * QUE NO SE COPIA
 * ---------------
 * Ni su codigo, ni sus expresiones, ni su motor Pando. Solo los numeros por
 * refinamiento y el stat al que van, que son datos del juego.
 *
 * VERIFICADO CONTRA AMBR
 * ----------------------
 * Los bonos ya extraidos se contrastaron con el texto de ambr: 107 de 110
 * mencionan el stat y 108 contienen el valor de R1. Los 3 restantes eran falsos
 * negativos de la comparacion (el texto dice "Normal and Charged Attack DMG").
 *
 * ESTE SCRIPT NO FORMA PARTE DEL FLUJO
 * ------------------------------------
 * Su salida (`weapon-passives.json`) queda versionada en el repo de datasets.
 * Re-extraer es una MIGRACION, no el camino normal. El flujo solo lee el JSON.
 *
 * Uso:
 *   node tools/migrations/extract-weapon-passives.mjs <catalog-con-pasivas.json> <salida.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , catalogoPath, salidaPath] = process.argv;
if (!catalogoPath || !salidaPath) {
  console.error('Uso: node tools/migrations/extract-weapon-passives.mjs <catalogo.json> <salida.json>');
  process.exit(1);
}

const catalogo = JSON.parse(readFileSync(catalogoPath, 'utf8'));

const entradas = {};
let conBonos = 0;
let reglas = 0;

for (const e of catalogo.entries ?? []) {
  if (e.type !== 'weapon' || !Array.isArray(e.passives) || e.passives.length === 0) continue;

  /**
   * La regla se copia tal cual, salvo `cond`.
   *
   * `cond` vale `w_<clave>` en 103 de 104 casos, asi que se REGENERA desde el
   * nombre del arma: asi deja de depender de la convencion de GO. La excepcion
   * es DragonsBane (`vsHydroPyro`), que tiene condicion propia y se conserva.
   */
  const limpio = e.passives.map((p) => ({
    ...(p.cond && p.cond !== `w_${e.key}` ? { cond: p.cond } : {}),
    ...(p.porCarga ? { porCarga: true } : {}),
    statId: p.statId,
    ...(Array.isArray(p.values) ? { values: p.values } : {}),
    ...(p.value !== undefined ? { value: p.value } : {}),
    ...(p.label ? { label: p.label } : {}),
  }));

  entradas[e.key] = limpio;
  conBonos++;
  reglas += limpio.length;
}

const salida = {
  /**
   * La procedencia va DELANTE, no al final: quien abra este archivo tiene que
   * ver en el primer renglon que esto no sale de ambr y por que.
   */
  about: {
    what: 'Bonos de pasiva de arma: a que estadistica va cada uno y cuanto da por refinamiento.',
    source: 'genshin-optimizer (formulas)',
    why: 'Unico dato que ambr no publica de forma utilizable: da el texto, no la traduccion a estadisticas.',
    not: 'No es una fuente de datos general. Nada mas de este proyecto sale de ahi.',
    verified: '107 de 110 bonos mencionan su stat en el texto de ambr; 108 contienen el valor de R1.',
  },
  count: conBonos,
  rules: reglas,
  entries: entradas,
};

writeFileSync(salidaPath, `${JSON.stringify(salida, null, 2)}\n`, 'utf8');
console.log(`pasivas escritas: ${salidaPath}`);
console.log(`  armas:  ${conBonos}`);
console.log(`  reglas: ${reglas}`);
console.log(`  peso:   ${Math.round(Buffer.byteLength(JSON.stringify(salida)) / 1024)} KB`);
