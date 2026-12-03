/**
 * Talentos de personaje con niveles 1-10, como en GO.
 *
 * Que son: en Genshin, el ataque normal, la habilidad y la explosion tienen un
 * multiplicador que sube con el nivel de talento. Publicar `charged_mult` como
 * una CONSTANTE es lo que hacia que en GO subir el talento cambiara el numero y
 * aqui no pasara nada.
 *
 * Como se conecta: el motor expone el rango elegido como `skill_<id>`, asi que
 * el multiplicador pasa a ser una tabla indexada por esa variable.
 *
 * DE DONDE SALEN LOS NUMEROS:
 *  - El valor de nivel 1 es el que YA tenia la plantilla (`ctx_charged_mult` =
 *    230.4, `ctx_bloom_mult` = 391.68). No se toca: es dato del juego.
 *  - Los niveles 2-10 se obtienen multiplicando por la curva estandar de
 *    talentos de Genshin, que es la misma para casi todas las habilidades:
 *    1.000 1.075 1.150 1.250 1.325 1.400 1.500 1.575 1.650 1.750
 *  - Comprobacion: 230.4 x 1.75 = 403.2, que es el multiplicador del disparo
 *    cargado de Ganyu a talento 10.
 *
 * LIMITE: la curva es la estandar, no la tabla exacta de cada habilidad. Donde
 * el juego se desvia (pocas habilidades lo hacen) el numero queda cerca pero no
 * exacto. Se dice aqui para que nadie lo tome por dato duro.
 *
 * Uso:
 *   node tools/add-talents.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-talents.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const t = pkg.template;

/** Curva estandar de talentos 1..10 (relativa al nivel 1). */
const CURVA = [1, 1.075, 1.15, 1.25, 1.325, 1.4, 1.5, 1.575, 1.65, 1.75];

/**
 * Tabla de validos a partir del valor de nivel 1.
 *
 * El lenguaje de formulas no tiene arrays, asi que cada nivel se resuelve con
 * un `if` comparando el rango elegido. Se redondea a 2 decimales: mas precision
 * es falsa, porque la curva de la que salen tambien lo es.
 */
const tabla = (id, base) =>
  CURVA.map(
    (factor, i) => `if(skill_${id} == ${i + 1}, ${Number((base * factor).toFixed(2))}, 0)`,
  ).join(' + ');

const ctx = t.context?.values ?? {};
const baseAim = ctx.charged_mult?.default ?? 230.4;
const baseBloom = ctx.bloom_mult?.default ?? 391.68;

console.log(`base nivel 1: aimed=${baseAim} bloom=${baseBloom}`);
console.log(`nivel 10:     aimed=${(baseAim * 1.75).toFixed(2)} bloom=${(baseBloom * 1.75).toFixed(2)}`);

t.skillTrees = [
  {
    id: 'talents',
    name: 'Talents',
    description:
      'Normal attack talent levels. They set the damage multipliers used by the charged attack objectives.',
    nodes: [
      {
        id: 'tal_charged',
        name: 'Charged aimed shot',
        description: `Multiplier of the aimed charged shot: ${baseAim}% at level 1, ${(baseAim * 1.75).toFixed(1)}% at level 10.`,
        maxRank: 10,
        type: 'Talent',
        category: 'Normal attack',
      },
      {
        id: 'tal_bloom',
        name: 'Frostflake bloom',
        description: `Multiplier of the charged shot explosion: ${baseBloom}% at level 1, ${(baseBloom * 1.75).toFixed(1)}% at level 10.`,
        maxRank: 10,
        type: 'Talent',
        category: 'Normal attack',
      },
    ],
  },
];

/**
 * El multiplicador de contexto se sustituye por la tabla del talento.
 *
 * Se conserva `ctx_*` declarado (otros objetivos pueden usarlo) pero estos dos
 * objetivos pasan a leer el talento elegido. Si el jugador no elige ninguno, el
 * rango vale 0 y la suma da 0: por eso se deja el valor de nivel 1 como
 * respaldo con `if(skill_x == 0, base, ...)`.
 */
const conRespaldo = (id, base) =>
  `if(skill_${id} == 0, ${base}, ${tabla(id, base)})`;

t.objectives = t.objectives.map((o) => {
  if (!o.formula.includes('ctx_bloom_mult')) return o;
  return {
    ...o,
    formula: o.formula
      .replaceAll('ctx_bloom_mult', `(${conRespaldo('tal_bloom', baseBloom)})`)
      .replaceAll('ctx_charged_mult', `(${conRespaldo('tal_charged', baseAim)})`),
  };
});

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const objetivo = t.objectives.find((o) => o.id === 'hitChargedBloom');
console.log('');
console.log('formula resultante (recorte):');
console.log('  ' + String(objetivo?.formula).slice(0, 200) + '...');
console.log(`talentos: ${t.skillTrees[0].nodes.length} nodos, maxRank 10`);
