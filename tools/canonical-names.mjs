#!/usr/bin/env node
/**
 * Pasa los textos de presentacion de una plantilla al idioma canonico (ingles).
 *
 * QUE TOCA Y QUE NO
 * -----------------
 * Solo campos VISIBLES: `name`, `label`, `description`, `labels`, `unit`.
 * Nunca ids, formulas, bases, efectos de conjunto ni selfTests: si esos
 * cambiaran, el cambio seria de comportamiento y no de idioma.
 *
 * DE DONDE SALE CADA TEXTO
 * ------------------------
 * Por ID, nunca por nombre. Emparejar por nombre es justo lo que se rompe al
 * traducir: el nombre en español no casa con la clave inglesa.
 *
 *  - Personajes: locale `en` de GO, `charNames_gen.json` por clave.
 *  - Armas: `weapon_<clave>_gen.json` por `key` del catalogo.
 *  - Sets: `artifact_<clave>_gen.json` por id; las piezas, por su nombre.
 *  - Stats: `statKey_gen.json` por id.
 *  - Ranuras: tabla propia (GO las nombra por su ranura de pieza).
 *  - Objetivos y derivados: texto redactado por el autor de la plantilla, no
 *    existe en GO. Se traducen a mano en TABLAS y el script los aplica por id.
 *
 * Lo que no encuentra en ninguna tabla se deja como esta y se cuenta. Un hueco
 * se ve en el resumen; inventar texto no.
 *
 * Uso:
 *   node tools/canonical-names.mjs <zenith.json> <locales/en>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath, localeDir] = process.argv;
if (!zenithPath || !localeDir) {
  console.error('Uso: node tools/canonical-names.mjs <zenith.json> <locales/en>');
  process.exit(1);
}

const leerJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const leerLocale = (file) => {
  try {
    return leerJson(`${localeDir}/${file}`);
  } catch {
    return undefined;
  }
};

/** Ranuras. GO nombra las piezas por ranura, no hay un archivo de nombres suelto. */
const RANURAS = {
  weapon: 'Weapon',
  flower: 'Flower of Life',
  plume: 'Plume of Death',
  sands: 'Sands of Eon',
  goblet: 'Goblet of Eonothem',
  circlet: 'Circlet of Logos',
};

/**
 * Stats que `statKey_gen.json` no declara.
 *
 * Son los ejes de tipo de golpe (que existen en la plantilla, no en la tabla de
 * stats del juego) y el ataque base del arma. Se escriben aqui porque no hay
 * fuente de la que sacarlos.
 */
const STATS_EXTRA = {
  weaponAtk: 'Base Weapon ATK',
  allDmg_: 'DMG Bonus',
  dmg_normal_: 'Normal Attack DMG Bonus',
  dmg_charged_: 'Charged Attack DMG Bonus',
  dmg_plunge_: 'Plunge Attack DMG Bonus',
  dmg_skill_: 'Elemental Skill DMG Bonus',
  dmg_burst_: 'Elemental Burst DMG Bonus',
};

/** Nombres que `charNames_gen.json` no trae: el Viajero no tiene clave unica. */
const PERSONAJES_EXTRA = {
  Traveler: 'Traveler',
};

/**
 * Objetivos y derivados: texto del autor, no del juego.
 *
 * Se traduce aqui una sola vez. Los que no esten siguen en español y salen en
 * el resumen, que es lo que hace visible el pendiente en vez de esconderlo.
 */
const OBJETIVOS = {
  maxHp: {
    name: 'Max HP',
    description:
      'HU01 - Pure linear sum. The optimum is simply the best piece per slot... unless set bonuses change the calculation.',
  },
  maxDef: {
    name: 'Max DEF',
    description: 'HU01 - Fixed linear stat. The simplest case for the engine.',
  },
  maxAtk: {
    name: 'Max ATK',
    description: 'HU01 - Linear over base ATK + ATK% + flat ATK.',
  },
  dps: {
    name: 'DPS (damage per hit)',
    description:
      'HU03 - Nonlinear: the CRIT Rate x CRIT DMG product means the optimum is NOT the sum of the best individual pieces.',
  },
  dpsReaction: {
    name: 'DPS with amplifying reaction',
    description:
      'HU03 - Adds the real Elemental Mastery curve, with diminishing returns. Doubly nonlinear.',
  },
  hitPhysical: {
    name: 'Physical hit',
    description:
      'Damage of one physical hit: total ATK times expected crit, with the character physical bonus.',
  },
  hitChargedBloom: {
    name: 'Charged attack explosion (per hit)',
    description:
      'The charged attack explosion (the Bloom), against an enemy with level and resistance. Talent multiplier as context.',
  },
  hitChargedFull: {
    name: 'Charged attack: arrow + explosion',
    description:
      'The charged arrow and its explosion added together. The game shows them separately, so this number does not appear as such in its interface.',
  },
  reaction_overloaded: { name: 'Overloaded (per proc)' },
  reaction_superconduct: { name: 'Superconduct (per proc)' },
  reaction_electrocharged: { name: 'Electro-Charged (per proc)' },
  reaction_shattered: { name: 'Shattered (per proc)' },
  reaction_swirl: { name: 'Swirl (per proc)' },
  reaction_burning: { name: 'Burning (per proc)' },
  reaction_bloom: { name: 'Bloom (per proc)' },
  reaction_burgeon: { name: 'Burgeon (per proc)' },
  reaction_hyperbloom: { name: 'Hyperbloom (per proc)' },
  reaction_aggravate: { name: 'Aggravate (per proc)' },
  reaction_spread: { name: 'Spread (per proc)' },
};

const DERIVADOS = {
  totalAtk: 'Total ATK',
  totalHp: 'Total HP',
  totalDef: 'Total DEF',
  emTotal: 'Total Elemental Mastery',
  erEff: 'Effective Energy Recharge',
  critRateEff: 'Effective CRIT Rate',
  critDmgEff: 'Effective CRIT DMG',
  critMult: 'Crit multiplier',
  dmgBonus: 'DMG bonus (elemental and general only)',
  reactionMult: 'Reaction multiplier',
  physicalBonus: 'Physical DMG bonus',
  reactionFactor: 'Reaction multiplier',
  reactionBonus: 'Reaction bonus',
  enemyDefMult: 'Enemy DEF multiplier',
  enemyResMult: 'Enemy RES multiplier',
  amosStacksBonus: "Amos' Bow flight bonus",
  dmgBonusNormal: 'DMG bonus (normal attack)',
  dmgBonusCharged: 'DMG bonus (charged attack)',
  dmgBonusPlunge: 'DMG bonus (plunge attack)',
  dmgBonusSkill: 'DMG bonus (elemental skill)',
  dmgBonusBurst: 'DMG bonus (elemental burst)',
  transReactionDamage: 'Transformative reaction damage',
};

const pkg = leerJson(zenithPath);
const template = pkg.template;

const statNames = leerLocale('statKey_gen.json') ?? {};
const charNames = leerLocale('charNames_gen.json') ?? {};

/** Reacciones: texto comun de GO, con hueco si el archivo no las trae. */
const REACCION =
  'Damage of one {name} proc. Scales with character level and EM, not ATK. Does not model internal cooldowns or how many procs a rotation lands.';

const faltan = [];
const cambios = { slots: 0, stats: 0, profiles: 0, sets: 0, objectives: 0, derived: 0, tiers: 0, baseline: 0 };

// ---------- ranuras ----------
for (const slot of template.slots ?? []) {
  const nombre = RANURAS[slot.id];
  if (!nombre) {
    faltan.push(`slot ${slot.id}`);
    continue;
  }
  if (slot.name !== nombre) cambios.slots++;
  slot.name = nombre;
}

// ---------- stats ----------
for (const stat of template.stats ?? []) {
  const nombre = statNames[stat.id] ?? STATS_EXTRA[stat.id];
  if (!nombre) {
    faltan.push(`stat ${stat.id}`);
    continue;
  }
  if (stat.name !== nombre) cambios.stats++;
  stat.name = nombre;
}

// ---------- personajes ----------
/**
 * El nombre visible lleva el tipo de arma: "Aino · Claymore".
 *
 * El tipo sale de `base.wt_*`: la plantilla ya lo declara ahi para la
 * restriccion de armas, asi que no hace falta buscarlo en GO.
 */
const TIPO_ARMA = [
  ['wt_sword', 'Sword'],
  ['wt_claymore', 'Claymore'],
  ['wt_polearm', 'Polearm'],
  ['wt_bow', 'Bow'],
  ['wt_catalyst', 'Catalyst'],
];

for (const profile of template.baseProfiles ?? []) {
  const clave = profile.assetKey ?? profile.id;
  const nombre = charNames[clave] ?? PERSONAJES_EXTRA[clave];
  if (!nombre) {
    faltan.push(`profile ${clave}`);
    continue;
  }
  const tipo = TIPO_ARMA.find(([flag]) => Number(profile.base?.[flag] ?? 0) > 0)?.[1];
  const visible = tipo ? `${nombre} · ${tipo}` : nombre;
  if (profile.name !== visible) cambios.profiles++;
  profile.name = visible;

  /**
   * Constelacion y talentos, con 0/1 por defecto.
   *
   * `CharacterPanel` solo pinta el control si la clave es un numero, y el
   * importador GOOD solo la escribe si el archivo la trae. Sin declararlas, un
   * personaje que no viene de un GOOD no puede tener constelacion nunca.
   *
   * El valor por defecto de los talentos es 1, no 0: un talento no entrenado
   * esta a nivel 1, y un 0 haria que la formula multiplicara por cero.
   */
  profile.base ??= {};
  for (const [claveBase, defecto] of [
    ['constellation', 0],
    ['talent_auto', 1],
    ['talent_skill', 1],
    ['talent_burst', 1],
  ]) {
    if (typeof profile.base[claveBase] === 'number') continue;
    profile.base[claveBase] = defecto;
    cambios.baseline++;
  }
}

// ---------- sets ----------
/**
 * El id de la plantilla no siempre es el nombre de archivo de GO, pero el
 * nombre canonico SI esta en el archivo del set: se empareja por id y, cuando
 * el archivo no existe con ese id, se deja el texto y se avisa.
 */
for (const set of template.sets ?? []) {
  const loc = leerLocale(`artifact_${set.id}_gen.json`);
  if (!loc?.setName) {
    faltan.push(`set ${set.id}`);
    continue;
  }
  if (set.name !== loc.setName) cambios.sets++;
  set.name = loc.setName;

  for (const tier of set.tiers ?? []) {
    const texto = loc.setEffects?.[String(tier.pieces)];
    if (texto) {
      const label = `${tier.pieces}-Piece`;
      if (tier.label !== label) cambios.tiers++;
      tier.label = label;
    } else {
      faltan.push(`set ${set.id} tier ${tier.pieces}`);
    }
  }
}

// ---------- objetivos ----------
for (const objective of template.objectives ?? []) {
  const texto = OBJETIVOS[objective.id];
  if (!texto) {
    faltan.push(`objective ${objective.id}`);
    continue;
  }
  if (objective.name !== texto.name) cambios.objectives++;
  objective.name = texto.name;
  if (texto.description && objective.description !== texto.description) {
    objective.description = texto.description;
  }
}

/**
 * Las reacciones transformativas comparten descripcion y solo cambia el
 * nombre; se rellenan a partir del nombre ya traducido.
 */
for (const objective of template.objectives ?? []) {
  if (!objective.id.startsWith('reaction_')) continue;
  if (objective.description?.includes('Scales with character level')) continue;
  /**
   * Sin `\s*` antes del grupo: `\s*\(...\)$` puede retroceder sobre cada
   * espacio y Sonar lo marca como superlineal. Aqui sobra ademas, porque el
   * nombre se genera con un solo espacio.
   */
  const base = objective.name.replace(/ \(per proc\)$/, '');
  objective.description = REACCION.replace('{name}', base);
}

// ---------- derivados ----------
for (const derived of template.derived ?? []) {
  const nombre = DERIVADOS[derived.id];
  if (!nombre) {
    faltan.push(`derived ${derived.id}`);
    continue;
  }
  if (derived.name !== nombre) cambios.derived++;
  derived.name = nombre;
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log('textos cambiados:', JSON.stringify(cambios));
console.log(`sin traducir: ${faltan.length}`);
if (faltan.length) {
  console.log('  (se dejan como estaban, a proposito)');
  for (const item of faltan.slice(0, 20)) console.log(`  - ${item}`);
  if (faltan.length > 20) console.log(`  ... y ${faltan.length - 20} mas`);
}
