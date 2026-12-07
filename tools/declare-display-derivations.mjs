#!/usr/bin/env node
/**
 * Declara que derivado representa a cada estadistica al ensenarla.
 *
 * ADAPTADOR DE DISCO. La logica vive en `@zenith/inventory`
 * (`libs/inventory/src/lib/transform/display-derivations.ts`).
 *
 * PROBLEMA
 * --------
 * El panel de resultados pinta `finalStats`, que es el ACUMULADO interno. Si
 * `hp` son los puntos planos que suman las piezas, pintar eso como "vida" es
 * incorrecto: la vida es el derivado. Medido en una plantilla real, el panel
 * decia 20.864 donde la vida era 52.212,7 — parecia un bug del motor y era una
 * decision de presentacion sin declarar.
 *
 * El emparejamiento va en un archivo y no en el codigo: es vocabulario de la
 * plantilla.
 *
 * Uso:
 *   node tools/declare-display-derivations.mjs <zenith.json> <mapa.json>
 *
 * Mapa: `{ "hp": "totalHp", "atk": "totalAtk" }`
 */
import { cargarInventario } from './lib/lib.mjs';
import { loadTemplate, saveTemplate, readJson } from './lib/template-io.mjs';

const [, , zenithPath, mapaPath] = process.argv;
if (!zenithPath || !mapaPath) {
  console.error('Uso: node tools/declare-display-derivations.mjs <zenith.json> <mapa.json>');
  process.exit(1);
}

const { declareDisplayDerivations } = await cargarInventario();
const pkg = loadTemplate(zenithPath);
const mapa = readJson(mapaPath, 'declare-display-derivations <zenith.json> <mapa.json>');

const { report } = declareDisplayDerivations(pkg.template, mapa);
saveTemplate(zenithPath, pkg);

console.log(`stats con derivado declarado: ${report.puestos}`);
if (report.huerfanos.length) {
  console.log(`AVISO: ${report.huerfanos.length} mapeo(s) apuntan a un derivado que no existe:`);
  for (const h of report.huerfanos) console.log(`  ${h}`);
}
console.log('\nestado final:');
for (const stat of pkg.template.stats ?? []) {
  if (stat.displayAs) console.log(`  ${stat.id} -> ${stat.displayAs}`);
}
