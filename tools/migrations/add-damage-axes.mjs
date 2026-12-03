#!/usr/bin/env node
/**
 * Anade los EJES DE TIPO DE DANO a la plantilla.
 *
 * EL PROBLEMA
 * -----------
 * ZO tenia un solo cajon, `allDmg_`, que suma a TODOS los golpes. Pero en el
 * juego un bono es "a este tipo de golpe": Rust da +80 % a ataque NORMAL y
 * -10 % a CARGADO; Amos da +12 % a normal y cargado; Stringless da +48 % a
 * habilidad y definitiva.
 *
 * Con un solo cajon, el +80 % de Rust entraba tambien en el ataque cargado, y
 * el resultado fue falso: ZO dijo que Rust ganaba una build de cargado cuando
 * en realidad la penaliza.
 *
 * LA SOLUCION
 * -----------
 * Un cajon por tipo. Y en vez de que el jugador encienda interruptores, cada
 * OBJETIVO usa el derivado que le toca:
 *
 *   dmgBonus          -> solo elemental + general (sin tipo de golpe)
 *   dmgBonusNormal    -> lo anterior + dmg_normal_   + Amos por cargas
 *   dmgBonusCharged   -> lo anterior + dmg_charged_  + Amos por cargas
 *   dmgBonusSkill     -> lo anterior + dmg_skill_
 *   dmgBonusBurst     -> lo anterior + dmg_burst_
 *   dmgBonusPlunge    -> lo anterior + dmg_plunge_
 *
 * Asi `hitChargedBloom` usa `dmgBonusCharged` y Rust aporta su -10 %. Y un
 * buscador de ataque normal usa `dmgBonusNormal` y Rust aporta su +80 %. Sin
 * que el jugador tenga que saber nada.
 *
 * POR QUE ESTO LO PUEDE HACER UN MAESTRO
 * --------------------------------------
 * No hay codigo nuevo: son stats y derivados, que se editan en los bloques
 * "Stats" y "Derived" del editor. Este script hace lo mismo para poder repetirlo.
 *
 * Uso:
 *   node tools/add-damage-axes.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-damage-axes.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

// ------------------------------------------------------------------ stats ---
/**
 * Los cinco ejes de golpe. `percent` porque son bonos.
 *
 * El prefijo y el guion bajo final siguen la convencion de la plantilla
 * (`allDmg_`, `pyro_dmg_`): el guion bajo marca porcentual.
 */
const EJES = [
  { id: 'dmg_normal_', name: 'Bono Dano Ataque Normal', unit: 'percent' },
  { id: 'dmg_charged_', name: 'Bono Dano Ataque Cargado', unit: 'percent' },
  { id: 'dmg_plunge_', name: 'Bono Dano Ataque en Caida', unit: 'percent' },
  { id: 'dmg_skill_', name: 'Bono Dano Habilidad Elemental', unit: 'percent' },
  { id: 'dmg_burst_', name: 'Bono Dano Definitiva', unit: 'percent' },
];

t.stats ??= [];
let anadidos = 0;
for (const eje of EJES) {
  if (t.stats.some((s) => s.id === eje.id)) continue;
  t.stats.push(eje);
  anadidos++;
}

// --------------------------------------------------------------- derivados ---
const derived = t.derived ?? [];
const porId = new Map(derived.map((d, i) => [d.id, i]));

const poner = (d) => {
  const i = porId.get(d.id);
  if (i === undefined) {
    derived.push(d);
    porId.set(d.id, derived.length - 1);
  } else {
    derived[i] = d;
  }
};

/**
 * La base: lo que suma SIEMPRE, sea cual sea el tipo de golpe.
 *
 * Es el `dmgBonus` de antes, quitando el tramo de Amos: el de Amos bonifica
 * normal y cargado, no habilidad ni definitiva, asi que no puede estar aqui.
 */
const BASE =
  'allDmg_ + physical_dmg_ * base_sel_physical + pyro_dmg_ * base_sel_pyro + ' +
  'hydro_dmg_ * base_sel_hydro + electro_dmg_ * base_sel_electro + ' +
  'cryo_dmg_ * base_sel_cryo + anemo_dmg_ * base_sel_anemo + ' +
  'geo_dmg_ * base_sel_geo + dendro_dmg_ * base_sel_dendro';

/** `dmgBonus` se queda como la base pura: la usan los objetivos genericos. */
poner({
  id: 'dmgBonus',
  name: 'DMG bonus (elemental and general only)',
  formula: BASE,
});

/**
 * Un derivado por tipo de golpe.
 *
 * El tramo de Amos (8 % por cada 0.1 s de vuelo) solo entra en normal y
 * cargado, que es donde su pasiva aplica. Meterlo en todos seria darle a Amos
 * un bono en habilidades que no tiene.
 */
poner({
  id: 'dmgBonusNormal',
  name: 'DMG bonus (normal attack)',
  formula: `${BASE} + dmg_normal_ + amosStacksBonus`,
});
poner({
  id: 'dmgBonusCharged',
  name: 'DMG bonus (charged attack)',
  formula: `${BASE} + dmg_charged_ + amosStacksBonus`,
});
poner({
  id: 'dmgBonusPlunge',
  name: 'DMG bonus (plunge attack)',
  formula: `${BASE} + dmg_plunge_`,
});
poner({
  id: 'dmgBonusSkill',
  name: 'DMG bonus (elemental skill)',
  formula: `${BASE} + dmg_skill_`,
});
poner({
  id: 'dmgBonusBurst',
  name: 'DMG bonus (elemental burst)',
  formula: `${BASE} + dmg_burst_`,
});

t.derived = derived;

// -------------------------------------------------------------- objetivos ---
/**
 * Cada objetivo apunta al derivado de su tipo.
 *
 * Los genericos (`dps`, `dpsReaction`) usan `dmgBonus` a secas: sin saber que
 * golpe se mide, sumar un eje seria inventar. Un Maestro que quiera un objetivo
 * de ataque normal copia `hitChargedBloom` y cambia el derivado.
 */
const objetivos = t.objectives ?? [];
const CAMBIO = new Map([
  ['hitChargedBloom', 'dmgBonusCharged'],
  ['hitChargedFull', 'dmgBonusCharged'],
]);

for (const o of objetivos) {
  const nuevo = CAMBIO.get(o.id);
  if (!nuevo) continue;
  if (o.formula.includes('dmgBonusCharged')) continue;
  o.formula = o.formula.replace(/dmgBonus(?!\w)/g, nuevo);
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`ejes anadidos: ${anadidos} de ${EJES.length}`);
console.log(`stats totales: ${t.stats.length}`);
console.log(`derivados de golpe: ${['dmgBonusNormal', 'dmgBonusCharged', 'dmgBonusPlunge', 'dmgBonusSkill', 'dmgBonusBurst'].join(', ')}`);
console.log('objetivos que usan eje de cargado:', [...CAMBIO.keys()].join(', '));
