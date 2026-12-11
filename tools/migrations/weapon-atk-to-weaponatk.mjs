#!/usr/bin/env node
/**
 * El ataque del arma va a `weaponAtk`, no a `atk`.
 *
 * POR QUE ESTO ESTABA MAL
 * -----------------------
 * La formula de ataque del juego es:
 *
 *   ATQ = (ATQ_personaje + ATQ_arma) * (1 + ATQ%) + ATQ_plano
 *
 * Es decir: el ataque base del arma SE MULTIPLICA por los porcentajes, igual
 * que el del personaje. Pero el catalogo lo metia en `atk`, que es la suma
 * PLANA, y la formula lo leia de `weaponAtk`, que nadie rellenaba.
 *
 * Resultado medido: con Amos nv90 (608 de ataque) el motor daba ATQ 1327 en vez
 * de 2201, porque los 608 puntos entraban en el termino equivocado y encima
 * `weaponAtk` valia 0.
 *
 * LA REGLA
 * --------
 * Un arma aporta:
 *   - su ataque base -> `weaponAtk`  (se multiplica por ATQ%)
 *   - su substat     -> su stat      (normalmente `atk_`, que ya es un porcentaje)
 *
 * Uso:
 *   node tools/weapon-atk-to-weaponatk.mjs <zenith.json>
 */
import { loadTemplate, loadCatalog, saveCatalog } from '../lib/template-io.mjs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/weapon-atk-to-weaponatk.mjs <zenith.json>');
  process.exit(1);
}

const pkg = loadTemplate(zenithPath);
const origen = loadCatalog(pkg, zenithPath);
const catalogo = origen.catalog;

let movidas = 0;

/**
 * En el catalogo, `atk` de un arma es su ATAQUE BASE: se mueve a `weaponAtk`.
 *
 * Solo se tocan entradas de tipo arma. Un artefacto con `atk` (la pluma) sigue
 * en `atk`, que para el es correcto: su ataque es plano y no se multiplica.
 */
for (const entrada of catalogo.entries) {
  if (entrada.type !== 'weapon') continue;
  if (!entrada.stats?.atk) continue;

  entrada.stats.weaponAtk = entrada.stats.atk;
  delete entrada.stats.atk;
  movidas++;
}

const destino = saveCatalog(pkg, zenithPath, catalogo, origen);
console.log(`armas movidas de atk a weaponAtk: ${movidas}`);
console.log(`catalogo guardado: ${destino}`);

// Por `key`: el nombre visible se traduce y este mensaje dejaria de encontrar
// la muestra sin avisar de que el script si hizo su trabajo.
const muestra = catalogo.entries.find((e) => e.key === 'AmosBow');
console.log('AmosBow ahora:', JSON.stringify(muestra?.stats));
