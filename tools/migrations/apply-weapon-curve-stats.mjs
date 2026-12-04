#!/usr/bin/env node
/**
 * Escribe en el catalogo las curvas de arma y los stats con curva.
 *
 * ADAPTADOR DE DISCO. La logica vive en `@zenith/inventory`
 * (`libs/inventory/src/lib/transform/weapon-curves.ts`).
 *
 * El catalogo puede estar EMBEBIDO en la plantilla o en su archivo vecino
 * (`<nombre>.catalog.json`). Las dos formas valen: lo resuelve `template-io`.
 *
 * QUE ESCRIBE, Y SOLO ESO
 * -----------------------
 *   catalog.curves                  <- la tabla de multiplicadores
 *   catalog.entries[i].stats[stat]  <- { base, curve, ascension?, percent? }
 *
 * NO toca armas que la fuente no conoce ni stats que no vinieron con curva. Los
 * stats que la fuente no trae se conservan: otro proceso pudo calcularlos.
 *
 * Uso:
 *   node tools/apply-weapon-curve-stats.mjs <zenith.json> <arma-curvas.json> [--catalog=<ruta>]
 */
import { cargarInventario } from '../lib/lib.mjs';
import { loadTemplate, loadCatalog, saveCatalog, readJson } from '../lib/template-io.mjs';

const [, , zenithPath, datosPath, flagCatalog] = process.argv;
if (!zenithPath || !datosPath) {
  console.error('Uso: node tools/apply-weapon-curve-stats.mjs <zenith.json> <arma-curvas.json> [--catalog=<ruta>]');
  process.exit(1);
}

const { applyWeaponCurveStats } = await cargarInventario();

const rutaCatalog = flagCatalog?.startsWith('--catalog=') ? flagCatalog.slice('--catalog='.length) : undefined;
const pkg = loadTemplate(zenithPath);
const datos = readJson(datosPath, 'apply-weapon-curve-stats <zenith.json> <arma-curvas.json>');

const origen = loadCatalog(pkg, zenithPath, rutaCatalog);

/**
 * La transformacion trabaja sobre la plantilla, pero el catalogo puede vivir
 * fuera. Se le pasa un envoltorio con el catalogo cargado y se guarda con
 * `saveCatalog`, que lo devuelve a donde estaba.
 */
const envoltorio = {
  extensions: { inventory: { ...pkg.template.extensions.inventory, catalog: origen.catalog } },
};

const { report } = applyWeaponCurveStats(envoltorio, datos);
const destino = saveCatalog(pkg, zenithPath, origen.catalog, origen);

console.log(`catalogo guardado: ${destino}`);
console.log(`curvas escritas en el catalogo: ${report.curvas}`);
console.log(`armas con stats con curva: ${report.armasReescritas}`);
console.log(`armas sin datos en la fuente: ${report.armasSinDatos}`);
console.log(`stats escritos: ${report.statsEscritos.join(', ')}`);
console.log(`armas totales en el catalogo: ${report.armas}`);

if (report.conValorFijo.length) {
  console.log(`\nATENCION: ${report.conValorFijo.length} arma(s) siguen con valor fijo (sin curva):`);
  console.log(`  ${report.conValorFijo.slice(0, 8).join(', ')}`);
}
