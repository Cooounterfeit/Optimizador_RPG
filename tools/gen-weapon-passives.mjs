#!/usr/bin/env node
/**
 * Añade al catalogo de armas sus PASIVAS, resueltas a condicional + stat.
 *
 * Por que resueltas y no como formula: el motor no interpreta textos. Quien
 * conoce el juego decide aqui que condicional enciende cada arma y cuanto suma;
 * el jugador lo ve y puede apagarlo, igual que en el optimizador de referencia.
 *
 * Cada pasiva que depende de una condicion se declara con `cond`, y el
 * condicional se añade al contexto de la plantilla. Las que no dependen de nada
 * van sin `cond` y se suman siempre.
 *
 * Uso:
 *   node tools/gen-weapon-passives.mjs <armas.json> <zenith.json>
 *
 * Escribe los dos archivos en el sitio.
 */
import { loadTemplate, loadCatalog, saveCatalog } from './lib/template-io.mjs';

const [, , armasPath, zenithPath] = process.argv;
if (!armasPath || !zenithPath) {
  console.error('Uso: node tools/gen-weapon-passives.mjs <armas.json> <zenith.json>');
  process.exit(1);
}

/**
 * El paquete se lee y se reescribe; el primer argumento (`armasPath`) se acepta
 * por simetria con los otros generadores, pero las pasivas se declaran aqui: no
 * salen de la DM porque son formulas, no numeros.
 */
const pkg = loadTemplate(zenithPath);
const template = pkg.template;

/**
 * PASIVAS
 * =======
 * Clave: `key` del arma en el catalogo (la del GOOD), no el nombre visible.
 * El nombre se traduce; la clave no.
 *
 * Los valores salen de las descripciones oficiales del juego, no de memoria:
 * `tools/` no los inventa. Cada entrada lleva cuantas condiciones hagan falta.
 *
 * Se resuelven a (condicional, stats) porque el motor solo suma vectores. Lo
 * que NO se puede modelar asi se deja FUERA a proposito y se marca con
 * `notModeled`: fingir que esta modelado seria peor que decir que no.
 */
const PASIVAS = {
  DragonsBane: {
    // +20/24/28/32/36 % de dano contra enemigos con Hydro o Pyro.
    // Es un bono ELEMENTAL, no de tipo de golpe: aplica a todo.
    label: 'Bane of Flame and Water',
    bonuses: [
      { cond: 'vsHydroPyro', statId: 'pyro_dmg_', values: [20, 24, 28, 32, 36] },
    ],
  },
  AmosBow: {
    /**
     * +12/15/18/21/24 % a ataque NORMAL y CARGADO.
     *
     * Va a los dos ejes, no a `allDmg_`: un bono de normal y cargado no debe
     * mejorar la habilidad ni la definitiva. El tramo por tiempo de vuelo
     * (+8 %/0.1 s) va aparte, en el derivado `amosStacksBonus`, porque depende
     * del contexto y no de la pieza.
     */
    label: 'Strong-Willed',
    bonuses: [
      { statId: 'dmg_normal_', values: [12, 15, 18, 21, 24] },
      { statId: 'dmg_charged_', values: [12, 15, 18, 21, 24] },
    ],
    notModeled: 'the +8%/0.1s while the arrow flies (it is a context value, not a piece stat)',
  },
  TheStringless: {
    // +24/30/36/42/48 % a HABILIDAD y DEFINITIVA, no a ataque normal.
    label: 'Arrowless Song',
    bonuses: [
      { statId: 'dmg_skill_', values: [24, 30, 36, 42, 48] },
      { statId: 'dmg_burst_', values: [24, 30, 36, 42, 48] },
    ],
  },
  Rust: {
    /**
     * +40/50/60/70/80 % a NORMAL, -10 % a CARGADO.
     *
     * Antes el +80 % iba a `allDmg_` y con eso Rust ganaba una build de
     * cargado, cuando en realidad la PENALIZA. Con los ejes separados cada
     * bono va a su sitio y el optimizador deja de equivocarse.
     */
    label: 'Rapid Firing',
    bonuses: [
      { statId: 'dmg_normal_', values: [40, 50, 60, 70, 80] },
      { statId: 'dmg_charged_', values: [-10, -10, -10, -10, -10], label: 'charged penalty' },
    ],
  },
  StaffOfHoma: {
    // +20 % HP siempre. El ATQ por HP es dinamico (depende del HP final) y ya
    // lo modela la formula del personaje; aqui solo va el HP fijo.
    label: 'Reckless Cinnabar',
    bonuses: [{ statId: 'hp_', values: [20, 20, 20, 20, 20] }],
    notModeled: 'the ATK from Max HP part',
  },
};

/**
 * Condicionales que las pasivas necesitan.
 *
 * Se añaden APAGADOS (`default: 0`). Una pasiva que exige una condicion no debe
 * contar hasta que el jugador diga que se cumple: encenderla solo puede mejorar,
 * nunca dar una build optimista que no se sostiene.
 */
const CONDICIONALES = {
  vsHydroPyro: 'Fighting a Hydro or Pyro enemy',
};

// --- contexto ---
template.context ??= { values: {}, conditionals: {} };
template.context.conditionals ??= {};
for (const [id, label] of Object.entries(CONDICIONALES)) {
  template.context.conditionals[id] ??= { label, default: 0 };
}

// --- pasivas en el catalogo ---
const origen = loadCatalog(pkg, zenithPath);
const entradas = origen.catalog.entries;
let conPasiva = 0;
const noModeladas = [];

for (const entrada of entradas) {
  /**
   * Se busca por `key`, no por `name`.
   *
   * `name` es texto visible y esta previsto traducirlo; en cuanto sea
   * "Amos' Bow", la busqueda por nombre no encuentra la pasiva y el arma se
   * queda sin ella sin que nada falle. La clave es estable.
   */
  const pasiva = PASIVAS[entrada.key];
  if (!pasiva) continue;
  if (pasiva.notModeled) noModeladas.push(`${entrada.key}: ${pasiva.notModeled}`);

  /**
   * El refinamiento vive en la PIEZA, no en el catalogo. Se guardan los cinco
   * valores y el importador elige el que toca segun el `refinement` del GOOD:
   * guardar uno solo obligaria a cinco entradas por arma.
   */
  entrada.passives = pasiva.bonuses.map((b) => ({
    ...(b.cond ? { cond: b.cond } : {}),
    statId: b.statId,
    values: b.values,
    label: b.label ?? pasiva.label,
  }));
  conPasiva++;
}

const destino = saveCatalog(pkg, zenithPath, origen.catalog, origen);
console.log(`armas con pasiva: ${conPasiva}`);
console.log(`catalogo guardado: ${destino}`);
console.log(`condicionales: ${Object.keys(CONDICIONALES).length}`);
if (noModeladas.length) {
  console.log('');
  console.log('PARTES DE PASIVA QUE NO SE MODELAN (a proposito):');
  for (const n of noModeladas) console.log(`  ${n}`);
}
