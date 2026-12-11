#!/usr/bin/env node
/**
 * Mete en la plantilla los tres huecos que faltaban para comparar con GO.
 *
 *  1. DEFENSA y RESISTENCIA del enemigo. Sin ellas el dano sale 2.3x alto:
 *     son un factor de 0.487 * 0.9 = 0.44.
 *  2. Shimenawa 4 piezas (+50 % a cargado), como escalon con condicional.
 *  3. Los tramos de Amos por carga (8 %/0.1 s, hasta 5).
 *
 * Los tres son DATOS y formulas cortas; el motor no cambia.
 *
 * Uso:
 *   node tools/add-enemy-and-sets.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-enemy-and-sets.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

// ---------------------------------------------------------------- contexto ---
t.context ??= { values: {}, conditionals: {} };
t.context.values ??= {};
t.context.conditionals ??= {};

/**
 * Nivel del personaje y del enemigo.
 *
 * La defensa del enemigo en Genshin no es un stat: es una formula con los dos
 * niveles. Se declaran como contexto porque son fijos durante una busqueda y
 * no pertenecen al personaje.
 */
t.context.values.char_level = {
  label: 'Character level',
  default: 90,
  min: 1,
  max: 100,
};
t.context.values.enemy_level = {
  label: 'Enemy level',
  default: 100,
  min: 1,
  max: 200,
};
t.context.values.enemy_res = {
  label: 'Enemy resistance to the element (%)',
  default: 10,
  min: -100,
  max: 100,
};

// ---------------------------------------------------------------- derivados ---
const derived = t.derived ?? [];

/**
 * DEF = (nivel_personaje + 100) / (nivel_personaje + 100 + nivel_enemigo + 100)
 *
 * Verificado contra GO: con 90 y 100 da 48.70 %, que es lo que publica su panel.
 * El `min(1, ...)` no hace falta porque el denominador siempre es mayor, pero se
 * deja el cociente tal cual para que la formula se lea igual que en el juego.
 */
const defMult = {
  id: 'enemyDefMult',
  name: 'Enemy DEF multiplier',
  formula: '(ctx_char_level + 100) / (ctx_char_level + 100 + ctx_enemy_level + 100)',
};

/**
 * RES: el juego trata la resistencia en TRES tramos, no en uno.
 *
 *   RES < 0      -> 1 - RES/2      (por debajo de 0 solo cuenta la mitad)
 *   0 <= RES < 75 -> 1 - RES
 *   RES >= 75    -> 1 / (1 + 4*RES)
 *
 * Verificado contra la nota del propio GO: "Genshin Impact halves resistance
 * shred values below 0 %". Simplificar a `1 - RES/100` daria de mas en cuanto
 * la resistencia baje de 0, que es justo lo que hacen los sets y personajes
 * que reducen resistencia.
 */
const resMult = {
  id: 'enemyResMult',
  name: 'Enemy RES multiplier',
  formula:
    'if(ctx_enemy_res < 0, 1 - ctx_enemy_res / 200, if(ctx_enemy_res < 75, 1 - ctx_enemy_res / 100, 1 / (1 + 4 * ctx_enemy_res / 100)))',
};

for (const d of [defMult, resMult]) {
  const i = derived.findIndex((x) => x.id === d.id);
  if (i >= 0) derived[i] = d;
  else derived.push(d);
}

/**
 * Tramo de Amos por tiempo de vuelo: +8 % por cada 0.1 s, hasta 5 cargas.
 *
 * Se escribe como derivado que se SUMA a `allDmg_` y no como pasiva de la pieza
 * por una razon: la pasiva es del arma que se lleva puesta, pero el valor
 * (cuantas cargas) es de la situacion de la build entera, no de la pieza. Como
 * pasiva de la pieza habria que meter 6 variantes del mismo arma, una por carga.
 *
 * R1 da 8 % por carga; el refinamiento escala hacia arriba, asi que el jugador
 * ajusta el multiplicador si tiene otra refinacion.
 */
const amosTramo = {
  id: 'amosStacksBonus',
  name: "Amos' Bow flight bonus",
  formula: 'ctx_amos_stacks * 8',
};
{
  const i = derived.findIndex((x) => x.id === amosTramo.id);
  if (i >= 0) derived[i] = amosTramo;
  else derived.push(amosTramo);
}
t.derived = derived;

/**
 * `dmgBonus` suma el tramo de Amos.
 *
 * Se hace reescribiendo el derivado y no añadiendo otro: el bono de dano es UN
 * numero, y tener dos ("dmgBonus" y "dmgBonusConAmos") obligaria a que cada
 * formula nueva eligiera cual usar. Con el tramo dentro, todas lo ven.
 *
 * La comprobacion evita duplicarlo si se ejecuta dos veces.
 */
const dmg = t.derived.find((d) => d.id === 'dmgBonus');
if (dmg && !dmg.formula.includes('amosStacksBonus')) {
  dmg.formula = `${dmg.formula} + amosStacksBonus`;
}
/**
 * Shimenawa 4 piezas: +50 % a ataque normal y cargado durante 10 s, a cambio de
 * 15 de energia.
 *
 * Se modela como `effects` (suma a `allDmg_`) y NO con contexto: la formula no
 * cambia, solo el bono. El condicional queda para la UI —el jugador decide si
 * gasto la energia— pero el motor no necesita particionar por el.
 */
const shime = t.sets?.find((s) => s.id === 'ShimenawasReminiscence');
if (shime) {
  if (!shime.tiers.some((x) => x.pieces === 4)) {
    shime.tiers.push({
      pieces: 4,
      label: '4 piezas',
      effects: { allDmg_: 50 },
    });
  }
} else {
  console.warn('AVISO: no encontre ShimenawasReminiscence; no se toco el set.');
}

// ------------------------------------------------------- Amos: tramo por cargas ---
/**
 * El tramo de Amos depende del TIEMPO DE VUELO de la flecha: +8 % por cada
 * 0.1 s hasta 5 veces. No es un stat de la pieza, es un valor del contexto que
 * vale para toda la build, porque la pasiva es del arma que se lleva puesta.
 *
 * Se declara como contexto numerico 0..5 y el catalogo puede referenciarlo.
 */
t.context.values.amos_stacks = {
  label: "Amos' Bow stacks (0-5)",
  default: 0,
  min: 0,
  max: 5,
};

/**
 * Modo de critico: promedio o golpe critico garantizado.
 *
 * GO tiene ese selector y cambia el numero: un golpe que critica vale
 * (1 + CD), y el promedio vale (1 + CR*CD). Con 59 % de CR y 174 % de CD la
 * diferencia es de 2.04 a 2.75, un 35 %.
 *
 * Se declara como contexto y `critMult` lo lee. Sin esto, el unico modo posible
 * era el promedio, y comparar contra "Golpe critico" de GO daba un error
 * enorme que no era del motor.
 */
t.context.values.crit_mode = {
  label: 'Crit mode',
  default: 0,
  min: 0,
  max: 1,
  options: [
    { label: 'Average damage', value: 0 },
    { label: 'Critical hit', value: 1 },
  ],
};

/** El critico, segun el modo. */
const critMult = {
  id: 'critMult',
  name: 'Crit multiplier',
  formula:
    'if(ctx_crit_mode >= 0.5, 1 + critDmgEff / 100, 1 + (critRateEff / 100) * (critDmgEff / 100))',
};
{
  const i = derived.findIndex((x) => x.id === critMult.id);
  if (i >= 0) derived[i] = critMult;
  else derived.push(critMult);
}
t.derived = derived;

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log('contexto añadido:', ['char_level', 'enemy_level', 'enemy_res', 'amos_stacks'].join(', '));
console.log('derivados añadidos:', [defMult.id, resMult.id].join(', '));
console.log(`Shimenawa: ${shime ? shime.tiers.map((x) => x.pieces + 'pc').join(' y ') : 'no encontrado'}`);
console.log('');
console.log('comprobacion: DEF con niveles 90/100 =', ((90 + 100) / (90 + 100 + 100 + 100) * 100).toFixed(2), '%  (GO: 48.70 %)');
