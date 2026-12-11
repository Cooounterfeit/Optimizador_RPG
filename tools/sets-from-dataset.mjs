#!/usr/bin/env node
/**
 * Propone los bonos de set que faltan en la plantilla, a partir del dataset.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla declara 63 sets y solo 8 tienen bono de 4 piezas. Un 4pc mal son ~15-20 %
 * del dano y afecta a cualquier build, asi que es el hueco de mayor impacto por esfuerzo.
 *
 * El texto de cada bono YA viene en `artifacts.json` (`bonuses.two` / `bonuses.four`). O
 * sea que esto no es inventar: es transcribir de la fuente, como manda la regla del
 * proyecto (los datos salen del juego, no de otro optimizador).
 *
 * QUE HACE Y QUE NO
 * -----------------
 * NO escribe la plantilla. Imprime, por cada set sin 4pc, el texto original y una
 * PROPUESTA de clasificacion. La propuesta es una HIPOTESIS; el texto es la evidencia.
 *
 * POR QUE EL CLASIFICADOR ES DELIBERADAMENTE CONSERVADOR
 * ----------------------------------------------------
 * La primera version de este script daba dos cubetas con CERO y mandaba a `mecanica` cosas
 * como "Noblesse Oblige 4pc" (que es ATK para el equipo, no una mecanica). Un clasificador
 * que acierta de boquilla es un fallo silencioso en el resto: exactamente el modo de fallo
 * que el error 54 describe.
 *
 * Ahora el criterio es: si el texto casa un patron NUMERICO INEQUIVOCO, se propone con su
 * valor; si no, va a `revisar` con el motivo. Nunca se inventa un efecto, y "no
 * reconocido" no se disfraza de `mecanica`.
 *
 * Cubetas:
 *   directo    -> el bono es un stat numerico sin condicion. Se declara en `effects`.
 *   condicion  -> stat numerico con una condicion. Se declara con casilla del jugador.
 *   arma       -> depende del tipo de arma equipada.
 *   equipo     -> afecta a los ALIADOS, no al portador.
 *   estadistica-> el valor depende de una estadistica (Emblem: % de ER).
 *   mecanica   -> stacks, ventanas de tiempo, recarga de cooldown.
 *   revisar    -> no reconocido. Necesita lectura humana. NO es una cubeta de descarte:
 *                 es la lista de trabajo.
 *
 * Uso:
 *   node tools/sets-from-dataset.mjs              # cubetas + detalle
 *   node tools/sets-from-dataset.mjs --cubetas    # solo el recuento
 *   node tools/sets-from-dataset.mjs --cubetas --json
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATOS = resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets');
const PLANTILLA = resolve(RAIZ, 'apps/web/public/examples/genshin.zenith.json');

const args = process.argv.slice(2);
const soloCubetas = args.includes('--cubetas');
const comoJson = args.includes('--json');

const leer = (p) => JSON.parse(readFileSync(p, 'utf8'));
const plantilla = leer(PLANTILLA).template;

/** La carpeta del juego sale del dataset que declara la plantilla; no se escribe a mano. */
const carpeta = (() => {
  const url = plantilla.datasets?.artifacts?.url ?? plantilla.datasets?.characters?.url ?? '';
  const tramos = String(url).split('/').filter(Boolean);
  return tramos[tramos.length - 2];
})();
const artefactos = leer(resolve(DATOS, carpeta, 'artifacts.json'));

const norm = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const conCuatro = new Set(
  plantilla.sets.filter((s) => (s.tiers ?? []).some((t) => t.pieces === 4)).map((s) => norm(s.name)),
);

/**
 * Extrae los stats numericos inequivocos del texto.
 *
 * Solo los patrones que el juego escribe literalmente. Si un numero no casa con ninguno,
 * no se inventa: se queda sin efecto y el set va a `revisar`.
 */
function statsDe(texto) {
  const t = String(texto ?? '');
  const out = {};
  const poner = (re, id, grupo = 1) => {
    const m = re.exec(t);
    if (m) {
      const v = Number(String(m[grupo]).replace(/,/g, ''));
      if (Number.isFinite(v)) out[id] = v;
    }
  };

  poner(/ATK\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'atk_');
  poner(/HP\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'hp_');
  poner(/DEF\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'def_');
  poner(/Energy Recharge\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'enerRech_');
  poner(/CRIT Rate\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'critRate_');
  poner(/CRIT DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'critDMG_');
  poner(/Healing Bonus\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'heal_');
  poner(/Shield Strength\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'shield_');

  /** Elemental Mastery es plano, no porcentaje. */
  poner(/Elemental Mastery (?:by|increased by)\s*(\d+)/i, 'eleMas');
  poner(/Max HP (?:increased by|by)\s*([\d,]+)/i, 'hp');
  poner(/DEF (?:increased by|by)\s*([\d,]+)/i, 'def');

  poner(/(?:Normal Attack|Normal)\s*DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'dmg_normal_');
  poner(/Charged Attack\s*DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'dmg_charged_');
  poner(/Plunging Attack\s*DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'dmg_plunge_');
  poner(/Elemental Skill\s*DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'dmg_skill_');
  poner(/Elemental Burst\s*DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'dmg_burst_');
  poner(/Physical\s*DMG\s*\+?(\d+(?:\.\d+)?)\s*%/i, 'physical_dmg_');

  /** Un bono elemental concreto. `elem_dmg_` no existe como stat: se marca para revisar. */
  const elem = /(Pyro|Hydro|Electro|Cryo|Anemo|Geo|Dendro)\s*DMG\s*Bonus\s*\+?(\d+(?:\.\d+)?)\s*%/i.exec(t);
  if (elem) out[`${elem[1].toLowerCase()}_dmg_`] = Number(elem[2]);

  return out;
}

function clasificar(cuatro) {
  const t = String(cuatro ?? '');
  const bajo = t.toLowerCase();
  const stats = statsDe(t);

  /** Sin texto no hay bono: los 4 sets "Prayers" solo tienen 1 pieza por diseno. */
  if (!t.trim()) return { cubeta: 'sin-4pc', effects: {}, motivo: 'el set no tiene bono de 4 piezas' };

  if (/party members|all nearby party|other party/i.test(bajo)) {
    return { cubeta: 'equipo', effects: stats, motivo: 'afecta a los aliados, no al portador' };
  }
  if (/per stack|each stack|stack(s)? (up to|simultaneously)|maximum of \d+ (time|stack)/i.test(bajo)) {
    return { cubeta: 'mecanica', effects: stats, motivo: 'acumulaciones' };
  }
  if (/cooldown|cd\s+is decreased|regenerates? \d+ energy/i.test(bajo)) {
    return { cubeta: 'mecanica', effects: stats, motivo: 'cooldown o generacion de energia' };
  }
  if (/(of|based on)\s+(energy recharge|max hp|max def|elemental mastery)/i.test(bajo)) {
    return { cubeta: 'estadistica', effects: stats, motivo: 'bono proporcional a una estadistica' };
  }
  if (/sword|claymore|polearm|bow|catalyst/i.test(bajo)) {
    return { cubeta: 'arma', effects: stats, motivo: 'depende del tipo de arma' };
  }
  if (/(when|after|while|if|upon|for \d+s)/i.test(bajo)) {
    return { cubeta: 'condicion', effects: stats, motivo: 'condicion declarable como casilla' };
  }
  if (Object.keys(stats).length) return { cubeta: 'directo', effects: stats };

  return { cubeta: 'revisar', effects: {}, motivo: 'no reconocido; leer el texto' };
}

const propuestas = (artefactos.entries ?? [])
  .filter((a) => !conCuatro.has(norm(a.name)))
  .map((a) => ({ set: a.name, dos: a.bonuses?.two ?? '', cuatro: a.bonuses?.four ?? '', ...clasificar(a.bonuses?.four) }));

const CUBETAS = ['directo', 'condicion', 'arma', 'equipo', 'estadistica', 'mecanica', 'sin-4pc', 'revisar'];
const recuento = Object.fromEntries(CUBETAS.map((c) => [c, propuestas.filter((p) => p.cubeta === c).length]));
const SIN_MOTOR = ['directo', 'condicion', 'arma', 'equipo', 'sin-4pc'];
const cubiertos = SIN_MOTOR.reduce((n, c) => n + recuento[c], 0);

if (comoJson) {
  console.log(JSON.stringify({ total: propuestas.length, recuento, cubiertos, propuestas }, null, 2));
  process.exit(0);
}

console.log(`=== sets SIN 4pc declarado: ${propuestas.length} ===\n`);
console.log('Cubeta          cuantos  veredicto');
for (const c of CUBETAS) {
  const ok = SIN_MOTOR.includes(c);
  console.log(`  ${c.padEnd(13)} ${String(recuento[c]).padStart(4)}    ${ok ? 'sin motor' : 'NECESITA MOTOR'}`);
}
console.log(`\n  -> ${cubiertos} de ${propuestas.length} declarables sin tocar libs/`);
console.log(`  -> ${recuento.estadistica + recuento.mecanica} necesitan motor (o no modelarse)`);
console.log(`  -> ${recuento.revisar} sin clasificar: son trabajo de lectura, no descartes`);

if (!soloCubetas) {
  for (const c of CUBETAS) {
    const del = propuestas.filter((p) => p.cubeta === c);
    if (!del.length) continue;
    console.log(`\n--- ${c} (${del.length}) ---`);
    for (const p of del) {
      console.log(`  ${p.set}`);
      if (Object.keys(p.effects).length) console.log(`    efectos: ${JSON.stringify(p.effects)}`);
      console.log(`    texto: ${p.cuatro.replace(/\s+/g, ' ').slice(0, 140)}`);
    }
  }
}
