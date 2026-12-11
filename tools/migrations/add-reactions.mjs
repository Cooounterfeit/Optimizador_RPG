/**
 * Reacciones transformativas
 * ==========================
 * GO modela 14; ZO solo tenia amplificadoras (melt/vaporize). Las
 * transformativas no son codigo del motor: son DATOS, y entran por el mismo
 * camino que las amplificadoras — un valor de contexto y formulas derivadas.
 *
 * Formula del juego, para una reaccion transformativa:
 *
 *   dano = multiplicador_de_nivel * multiplicador_de_reaccion
 *          * (1 + 2.78 * EM / (EM + 1400)) * bonus_de_reaccion
 *          * resistencias
 *
 * `multiplicador_de_nivel` depende del nivel del personaje (90 -> 1446.85).
 * Se deja como valor de contexto para que se pueda cambiar sin tocar formulas.
 *
 * Que se modela y que no:
 *
 *  - SE modela el dano de la reaccion con su curva de maestria y su resistencia.
 *  - NO se modela el ICD (internal cooldown) ni cuantas veces procede por
 *    rotacion: eso depende de la rotacion y no cabe en una busqueda por build.
 *    Se documenta en la descripcion del objetivo.
 *
 * Uso:
 *   node tools/add-reactions.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-reactions.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

/**
 * Multiplicadores de reaccion del juego.
 *
 * Los que dependen del elemento que dispara se resuelven con dos opciones en el
 * contexto en vez de duplicar la formula: `reaction_base` es el multiplicador
 * base (2 para overloaded, 3 para burgeon...) y `reaction_scales_with_em` dice
 * si lleva la curva de maestria (las de dendro y las nuevas si, superconduct no
 * en la practica).
 */
const REACCIONES = [
  { id: 'overloaded', label: 'Overloaded', base: 2 },
  { id: 'superconduct', label: 'Superconduct', base: 0.5 },
  { id: 'electrocharged', label: 'Electro-Charged', base: 1.2 },
  { id: 'shattered', label: 'Shattered', base: 1.5 },
  { id: 'swirl', label: 'Swirl', base: 0.6 },
  { id: 'burning', label: 'Burning', base: 0.25 },
  { id: 'bloom', label: 'Bloom', base: 2 },
  { id: 'burgeon', label: 'Burgeon', base: 3 },
  { id: 'hyperbloom', label: 'Hyperbloom', base: 3 },
  { id: 'aggravate', label: 'Aggravate', base: 1.15 },
  { id: 'spread', label: 'Spread', base: 1.25 },
];

t.context ??= { values: {}, conditionals: {} };
t.context.values ??= {};

/**
 * Se anade SOLO lo que falta: si el autor ya declaro `reaction_base`, su valor
 * manda. Volver a escribirlo convertiria una plantilla afinada en una generica.
 */
const anadir = (id, def) => {
  if (!t.context.values[id]) t.context.values[id] = def;
};

anadir('reaction_base', {
  label: 'Transformative reaction multiplier',
  default: 2,
  min: 0,
  max: 4,
  /**
   * Se declara UN multiplicador representativo, no una opcion por reaccion:
   * varias reacciones comparten multiplicador (Overloaded, Bloom y Burgeon valen
   * 2, 2 y 3), asi que un desplegable por reaccion tendria valores repetidos —
   * y `option key={option.value}` en React exige valores unicos.
   *
   * El multiplicador de cada reaccion va fijado en su propio objetivo, que es
   * donde no puede confundirse.
   */
});

anadir('level_multiplier', {
  label: 'Level multiplier (1446.85 at Lv. 90)',
  default: 1446.85,
  min: 0,
  max: 3000,
});

/**
 * Las derivadas. Se usan los nombres que ya existen para no romper objetivos
 * previos: `emTotal` es la maestria final y `reactionMult` la curva de maestria
 * que ya usaban las amplificadoras.
 */
t.derived ??= [];

const tiene = (id) => t.derived.some((d) => d.id === id);

if (!tiene('transReactionDamage')) {
  t.derived.push({
    id: 'transReactionDamage',
    name: 'Transformative reaction damage',
    /**
     * El dano NO escala con el ATK: escala con el nivel del personaje y la
     * maestria. Por eso no aparece `totalAtk` aqui, y ese es justo el punto que
     * hace que una build de EM valga para estas reacciones.
     */
    formula:
      'ctx_level_multiplier * ctx_reaction_base * (1 + 2.78 * emTotal / (emTotal + 1400)) * (1 + dmgBonus / 100) * enemyResMult',
  });
}

/**
 * Un objetivo por reaccion, para poder maximizar "cual es la mejor build para
 * hyperbloom" y no solo "para dano de golpe".
 */
t.objectives ??= [];
for (const reaccion of REACCIONES) {
  const id = `reaction_${reaccion.id}`;
  if (t.objectives.some((o) => o.id === id)) continue;
  t.objectives.push({
    id,
    name: `${reaccion.label} (per proc)`,
    description: `Damage of one ${reaccion.label} proc. Scales with character level and EM, not ATK. Does not model internal cooldowns or how many procs a rotation lands.`,
    kind: 'nonlinear',
    /**
     * El multiplicador de la reaccion se fija en la formula y no se lee del
     * contexto: un objetivo llamado "Hyperbloom" que se pudiera convertir en
     * "Superconduct" con un desplegable seria una trampa.
     */
    formula: `ctx_level_multiplier * ${reaccion.base} * (1 + 2.78 * emTotal / (emTotal + 1400)) * (1 + dmgBonus / 100) * enemyResMult`,
  });
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`contexto: +reaction_base, +level_multiplier`);
console.log(`derivada: ${tiene('transReactionDamage') ? 'transReactionDamage' : '(ya existia)'}`);
console.log(`objetivos de reaccion: ${REACCIONES.length}`);
console.log('  ' + REACCIONES.map((r) => r.id).join(', '));
console.log('');
console.log('LIMITE: no se modela el ICD ni cuantas veces procede por rotacion.');
