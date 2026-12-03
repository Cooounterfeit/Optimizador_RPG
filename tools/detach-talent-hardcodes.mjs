#!/usr/bin/env node
/**
 * Sustituye los multiplicadores de talento cableados por variables de contexto
 * que se resuelven desde el dataset del personaje.
 *
 * QUE ARREGLA
 * -----------
 * Cuatro objetivos llevaban dentro la tabla de UN personaje:
 *
 *   if(skill_tal_charged == 0, 230.4, if(skill_tal_charged == 1, 230.4, 0) + ...)
 *
 * Eso da el dano de ese personaje a TODOS los demas, en silencio. El motor ya
 * sabe resolver un contexto desde el dataset (`context.values[].from`), asi que
 * la plantilla solo tiene que decir de donde sale y la formula usarlo.
 *
 * QUE HACE
 * --------
 *  1. Declara en `context.values` una variable por parametro, con su `from`.
 *     El `default` queda en 0: sin dataset no hay valor, y fingir uno seria
 *     repetir el error que esto elimina.
 *  2. Reescribe la formula del objetivo para usar `ctx_<id>` en lugar de la
 *     tabla. Una formula plana, sin `if` por nivel.
 *  3. Borra las declaraciones viejas (`charged_mult`, `bloom_mult`) que eran
 *     los defaults de un personaje concreto.
 *
 * QUE NO HACE
 * -----------
 * No toca ningun otro objetivo ni derivado. Si un bloque no se reconoce, se
 * deja intacto y se avisa: preferible un hardcodeado a una formula rota.
 *
 * Uso:
 *   node tools/detach-talent-hardcodes.mjs <zenith.json> [--dry]
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath, ...resto] = process.argv;
const dry = resto.includes('--dry');

if (!zenithPath) {
  console.error('Uso: node tools/detach-talent-hardcodes.mjs <zenith.json> [--dry]');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;
t.context ??= { values: {}, conditionals: {} };
t.context.values ??= {};

/**
 * Cada entrada: que objetivo, que variable nueva, de que parametro sale y como
 * queda la formula.
 *
 * LOS NOMBRES SON LOS DE LA FUENTE, no un vocabulario inventado. Cada objetivo
 * modela un ataque CONCRETO de un personaje concreto —el cargado de Ganyu, el
 * salon de Furina, la burst de Bennett—, asi que apuntar a su nombre real es lo
 * honesto: el objetivo dice lo que mide. Un vocabulario generico obligaria a
 * inventar equivalencias que la fuente no hace.
 *
 * Verificado contra el dataset: nivel 10 de Ganyu da 2.304 y 3.9168, que son
 * exactamente los 230.4 y 391.68 que la plantilla tenia cableados.
 */
const CAMBIOS = [
  {
    objetivo: 'hitChargedBloom',
    variable: 'ganyuBloomDmg',
    path: 'normal.Frostflake Arrow Bloom DMG',
    etiqueta: 'Explosion del cargado (personaje que la tenga)',
    formula: 'totalAtk * (1 + dmgBonusCharged/100) * critMult * (ctx_ganyuBloomDmg / 100) * enemyDefMult * enemyResMult * reactionBonus',
  },
  {
    objetivo: 'hitChargedFull',
    variable: 'ganyuChargedDmg',
    path: 'normal.Frostflake Arrow DMG',
    etiqueta: 'Flecha del cargado (personaje que la tenga)',
    formula: 'totalAtk * (1 + dmgBonusCharged/100) * critMult * ((ctx_ganyuChargedDmg + ctx_ganyuBloomDmg) / 100) * enemyDefMult * enemyResMult * reactionBonus',
  },
  {
    objetivo: 'furinaSalon',
    variable: 'furinaSalonDmg',
    path: 'skill.Gentilhomme Usher DMG',
    etiqueta: 'Dano de los miembros del salon (escala con vida)',
    formula: 'totalHp * (1 + dmgBonus/100) * critMult * (ctx_furinaSalonDmg / 100) * enemyDefMult * enemyResMult * reactionBonus',
  },
  {
    objetivo: 'bennettBurst',
    variable: 'bennettBurstDmg',
    path: 'burst.Skill DMG',
    etiqueta: 'Dano de la burst',
    formula: 'totalAtk * (1 + dmgBonus/100) * critMult * (ctx_bennettBurstDmg / 100) * enemyDefMult * enemyResMult * reactionBonus',
  },
];

let aplicados = 0;
const avisos = [];

for (const c of CAMBIOS) {
  const obj = (t.objectives ?? []).find((o) => o.id === c.objetivo);
  if (!obj) {
    avisos.push(`${c.objetivo}: no existe, se omite`);
    continue;
  }

  /** Solo se sustituye si de verdad tenia una tabla: si no, se deja. */
  const teniaTabla = /==\s*\d+/.test(obj.formula ?? '');
  if (!teniaTabla) {
    avisos.push(`${c.objetivo}: ya no tiene tabla cableada, se omite`);
    continue;
  }

  t.context.values[c.variable] = {
    label: c.etiqueta,
    default: 0,
    min: 0,
    max: 5000,
    from: { dataset: 'talents', path: c.path },
  };

  obj.formula = c.formula;
  aplicados++;
  console.log(`  ${c.objetivo.padEnd(20)} -> ctx_${c.variable}  (${c.path})`);
}

/**
 * Las dos declaraciones que eran el default de un personaje concreto. Se borran
 * porque su valor pasa a venir del dataset; dejarlas seria conservar el numero
 * equivocado con otro nombre.
 */
for (const viejo of ['charged_mult', 'bloom_mult']) {
  if (t.context.values[viejo]) {
    delete t.context.values[viejo];
    console.log(`  borrado context.values.${viejo} (era un default por personaje)`);
  }
}

/** Y los condicionales de nivel de talento, que ya no usa nadie. */
for (const k of Object.keys(t.context.conditionals ?? {})) {
  if (/^skill_tal_/.test(k)) {
    delete t.context.conditionals[k];
    console.log(`  borrado context.conditionals.${k}`);
  }
}

/** Un barrido final: si queda una tabla, se dice. */
const restantes = [...(t.objectives ?? []), ...(t.derived ?? [])].filter((b) =>
  /==\s*\d+/.test(b.formula ?? ''),
);
if (restantes.length) {
  console.log(`\nAVISO: ${restantes.length} bloque(s) siguen con comparacion de nivel:`);
  for (const r of restantes) console.log(`  ${r.id}`);
}

if (!dry) writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`\nobjetivos convertidos: ${aplicados}/${CAMBIOS.length}`);
for (const a of avisos) console.log(`  ${a}`);
console.log(dry ? '(dry-run) no se escribio nada' : `plantilla escrita: ${zenithPath}`);
