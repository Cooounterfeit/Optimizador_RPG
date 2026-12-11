/**
 * Barrido de TODOS los personajes: buscar numeros imposibles.
 *
 * QUE BUSCA
 * ---------
 * Un golpe de 0, un NaN, un ATK invalido o un dano absurdamente mayor que el ATK. No prueba
 * que el numero sea correcto —para eso hace falta el panel de referencia— pero descarta lo
 * que ningun dato del juego puede producir.
 *
 * POR QUE EXISTE
 * --------------
 * En esta sesion salieron seis defectos de calculo, y varios se habrian visto antes con un
 * barrido: un golpe a 0 pasa desapercibido en una suite que solo prueba tres personajes.
 *
 * SOLO UN OBJETIVO POR PERSONAJE
 * ------------------------------
 * `evaluar` resuelve uno por objetivo. Con los 16 de cada personaje, los 131 tardaban mas de
 * 20 minutos; con uno, termina en minutos.
 *
 * Uso:
 *   npx tsx tools/sweep-characters.mjs
 *
 * Sale con codigo 1 si encuentra algo, para poder encadenarlo al cierre de bloque.
 */
import { readFileSync } from 'node:fs';

import { evaluar } from '../libs/core-engine/src/index.ts';
import { hidratarPerfiles, talentContextValues, talentVarsOf } from '../libs/datasets/src/index.ts';
import { hitObjectivesOf } from '../apps/web/src/features/optimizer/hit-objectives.ts';

const leer = (p) => JSON.parse(readFileSync(p, 'utf8'));
const personajes = leer('../Zenith_Optimizer_Datasets/genshin/characters.json');
const talentos = leer('../Zenith_Optimizer_Datasets/genshin/talents.json');
const { template } = hidratarPerfiles(
  leer('apps/web/public/examples/genshin.zenith.json').template,
  personajes,
);

const problemas = [];
let conGolpe = 0;

for (const perfil of template.baseProfiles) {
  const nombre = perfil.name?.split('·')[0]?.trim() ?? perfil.id;

  /** Nivel 90 ascendido: el caso normal de un personaje terminado. */
  const base = { ...perfil.base, level: 90, ascension: 6, constellation: 0,
    talent_auto: 8, talent_skill: 8, talent_burst: 8 };
  const tpl = { ...template, baseProfiles: template.baseProfiles.map((p) => (p.id === perfil.id ? { ...p, base } : p)) };

  let vars;
  try {
    vars = talentVarsOf(talentos, nombre, tpl.talentVars, {
      perfilId: perfil.id, scaling: tpl.statScaling, base, alwaysElemental: tpl.alwaysElemental,
    });
  } catch (e) {
    problemas.push(`${perfil.id}: talentVarsOf lanzo ${e.message.slice(0, 60)}`);
    continue;
  }
  if (!vars.length) { problemas.push(`${perfil.id}: sin variables de talento`); continue; }

  const objetivos = hitObjectivesOf(vars, perfil.id);
  const normal = objetivos.find((o) => o.id.includes('_normal_'));
  if (!normal) { problemas.push(`${perfil.id}: sin golpe normal`); continue; }

  const talentValues = {};
  const entrada = talentos.entries.find((x) => x.name?.split('·')[0]?.trim() === nombre || x.name === nombre);
  for (const v of vars) {
    const [hab, ...resto] = v.path.split('.');
    const q = entrada?.abilities?.[hab]?.params?.find((x) => x.id === resto.join('.'));
    if (q?.values?.length) talentValues[v.path] = q.values;
  }
  if (!Object.keys(talentValues).length) { problemas.push(`${perfil.id}: sin multiplicadores de talento`); continue; }

  /**
   * SOLO el objetivo que se mide.
   *
   * `evaluar` resuelve UNO POR OBJETIVO. Pasandole los 16, cada personaje costaba 16
   * busquedas y los 138 no terminaban en 20 minutos. Con uno, una por personaje.
   */
  const ev = evaluar(
    { ...tpl, objectives: [normal],
      context: { values: { ...(tpl.context?.values ?? {}), ...talentContextValues(tpl.talentVars, vars) }, conditionals: tpl.context?.conditionals ?? {} } },
    [], {}, perfil.id, {},
    { talentValues, context: { talent_level: 8, crit_mode: 1, enemy_level: 100, enemy_res: 10 } },
  );
  if (typeof ev === 'string') { problemas.push(`${perfil.id}: evaluar dijo "${ev.slice(0, 70)}"`); continue; }

  conGolpe++;
  const dano = ev.objetivos[normal.id];
  const atk = ev.vars.get('totalAtk');
  const em = ev.vars.get('emTotal');
  const bono = ev.vars.get('dmgBonusSkill');

  if (typeof dano !== 'number' || !Number.isFinite(dano)) problemas.push(`${perfil.id}: golpe no finito (${dano})`);
  else if (dano <= 0) problemas.push(`${perfil.id}: golpe 0 o negativo (${dano})`);
  else if (!Number.isFinite(atk) || atk <= 0) problemas.push(`${perfil.id}: totalAtk invalido (${atk})`);
  else if (!Number.isFinite(bono)) problemas.push(`${perfil.id}: dmgBonusSkill no finito (${bono})`);
  /** El dano no puede ser mayor que 60x el ATK sin multiplicadores enormes. */
  else if (dano / atk > 60) problemas.push(`${perfil.id}: golpe ${dano.toFixed(0)} es ${(dano / atk).toFixed(0)}x el ATK ${atk.toFixed(0)}`);
}

console.log(`personajes con golpe medido: ${conGolpe} de ${template.baseProfiles.length}`);
console.log(`problemas: ${problemas.length}`);
for (const p of problemas) console.log('  ' + p);

/** Codigo de salida, para encadenarlo al cierre de bloque como `check:genres`. */
process.exit(problemas.length ? 1 : 0);
