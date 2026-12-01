#!/usr/bin/env node
/**
 * Mete en el catalogo las pasivas extraidas de GO.
 *
 * QUE HACE CON LO QUE NO SE PUDO TRADUCIR
 * ---------------------------------------
 * Nada. Un arma sin pasiva traducida se queda como estaba —con su ataque y su
 * substat, que son reales— y NO se le inventa un bono. Es peor un bono falso
 * que ninguno: el falso hace que el optimizador elija mal y el jugador no puede
 * saberlo.
 *
 * Los condicionales que las pasivas necesitan se declaran APAGADOS, para que el
 * jugador decida cuando se cumplen. Encenderlos solo puede mejorar una build,
 * nunca dar un numero optimista que no se sostiene.
 *
 * Uso:
 *   node tools/apply-extracted-passives.mjs <passives.json> <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , passivesPath, zenithPath] = process.argv;
if (!passivesPath || !zenithPath) {
  console.error('Uso: node tools/apply-extracted-passives.mjs <passives.json> <zenith.json>');
  process.exit(1);
}

const extraido = JSON.parse(readFileSync(passivesPath, 'utf8'));
const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;
const catalogo = t.extensions.inventory.catalog;

/**
 * Las pasivas escritas a mano mandan.
 *
 * Son las que estan verificadas contra el juego y contra GO (Amos, Rust,
 * Stringless, DragonsBane, Homa). Si se sobrescribieran con las extraidas, se
 * perderia esa verificacion y podria colarse un error que ya estaba resuelto.
 *
 * Se comparan por clave de arma, que es el espacio en el que estan indexadas
 * tanto la salida del extractor como las entradas del catalogo.
 */
const A_MANO = new Set(['AmosBow', 'Rust', 'TheStringless', 'DragonsBane', 'StaffOfHoma']);

let aplicadas = 0;
let respetadas = 0;
let sinDatos = 0;

for (const entrada of catalogo.entries) {
  if (entrada.type !== 'weapon') continue;

  /**
   * Se busca por `key`, no por `name`.
   *
   * `genshin.passives.json` viene indexado por la clave del arma (sale del
   * nombre del archivo de formula en GO), no por su nombre visible. Mientras
   * `name === key` daba igual; con los nombres traducidos, buscar por `name`
   * deja todas las armas sin pasiva sin que nada falle.
   */
  const datos = extraido.armas[entrada.key];
  if (!datos?.bonuses) {
    sinDatos++;
    continue;
  }
  if (A_MANO.has(entrada.key)) {
    respetadas++;
    continue;
  }

  entrada.passives = datos.bonuses.map((b) => ({
    ...(b.cond ? { cond: b.cond } : {}),
    ...(b.porCarga ? { porCarga: true } : {}),
    statId: b.statId,
    values: b.values,
  }));
  aplicadas++;

  // Se guarda lo que NO se modelo, para que la UI pueda decirlo.
  if (datos.notModeled) entrada.notModeled = datos.notModeled;
}

/**
 * Condicionales: se declaran todos los que las pasivas usan, apagados.
 *
 * IMPORTANTE — dos clases distintas:
 *
 *  - INTERRUPTOR (`conditionals`): dos estados, 0 o 1. Es lo que necesita una
 *    pasiva del tipo "si el enemigo esta afectado por Hydro".
 *  - CARGAS (`values`): un numero, 0..N. Kagura's Verity da +12 % POR carga, y
 *    meterlo como interruptor la dejaria en "+12 % o nada", perdiendo hasta el
 *    triple del bono.
 *
 * El nombre lleva el arma (`w_Rust`) porque el condicional es SUYO: encenderlo
 * solo tiene sentido si esa arma esta equipada.
 */
t.context ??= { values: {}, conditionals: {} };
t.context.conditionals ??= {};
t.context.values ??= {};

const cargas = new Set(extraido.porCarga ?? []);
let interruptores = 0;
let contadores = 0;

for (const cond of extraido.condicionales) {
  if (cargas.has(cond)) {
    /**
     * Contador de cargas. El tope sale de la propia formula: GO declara el
     * maximo en `allNumConditionals(key, true, 0, N)`. Sin ese dato se usa 10,
     * que cubre todas las armas del juego (AlleyHunter usa 10).
     */
    if (t.context.values[cond]) continue;
    t.context.values[cond] = {
      label: `${cond.replace(/^w_/, '')} stacks`,
      default: 0,
      min: 0,
      max: 10,
    };
    contadores++;
    // Un condicional no deberia estar a la vez en las dos listas.
    delete t.context.conditionals[cond];
    continue;
  }

  if (t.context.conditionals[cond]) continue;
  t.context.conditionals[cond] = {
    label: `${cond.replace(/^w_/, '')} passive active`,
    default: 0,
  };
  interruptores++;
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`pasivas aplicadas del extractor: ${aplicadas}`);
console.log(`respetadas (escritas a mano): ${respetadas}`);
console.log(`armas sin datos: ${sinDatos}`);
console.log(`interruptores declarados: ${interruptores}`);
console.log(`contadores de cargas declarados: ${contadores}`);
console.log(`total armas con pasiva: ${catalogo.entries.filter((e) => e.type === 'weapon' && e.passives?.length).length}`);
