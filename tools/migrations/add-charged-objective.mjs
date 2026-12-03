#!/usr/bin/env node
/**
 * Añade a la plantilla el objetivo de ataque cargado con reaccion.
 *
 * Por que hacía falta: los objetivos existentes (`dps`, `dpsReaction`) no
 * llevan el MULTIPLICADOR DEL TALENTO. Para un personaje cuyo dano depende de
 * una habilidad concreta —el cargado de Ganyu, que ademas explota— eso da el
 * mismo numero para cualquier personaje: la formula mide "cuanto ataque
 * tienes", no "cuanto pega este golpe".
 *
 * El multiplicador entra como VALOR DEL CONTEXTO y no como constante de la
 * formula. Asi vale para cualquier personaje y habilidad, que es lo que hace
 * ZO: el Maestro declara el numero de su juego y no hay codigo por personaje.
 *
 * Multiplicadores de Ganyu a talento 10, del juego:
 *   flecha cargada (nivel 2): 2.304
 *   explosion (Bloom):        3.9168
 *
 * Uso:
 *   node tools/add-charged-objective.mjs <zenith.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , zenithPath] = process.argv;
if (!zenithPath) {
  console.error('Uso: node tools/add-charged-objective.mjs <zenith.json>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const template = pkg.template;

/**
 * Valores del contexto que el objetivo necesita.
 *
 * `charged_mult` y `bloom_mult` son el multiplicador del talento. Se declaran
 * con rango 0..10 para que un valor absurdo se recorte en vez de romper la
 * busqueda.
 */
template.context ??= { values: {}, conditionals: {} };
template.context.values ??= {};

template.context.values.charged_mult = {
  label: 'Charged attack multiplier (%)',
  default: 230.4,
  min: 0,
  max: 1000,
};
template.context.values.bloom_mult = {
  label: 'Charged attack explosion multiplier (%)',
  default: 391.68,
  min: 0,
  max: 2000,
};

/**
 * `reactionType` elige que reaccion amplificadora se aplica.
 *
 *   0 = ninguna
 *   1 = vaporizado (Hydro sobre Pyro) o derretido (Pyro sobre Cryo): x1.5
 *   2 = vaporizado (Pyro sobre Hydro) o derretido (Cryo sobre Pyro): x2.0
 *
 * La curva de Maestria Elemental es la misma; lo que cambia es el factor.
 */
template.context.values.reaction_type = {
  label: 'Amplifying reaction',
  default: 1,
  min: 0,
  max: 2,
  options: [
    { label: 'None', value: 0 },
    { label: 'Melt / Vaporize x1.5', value: 1 },
    { label: 'Melt / Vaporize x2.0', value: 2 },
  ],
};

/**
 * `reactionBonus` = factor de la reaccion x curva de maestria.
 *
 * Se escribe como DERIVADO y no dentro del objetivo para que la UI pueda
 * mostrarlo y para no repetir la curva en cada objetivo que la use.
 */
const derived = template.derived ?? [];
const nuevosDerivados = [
  {
    id: 'reactionFactor',
    name: 'Reaction multiplier',
    /**
     * Factor de la reaccion antes de la maestria: x1.5 (Melt Pyro-sobre-Cryo o
     * Vaporize Hydro-sobre-Pyro) o x2.0 (las inversas). Se escribe con `if` y
     * no con una tabla porque el lenguaje ya tiene `if` y una tabla obligaria a
     * declarar un rango que el motor tendria que interpretar.
     */
    formula: 'if(ctx_reaction_type == 1, 1.5, if(ctx_reaction_type == 2, 2, 1))',
  },
  {
    id: 'reactionBonus',
    name: 'Reaction bonus',
    /**
     * IMPORTANTE — estaba mal.
     *
     * La version anterior era `1 + (factor - 1) * curva`: eso da 1.21 para
     * melt 1.5x, cuando el valor correcto es 2.13.
     *
     * La formula del juego multiplica, no suma:
     *
     *   bono = factor * (1 + 2.78 * EM / (EM + 1400))
     *
     * Comprobado con GO: 1.5 * (1 + 2.78*249.44/(249.44+1400)) = 2.13, que es
     * exactamente el "Melt 150% * Base Amplifying 142.0%" de su desglose.
     */
    formula: 'reactionFactor * (1 + (2.78 * emTotal) / (emTotal + 1400))',
  },
];

for (const d of nuevosDerivados) {
  /**
   * Se SOBRESCRIBE si existe: una version anterior de estos derivados tenia la
   * formula del bono de reaccion mal, y dejarla puesta haria que regenerar no
   * arreglara nada.
   */
  const i = derived.findIndex((x) => x.id === d.id);
  if (i >= 0) derived[i] = d;
  else derived.push(d);
}
template.derived = derived;

/**
 * El objetivo: dano de la EXPLOSION del ataque cargado.
 *
 * IMPORTANTE — lo que esta mal en la version anterior:
 *
 * La version anterior sumaba los dos multiplicadores: `(flecha + explosion)`.
 * Pero GO, cuando dices "dano de explosion de escarcha de flecha helada",
 * calcula SOLO la explosion: 391.7 %. Sumarlos daba 622.08 %, un 1.588x de mas.
 *
 * Verificado: 2202.01 * 2.246 * 2.747 * 3.9168 * 0.487 * 0.9 * 1.5 * 1.42
 * = 49679, contra los 49686 de GO (0.01 %).
 *
 * Si alguien quiere el golpe completo (flecha + explosion) es OTRO objetivo,
 * porque el juego los muestra por separado: son dos numeros, no uno.
 */
const objetivo = {
  id: 'hitChargedBloom',
  name: 'Charged attack explosion (per hit)',
  kind: 'nonlinear',
  monotonic: true,
  decimals: 0,
  description:
    'La explosion del ataque cargado (el Bloom), contra un enemigo con nivel y resistencia. Multiplicador del talento como contexto.',
  formula:
    'totalAtk * (1 + dmgBonus/100) * critMult * (ctx_bloom_mult / 100) * enemyDefMult * enemyResMult * reactionBonus',
};

/**
 * Y el golpe completo, para quien lo quiera: flecha + explosion.
 *
 * Es un objetivo APARTE porque el juego no lo muestra junto: su panel separa
 * "Dano de flecha helada" de "Dano de explosion de escarcha". Mezclarlos en uno
 * daria un numero que no aparece en ninguna pantalla del juego.
 */
const golpeCompleto = {
  id: 'hitChargedFull',
  name: 'Charged attack: arrow + explosion',
  kind: 'nonlinear',
  monotonic: true,
  decimals: 0,
  description:
    'La flecha cargada y su explosion sumadas. El juego las muestra por separado, asi que este numero no aparece tal cual en su interfaz.',
  formula:
    'totalAtk * (1 + dmgBonus/100) * critMult * ((ctx_charged_mult + ctx_bloom_mult) / 100) * enemyDefMult * enemyResMult * reactionBonus',
};

const objetivos = template.objectives ?? [];
for (const o of [objetivo, golpeCompleto]) {
  const i = objetivos.findIndex((x) => x.id === o.id);
  if (i >= 0) objetivos[i] = o;
  else objetivos.push(o);
}
template.objectives = objetivos;

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
console.log(`objetivos: ${objetivo.id}, ${golpeCompleto.id}`);
console.log(`derivados nuevos: ${nuevosDerivados.map((d) => d.id).join(', ')}`);
console.log(`valores de contexto: ${Object.keys(template.context.values).join(', ')}`);
