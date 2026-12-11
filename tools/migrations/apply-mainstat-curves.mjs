#!/usr/bin/env node
/**
 * Rellena las curvas de stat principal de artefacto en una plantilla.
 *
 * ADAPTADOR DE DISCO. Toda la logica vive en `@zenith/inventory`, en
 * `libs/inventory/src/lib/transform/mainstat-curves.ts`, porque la misma
 * transformacion la ejecuta el autor de la plantilla desde la web, donde no hay
 * `node:fs` ni Node instalado. Este archivo solo lee, llama y escribe.
 *
 * QUE ARREGLA
 * -----------
 * `rules.mainStats[stat][rareza]` declaraba SOLO DOS PUNTOS (`[[0, 8.4],
 * [20, 46.6]]`). El valor se interpolaba en linea recta entre ellos, pero el
 * juego solo sube en los niveles 4, 8, 12, 16 y 20. Medido: una pieza a nivel 12
 * se valoraba un 34 % por encima de lo real, y el optimizador preferia piezas de
 * nivel bajo.
 *
 * FORMATO DE ENTRADA
 * ------------------
 *   {
 *     "unit":   { "percent": ["hp_", ...], "flat": ["hp", ...] },
 *     "levels": { "<rareza>": { "<stat>": [[nivel, valor], ...] } }
 *   }
 *
 * Los puntos vienen del archivo. Este adaptador no sabe de ningun juego.
 *
 * Uso:
 *   node tools/apply-mainstat-curves.mjs <zenith.json> <curvas.json>
 */
import { cargarInventario } from '../lib/lib.mjs';
import { loadTemplate, saveTemplate, readJson } from '../lib/template-io.mjs';

const [, , zenithPath, curvesPath] = process.argv;
if (!zenithPath || !curvesPath) {
  console.error('Uso: node tools/apply-mainstat-curves.mjs <zenith.json> <curvas.json>');
  process.exit(1);
}

const { applyMainStatCurves } = await cargarInventario();
const pkg = loadTemplate(zenithPath);
const curvas = readJson(curvesPath, 'apply-mainstat-curves <zenith.json> <curvas.json>');

const { report } = applyMainStatCurves(pkg.template, curvas);
saveTemplate(zenithPath, pkg);

console.log(`curvas escritas: ${report.escritas}`);
console.log(`rarezas: ${report.rarezas.join(', ')}`);
console.log(`nivel maximo por rareza: ${JSON.stringify(report.maxPorRareza)}`);
if (report.sinStatDeclarada.length) {
  console.log(`stats del archivo que la plantilla no declara (se ignoran): ${report.sinStatDeclarada.length}`);
  console.log(`  -> ${report.sinStatDeclarada.slice(0, 10).join(', ')}`);
}
if (report.conMenosDeTresPuntos.length) {
  console.log(`entradas con menos de 3 puntos (no se escriben): ${report.conMenosDeTresPuntos.length}`);
  console.log(`  -> ${report.conMenosDeTresPuntos.slice(0, 10).join(', ')}`);
}
if (report.sospechosasDeFraccion.length) {
  console.log(`AVISO: valores que parecen fraccion y no porcentaje: ${report.sospechosasDeFraccion.length}`);
  console.log(`  -> ${report.sospechosasDeFraccion.slice(0, 5).join(', ')}`);
}
