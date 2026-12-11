#!/usr/bin/env node
/**
 * Extrae las curvas de arma al formato neutral de Zenith.
 *
 * ADAPTADOR DE DISCO. La logica vive en `@zenith/inventory`
 * (`libs/inventory/src/lib/transform/weapon-curves.ts`).
 *
 * QUE PROBLEMA RESUELVE
 * ---------------------
 * El catalogo publicaba cada arma con un valor FIJO (el de nivel 90). El motor
 * veia `value` y lo devolvia SIEMPRE, sin mirar el nivel: un arma a nivel 1
 * pesaba como una a 90. Medido contra otra herramienta, +32,3 % de HP, y el
 * optimizador la elegia por un bono que no tenia.
 *
 * El motor SI sabe escalar: acepta `base`, `curve` y `ascension`. Faltaban los
 * datos.
 *
 * Verificado con un arma conocida: nivel 1 = ATK 42,40 | nivel 90 = ATK 509,61.
 *
 * QUE PRODUCE
 * -----------
 *   {
 *     "levels": 90,
 *     "curves": { "<nombre>": [n0, n1, ...] },      indices = nivel
 *     "units":  { "percent": ["hp_", ...] },
 *     "weapons": { "<clave>": { "stats": { "<stat>": { base, curve, ... } } } }
 *   }
 *
 * RENOMBRES
 * ---------
 * El stat del ataque base del arma suele llamarse igual que un stat plano de la
 * plantilla, y escribirlo tal cual lo contaria dos veces. El mapeo va en un
 * archivo aparte (`{"atk": "weaponAtk"}`) porque es traduccion de vocabulario,
 * no logica.
 *
 * Uso:
 *   node tools/extract-weapon-curves.mjs <allStat_gen.json> <salida.json> [renombres.json]
 */
import { writeFileSync } from 'node:fs';
import { cargarInventario } from './lib/lib.mjs';
import { readJson } from './lib/template-io.mjs';

const [, , allStatPath, salidaPath, renombresPath] = process.argv;
if (!allStatPath || !salidaPath) {
  console.error(
    'Uso: node tools/extract-weapon-curves.mjs <allStat_gen.json> <salida.json> [renombres.json]',
  );
  process.exit(1);
}

const { extractWeaponCurves } = await cargarInventario();

const renombres = renombresPath
  ? readJson(renombresPath, 'extract-weapon-curves <allStat_gen.json> <salida.json> [renombres.json]')
  : {};

const ALL = readJson(allStatPath, 'extract-weapon-curves <allStat_gen.json> <salida.json>');
const weapon = ALL?.weapon;
if (!weapon?.expCurve || !weapon?.data) {
  console.error('El archivo no tiene `weapon.expCurve` y `weapon.data`: no sirve como fuente.');
  process.exit(1);
}

const { datos, report } = extractWeaponCurves(weapon, { renames: renombres });
writeFileSync(salidaPath, `${JSON.stringify(datos)}\n`, 'utf8');

const kb = Math.round((Buffer.byteLength(JSON.stringify(datos)) / 1024) * 10) / 10;
console.log(`armas con stats: ${report.armas}`);
console.log(`curvas: ${report.curvas} (usadas: ${report.curvasUsadas})`);
console.log(`stats porcentuales: ${report.statsPorcentuales}`);
if (report.ignoradasPorCurvaDesconocida) {
  console.log(`ignoradas por curva desconocida: ${report.ignoradasPorCurvaDesconocida}`);
}
console.log(`salida: ${salidaPath} (${kb} KB)`);

if (report.muestra) {
  const { clave, stat, nivel1, nivel90 } = report.muestra;
  console.log(`\ncomprobacion (${clave} / ${stat}): nivel 1 = ${nivel1} | nivel 90 = ${nivel90}`);
}
