/**
 * Fase 8 — comparacion ZO contra GO, con el MOTOR REAL.
 *
 * QUE HACE
 * --------
 * Toma un personaje del GOOD, importa su equipamiento con el importador real,
 * proyecta el perfil a su nivel, genera los objetivos de golpe con las funciones
 * de la app y llama a `solve()`. El numero que sale es el del producto, no el de
 * una formula copiada aqui.
 *
 * POR QUE NO REPLICA LA FORMULA
 * -----------------------------
 * Un script que recalculase `atk x crit x bono x multiplicador` mediria SU formula,
 * no la del optimizador. Si el motor cambia, el script seguiria dando el numero
 * viejo y la comparacion pareceria correcta. Aqui se llama al mismo `solve()` que
 * usa la app.
 *
 * QUE NO PUEDE HACER TODAVIA
 * --------------------------
 * GO no esta ejecutado en esta maquina: no hay proceso que devuelva su numero. El
 * lado ZO se mide; el de GO se deja con la forma exacta del dato que falta.
 * Inventarlo seria el fallo que este plan existe para evitar.
 *
 * USO
 * ---
 *   node tools/compare-go.mjs [perfil] [habilidad] [indiceGolpe]
 *   GO_DANO=1234 node tools/compare-go.mjs Eula normal 0
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluar } from '../libs/core-engine/src/lib/evaluar.ts';
import { projectProfile } from '../libs/core-engine/src/lib/leveling.ts';
import { hidratarPerfiles, talentVarsOf, talentContextValues } from '../libs/datasets/src/index.ts';
import { hitObjectivesOf } from '../apps/web/src/features/optimizer/hit-objectives.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DATOS = path.resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets', 'genshin');
/**
 * El GOOD: el de la maquina del autor si esta, y si no el fixture del repo.
 * En CI no existe `../GOOD_solicitado.json`.
 */
const GOOD = [
  path.resolve(RAIZ, '..', 'GOOD_solicitado.json'),
  path.join(RAIZ, 'apps', 'web', 'tests', 'fixtures', 'good.json'),
].find((p) => fs.existsSync(p));
const PLANTILLA = path.join(RAIZ, 'apps', 'web', 'public', 'examples', 'genshin.zenith.json');

const leer = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const normalizar = (t) => String(t).toLowerCase().replace(/\s+/g, '');

const perfilBuscado = process.argv[2] ?? 'Eula';
const habilidad = process.argv[3] ?? 'normal';
const indiceGolpe = Number(process.argv[4] ?? 0);

// ---------------------------------------------------------------- datos
const good = leer(GOOD);
const talentos = leer(path.join(DATOS, 'talents.json'));
const personajes = leer(path.join(DATOS, 'characters.json'));
const cruda = leer(PLANTILLA).template;

const enGood = (good.characters ?? []).find(
  (c) => normalizar(c.key) === normalizar(perfilBuscado) || normalizar(c.id) === normalizar(perfilBuscado),
);
if (!enGood) {
  console.error(`"${perfilBuscado}" no esta en el GOOD.`);
  process.exit(1);
}

/**
 * La plantilla publicada NO lleva `base`: los stats viven en `characters.json`.
 * Se hidrata, que es lo que hace la app, o el elemento sale siempre fisico.
 */
const { template: plantilla, report } = hidratarPerfiles(cruda, personajes);
const perfil = plantilla.baseProfiles.find(
  (p) => normalizar(p.id) === normalizar(perfilBuscado) || normalizar(p.name.split('·')[0]) === normalizar(perfilBuscado),
);
if (!perfil) {
  console.error(`"${perfilBuscado}" no esta en la plantilla (${report.hidratados} hidratados).`);
  process.exit(1);
}

// ---------------------------------------------------------------- perfil proyectado
const nivel = enGood.level ?? 90;
const { base: baseProyectada } = projectProfile(plantilla, perfil, nivel);

/** Variables de talento del personaje, ya con su elemento y su stat resueltos. */
const variables = talentVarsOf(talentos, perfil.name.split('·')[0].trim(), plantilla.talentVars, {
  perfilId: perfil.id,
  scaling: plantilla.statScaling,
  base: baseProyectada,
  infusions: plantilla.infusions,
});

const objetivos = hitObjectivesOf(variables, perfil.id);
if (objetivos.length === 0) {
  console.error('No se genero ningun objetivo de golpe: revisa talentVars en la plantilla.');
  process.exit(1);
}

/** Los de la habilidad pedida, en el orden del dataset. */
const deLaHabilidad = objetivos.filter((o) => o.id.includes(`_${habilidad}_`));
const elegido = deLaHabilidad[indiceGolpe] ?? deLaHabilidad[0];
if (!elegido) {
  console.error(`No hay golpes de "${habilidad}" para ${perfilBuscado}.`);
  process.exit(1);
}

/** Multiplicadores al nivel de talento que dice el GOOD, con el desfase 1..15. */
const talentValues = {};
for (const v of variables) {
  const [hab, ...resto] = v.path.split('.');
  const entrada = talentos.entries.find((e) => normalizar(e.name) === normalizar(perfil.name.split('·')[0]));
  const p = entrada?.abilities?.[hab]?.params?.find((x) => x.id === resto.join('.'));
  if (p?.values?.length) talentValues[v.path] = p.values;
}

const campo = habilidad === 'normal' ? 'auto' : habilidad;
const nivelTalento = enGood.talent?.[campo] ?? 1;

// ---------------------------------------------------------------- peticion al motor
const templateConGolpes = {
  ...plantilla,
  objectives: [elegido, ...plantilla.objectives],
  context: {
    values: { ...(plantilla.context?.values ?? {}), ...talentContextValues(plantilla.talentVars, variables) },
    conditionals: plantilla.context?.conditionals ?? {},
  },
  baseProfiles: plantilla.baseProfiles.map((p) => (p.id === perfil.id ? { ...p, base: baseProyectada } : p)),
};

/**
 * El inventario: solo lo que NO esta equipado en otro, mas lo de este personaje.
 * Es la misma regla que aplica la app antes de buscar.
 */
const items = (good.artifacts ?? [])
  .filter((a) => !a.location || normalizar(a.location) === normalizar(perfilBuscado))
  .map((a, i) => {
    const stats = {};
    for (const s of a.substats ?? []) stats[s.key] = (stats[s.key] ?? 0) + s.value;
    return {
      id: a.id ?? `art-${i}`,
      slot: a.slotKey,
      setId: a.setKey ?? null,
      name: `${a.setKey ?? a.slotKey} +${a.level ?? 0}`,
      level: a.level ?? 0,
      rarity: a.rarity ?? 5,
      mainStatKey: a.mainStatKey,
      stats: { ...(a.mainStatKey ? { [a.mainStatKey]: 1 } : {}), ...stats },
    };
  });

/** Un arma de la ficha, o ninguna: el GOOD trae `weapons` con `location`. */
const arma = (good.weapons ?? []).find((w) => normalizar(w.location) === normalizar(perfilBuscado));
if (arma) {
  items.push({
    id: arma.id ?? 'arma',
    slot: 'weapon',
    setId: null,
    name: arma.key ?? 'weapon',
    level: arma.level ?? 90,
    rarity: arma.rarity ?? 5,
    stats: { weaponAtk: 1 },
  });
}

/**
 * NO se optimiza: se EVALUA la build que el jugador lleva puesta.
 *
 * Optimizar exploraria las 2.594 piezas del inventario para encontrar la mejor
 * combinacion, que es otra pregunta (y tarda minutos). Aqui se mide el dano de
 * ESTE golpe con ESTE equipo, que es lo comparable contra GO.
 */
const eq = {};
for (const a of good.artifacts ?? []) {
  if (normalizar(a.location) !== normalizar(perfilBuscado)) continue;
  eq[a.slotKey] = a.id;
}

let evaluacion = null;
try {
  evaluacion = evaluar(
    templateConGolpes,
    items,
    eq,
    perfil.id,
    {},
    { talentValues, context: { talent_level: nivelTalento } },
  );
} catch (causa) {
  console.error(`El motor fallo: ${causa.message}`);
  process.exit(1);
}

if (typeof evaluacion === 'string') {
  console.error(`No se pudo evaluar: ${evaluacion}`);
  process.exit(1);
}

// ---------------------------------------------------------------- salida
console.log('=== Fase 8: ZO <-> GO ===\n');
console.log(`  personaje:  ${perfilBuscado}`);
console.log(`  ficha:      nivel ${nivel}, ascension ${enGood.ascension ?? '?'}, constelacion ${enGood.constellation ?? 0}`);
console.log(`  talento:    ${habilidad} = nivel ${nivelTalento}`);
console.log(`  golpe:      ${elegido.name}`);
console.log(`  formula:    ${elegido.formula}\n`);

const build = evaluacion;
console.log('  lado ZO (motor real):');
if (!build) {
  console.log('    sin build: el equipo no cubre las ranuras');
} else {
  console.log(`    dano (score): ${build.objetivos?.[elegido.id]}`);
  for (const k of ['totalAtk', 'totalHp', 'critMult']) {
    if (build.finalStats?.[k] !== undefined) console.log(`    ${k}: ${build.finalStats[k]}`);
  }
  console.log(`    sets activos: ${(build.conjuntos ?? []).map((c) => `${c.pieces}x ${c.name}`).join(', ') || 'ninguno'}`);
}

const esperadoGo = process.env.GO_DANO ? Number(process.env.GO_DANO) : null;
console.log('\n  lado GO:');
if (esperadoGo === null) {
  console.log('    NO MEDIDO. GO no esta ejecutado aqui.');
  console.log('');
  console.log('    Para cerrar la comparacion hace falta el dano que da GO para ESTE golpe');
  console.log('    con ESTE equipamiento:');
  console.log('');
  console.log(`      GO_DANO=<numero> node tools/compare-go.mjs ${perfilBuscado} ${habilidad} ${indiceGolpe}`);
} else {
  const danoZo = build.objetivos?.[elegido.id];
  if (danoZo === undefined) {
    console.log(`    recibido ${esperadoGo}, pero ZO no tiene numero para este golpe.`);
  } else {
    const diferencia = Math.abs(danoZo - esperadoGo) / esperadoGo;
    console.log(`    ${esperadoGo}`);
    console.log(`\n  diferencia: ${(diferencia * 100).toFixed(4)} %   (tolerancia 0,1 %)`);
    console.log(diferencia <= 0.001 ? '  -> DENTRO de la tolerancia' : '  -> FUERA de la tolerancia');
  }
}
