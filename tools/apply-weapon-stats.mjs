#!/usr/bin/env node
/**
 * Mete los stats REALES de la DM en las entradas del catalogo, y el TIPO de arma.
 *
 * Antes todas las armas tenian `base: 1` con la misma curva, asi que el motor
 * las veia identicas y la dominancia tiraba 448 de 449. Y todas decian
 * `type: "weapon"`, asi que un personaje con lanza podia equipar un arco.
 *
 * Uso:
 *   node tools/apply-weapon-stats.mjs <_dm> <zenith.json>
 *
 * Depende de `demo/public/examples/genshin.weapon-stats.json`, que genera
 * `gen-weapon-stats.mjs` a partir de los mismos archivos de la DM.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , dmDir, zenithPath] = process.argv;
if (!dmDir || !zenithPath) {
  console.error('Uso: node tools/apply-weapon-stats.mjs <_dm> <zenith.json>');
  process.exit(1);
}

const leer = (name) => JSON.parse(readFileSync(join(dmDir, `${name}.json`), 'utf8'));
const armas = leer('WeaponExcelConfigData');

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const catalogo = pkg.template.extensions.inventory.catalog;

/**
 * Tipo de arma de la DM al flag de la plantilla.
 *
 * Es lo que impide que un personaje de lanza lleve un arco: el motor ya sabe
 * hacer cumplir `requires` contra el perfil base, y los perfiles declaran
 * `wt_polearm: 1`, `wt_bow: 0`...
 */
const ARMA_A_FLAG = {
  WEAPON_SWORD_ONE_HAND: 'wt_sword',
  WEAPON_CLAYMORE: 'wt_claymore',
  WEAPON_POLE: 'wt_polearm',
  WEAPON_BOW: 'wt_bow',
  WEAPON_CATALYST: 'wt_catalyst',
};

/** id numerico -> `AmosBow`. */
const idmap = JSON.parse(
  readFileSync(
    join(
      '..',
      'genshin-optimizer',
      'libs/gi/dm/src/dm/weapon/WeaponExcelConfigData_idmap_gen.json',
    ),
    'utf8',
  ),
);

/** nombre -> stats calculados por `gen-weapon-stats.mjs`. */
const statsPorNombre = JSON.parse(
  readFileSync('demo/public/examples/genshin.weapon-stats.json', 'utf8'),
);

/**
 * Tipo de arma por nombre. Se toma de la DM y no de `weapon-stats.json` para no
 * tener dos verdades sobre el mismo dato.
 */
const tipoPorNombre = new Map(
  armas.map((w) => [idmap[String(w.id)], w.weaponType]).filter(([nombre]) => Boolean(nombre)),
);

let aplicadas = 0;
let conTipo = 0;
const faltan = [];

for (const entrada of catalogo.entries) {
  if (entrada.type !== 'weapon') continue;

  /**
   * Se busca por `key`, no por `name`.
   *
   * Hoy coinciden (`name === key` en las 166 entradas), pero `name` es texto
   * visible y esta previsto traducirlo: en cuanto pase a "Amos' Bow", buscar
   * por nombre devuelve `undefined` y el script escribe `{}` sin fallar. La
   * clave no cambia nunca.
   */
  const reales = statsPorNombre[entrada.key];
  if (!reales) {
    faltan.push(entrada.key);
    continue;
  }

  /**
   * Stats fijos a su valor de nv90. El catalogo sabe interpolar con `curve`,
   * pero cada arma usa una de las 18 curvas de la DM; guardar la curva real y
   * dejar que interpole es lo que queda pendiente para que nv40 sea exacto.
   */
  entrada.stats = {};
  for (const [statId, valor] of Object.entries(reales.level90)) {
    entrada.stats[statId] = { value: valor };
  }
  entrada.rarity = reales.rarity;

  const flag = ARMA_A_FLAG[tipoPorNombre.get(entrada.key)];
  if (flag) {
    entrada.requires = { [flag]: 1 };
    conTipo++;
  }
  aplicadas++;
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
console.log(`stats aplicados: ${aplicadas}`);
console.log(`con tipo de arma: ${conTipo}`);
if (faltan.length) {
  console.log(`sin datos (${faltan.length}): ${faltan.slice(0, 6).join(', ')}`);
}
