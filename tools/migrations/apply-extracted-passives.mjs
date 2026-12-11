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
import { loadTemplate, loadCatalog, saveCatalog, readJson } from '../lib/template-io.mjs';

const [, , passivesPath, zenithPath] = process.argv;
if (!passivesPath || !zenithPath) {
  console.error('Uso: node tools/apply-extracted-passives.mjs <passives.json> <zenith.json>');
  process.exit(1);
}

const extraido = readJson(passivesPath, 'apply-extracted-passives <passives.json> <zenith.json>');
const pkg = loadTemplate(zenithPath);
const t = pkg.template;
const origen = loadCatalog(pkg, zenithPath);
const catalogo = origen.catalog;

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
let anotadas = 0;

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
  if (!datos) {
    sinDatos++;
    continue;
  }
  if (A_MANO.has(entrada.key)) {
    respetadas++;
    continue;
  }

  /**
   * Un arma puede traer `notModeled` SIN `bonuses`: el extractor no pudo
   * traducir ningun bono, pero si sabe por que. Esa nota tiene que llegar al
   * catalogo igual, porque es lo que la interfaz muestra al jugador para que
   * entienda por que el arma no suma.
   *
   * Antes solo se copiaba dentro de la rama con `bonuses`, asi que 57 armas se
   * quedaban sin su nota y aparecian como si simplemente no aportaran nada.
   */
  if (!datos.bonuses) {
    if (datos.notModeled) {
      entrada.notModeled = datos.notModeled;
      anotadas++;
    }
    sinDatos++;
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
/** Contadores que no declararon tope y caen al valor por defecto. */
const sinTope = [];

for (const cond of extraido.condicionales) {
  if (cargas.has(cond)) {
    /**
     * El tope sale de la propia formula: GO lo declara en
     * `allNumConditionals(key, true, 0, N)`.
     *
     * Antes se ponia 10 a todas. Eso es falso en las dos direcciones: Whiteblind
     * solo acumula 4 (permitia 6 de mas) y Akuoumaru depende del 360 % del ATK
     * del equipo (se quedaba en 10, perdiendo el bono real).
     *
     * Y se CORRIGE aunque el contador ya exista: habia un `continue` si
     * `values[cond]` ya estaba, que impedia actualizar el rango en cualquier
     * reejecucion. Los contadores creados por la version anterior (todos con
     * max 10) se quedaban asi para siempre aunque ahora se sepa su tope. El
     * `min`/`max` es dato, no estado del jugador; del previo solo se conserva
     * el `label`.
     */
    const tope = extraido.topes?.[cond];
    if (!tope) sinTope.push(cond);
    const previo = t.context.values[cond];
    t.context.values[cond] = {
      label: previo?.label ?? `${cond.replace(/^w_/, '')} stacks`,
      default: previo?.default ?? 0,
      min: tope?.min ?? 0,
      max: tope?.max ?? 10,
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

const destino = saveCatalog(pkg, zenithPath, catalogo, origen);

console.log(`pasivas aplicadas del extractor: ${aplicadas}`);
console.log(`catalogo guardado: ${destino}`);
console.log(`respetadas (escritas a mano): ${respetadas}`);
console.log(`armas sin datos: ${sinDatos}`);
console.log(`notas "no modelado" escritas: ${anotadas}`);
console.log(`interruptores declarados: ${interruptores}`);
console.log(`contadores de cargas declarados: ${contadores}`);
if (sinTope.length) {
  console.log(`  sin tope declarado (usan 10): ${sinTope.length} -> ${sinTope.slice(0, 6).join(', ')}`);
}
console.log(`total armas con pasiva: ${catalogo.entries.filter((e) => e.type === 'weapon' && e.passives?.length).length}`);
console.log(`total armas con nota: ${catalogo.entries.filter((e) => e.type === 'weapon' && e.notModeled).length}`);
