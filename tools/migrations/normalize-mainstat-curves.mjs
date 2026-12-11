#!/usr/bin/env node
/**
 * Convierte una tabla de curvas de stat principal al formato neutral.
 *
 * ADAPTADOR DE DISCO. La logica vive en `@zenith/inventory`
 * (`libs/inventory/src/lib/transform/mainstat-curves.ts`), porque el autor de la
 * plantilla ejecuta esta misma conversion desde la web.
 *
 * FORMATO DE ORIGEN
 * -----------------
 * Un objeto `{ "<rareza>": { "<stat>": [v0, v1, ...] } }` donde el INDICE del
 * array es el nivel (indice 0 = nivel 0). Es como guardan los valores las bases
 * de datos de artefactos: el nivel no se repite porque es la posicion.
 *
 * Los valores pueden venir en FRACCION (0.466) o en porcentaje (46.6). Se
 * detecta y se corrige POR STAT, no por archivo: un criterio global falla
 * siempre porque los stats planos (HP 4780) dominan el maximo y tapan a los
 * porcentuales.
 *
 * Uso:
 *   node tools/normalize-mainstat-curves.mjs <origen.json> <salida.json>
 */
import { writeFileSync } from 'node:fs';
import { cargarInventario } from '../lib/lib.mjs';
import { readJson } from '../lib/template-io.mjs';

const [, , origenPath, salidaPath] = process.argv;
if (!origenPath || !salidaPath) {
  console.error('Uso: node tools/normalize-mainstat-curves.mjs <origen.json> <salida.json>');
  process.exit(1);
}

const { normalizeMainStatCurves } = await cargarInventario();
const origen = readJson(origenPath, 'normalize-mainstat-curves <origen.json> <salida.json>');

const { curvas, report } = normalizeMainStatCurves(origen);
writeFileSync(salidaPath, `${JSON.stringify(curvas, null, 1)}\n`, 'utf8');

console.log(`\nrarezas: ${report.rarezas.join(', ')}`);
for (const rareza of report.rarezas) {
  console.log(`  r${rareza}: ${report.statsPorRareza[rareza]} stats x ${report.nivelesPorRareza[rareza]} niveles`);
}
if (report.corregidasDeFraccion.length) {
  console.log(`\nstats porcentuales que venian en fraccion (x100): ${report.corregidasDeFraccion.length}`);
  console.log(`  -> ${report.corregidasDeFraccion.join(', ')}`);
}
console.log(`salida: ${salidaPath}`);
