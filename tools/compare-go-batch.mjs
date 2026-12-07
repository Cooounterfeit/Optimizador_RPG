/**
 * Fase 8 — medir ZO contra GO en lote.
 *
 * QUE HACE
 * --------
 * Para cada personaje: mide el lado ZO con el motor real (`evaluar()`, el mismo
 * camino de la app) y compara contra el numero que GO muestra en su panel.
 *
 * LOS NUMEROS DE GO SE LEEN DE UN ARCHIVO, NO SE ESCRIBEN AQUI
 * -----------------------------------------------------------
 * `tools/go-panel.json` los guarda tal como los da GO. Si se escribieran en el
 * codigo, la comparacion mediria mi memoria en vez de su motor. Un personaje sin
 * numero en ese archivo sale como "NO MEDIDO", no se omite.
 *
 * QUE COMPARA
 * -----------
 * - El dano del 1er golpe normal (lo que muestra GO por defecto).
 * - Las stats finales, que es donde se ve si el fallo es de curva o de formula.
 *
 * USO
 * ---
 *   node tools/compare-go-batch.mjs            # todos los que tengan numero
 *   node tools/compare-go-batch.mjs Neuvillette
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluar } from '../libs/core-engine/src/lib/evaluar.ts';
import { projectProfile } from '../libs/core-engine/src/lib/leveling.ts';
import { hidratarPerfiles, talentVarsOf, talentContextValues } from '../libs/datasets/src/index.ts';
import { importGood } from '../libs/inventory/src/lib/formats/good.ts';
import { hitObjectivesOf } from '../apps/web/src/features/optimizer/hit-objectives.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DATOS = path.resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets', 'genshin');
const GOOD = path.resolve(RAIZ, '..', 'GOOD_solicitado.json');
const PLANTILLA = path.join(RAIZ, 'apps', 'web', 'public', 'examples', 'genshin.zenith.json');
const CATALOGO = path.join(DATOS, 'catalog.json');
const PANEL = path.join(__dirname, 'go-panel.json');

const leer = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const norm = (t) => String(t ?? '').toLowerCase().replace(/\s+/g, '');

const solo = process.argv[2];
const panel = fs.existsSync(PANEL) ? leer(PANEL) : {};

const good = leer(GOOD);
const talentos = leer(path.join(DATOS, 'talents.json'));
const personajes = leer(path.join(DATOS, 'characters.json'));
const catalogo = leer(CATALOGO);
const cruda = leer(PLANTILLA).template;
const { template: plantilla } = hidratarPerfiles(cruda, personajes);

/** Medir UN personaje. Devuelve el numero de ZO o el motivo por el que no hay. */
function medirZo(nombre) {
  const enGood = (good.characters ?? []).find((c) => norm(c.key) === norm(nombre));
  if (!enGood) return { error: 'no esta en el GOOD' };

  const perfil = plantilla.baseProfiles.find(
    (p) => norm(p.id) === norm(nombre) || norm(p.name.split('·')[0]) === norm(nombre),
  );
  if (!perfil) return { error: 'no esta en la plantilla' };

  const nivel = enGood.level ?? 90;
  const proy = projectProfile(plantilla, perfil, nivel);
  if (!proy.ok) return { error: proy.error };
  const base = proy.base;

  const variables = talentVarsOf(talentos, perfil.name.split('·')[0].trim(), plantilla.talentVars, {
    perfilId: perfil.id,
    scaling: plantilla.statScaling,
    base,
    infusions: plantilla.infusions,
  });

  const objetivos = hitObjectivesOf(variables, perfil.id);
  const primerGolpe = objetivos.find((o) => o.id.includes('_normal_'));
  if (!primerGolpe) return { error: 'sin golpes de ataque normal' };

  const talentValues = {};
  for (const v of variables) {
    const [hab, ...resto] = v.path.split('.');
    const entrada = talentos.entries.find((e) => norm(e.name) === norm(perfil.name.split('·')[0]));
    const p = entrada?.abilities?.[hab]?.params?.find((x) => x.id === resto.join('.'));
    if (p?.values?.length) talentValues[v.path] = p.values;
  }

  const template = {
    ...plantilla,
    objectives: [primerGolpe, ...plantilla.objectives],
    context: {
      values: { ...(plantilla.context?.values ?? {}), ...talentContextValues(plantilla.talentVars, variables) },
      conditionals: plantilla.context?.conditionals ?? {},
    },
    baseProfiles: plantilla.baseProfiles.map((p) => (p.id === perfil.id ? { ...p, base } : p)),
  };

  /**
   * INVENTARIO DEL IMPORTADOR REAL, no una reconstruccion a mano.
   *
   * Antes se armaban las piezas aqui copiando `substats`, y el `mainStat` quedaba
   * como `1` en vez de su valor de nivel. Eso mide mi copia del GOOD, no lo que
   * hace la app. `importGood` es exactamente el camino del producto.
   */
  const importado = importGood(good, plantilla, catalogo);
  const items = [];
  const eq = {};
  const ranuraDe = (slot) => slot;

  for (const pieza of importado.items ?? []) {
    const duenno = (good.artifacts ?? []).find((a) => String(a.id) === String(pieza.id))?.location;
    if (norm(duenno) !== norm(nombre)) continue;
    items.push(pieza);
    eq[ranuraDe(pieza.slot)] = pieza.id;
  }

  /** El arma tambien sale del importador, con su ATK y su stat secundario. */
  const armaImportada = (importado.items ?? []).find((i) => i.slot === 'weapon' && norm(
    (good.weapons ?? []).find((w) => String(w.id) === String(i.id))?.location,
  ) === norm(nombre));
  if (armaImportada) {
    items.push(armaImportada);
    eq.weapon = armaImportada.id;
  }

  const ev = evaluar(template, items, eq, perfil.id, {}, {
    talentValues,
    /**
     * EL MISMO MODO QUE GO.
     *
     * El panel de GO tiene dos pestanas: "Daño promedio" y "Golpe crítico". Sus
     * capturas (y su desglose `(100% + Crit DMG)`) son de GOLPE CRITICO, asi que
     * `crit_mode: 1`. El `default` de la plantilla es 0 (promedio); comparar un
     * promedio contra un critico da una diferencia del 50 % que no es un defecto.
     */
    context: {
      talent_level: enGood.talent?.auto ?? 1,
      crit_mode: 1,
      /** Los same que GO usa por defecto: enemigo 100, resistencia 10 %. */
      enemy_level: 100,
      enemy_res: 10,
    },
  });
  if (typeof ev === 'string') return { error: ev };

  return {
    dano: ev.objetivos?.[primerGolpe.id],
    golpe: primerGolpe.name,
    stats: {
      hp: ev.finalStats?.hp,
      atk: ev.finalStats?.atk,
      def: ev.finalStats?.def,
      critDMG_: ev.finalStats?.critDMG_,
    },
    nivel,
  };
}

// ---------------------------------------------------------------- salida
const nombres = solo
  ? [solo]
  : Object.keys(panel).filter((k) => !k.startsWith('_') && panel[k] && typeof panel[k] === 'object');
if (nombres.length === 0) {
  console.log('no hay personajes en tools/go-panel.json');
  process.exit(0);
}

console.log('=== Fase 8: ZO contra GO, en lote ===\n');
const filas = [];
for (const nombre of nombres) {
  const zo = medirZo(nombre);
  const go = panel[nombre];

  if (zo.error) {
    console.log(`${nombre.padEnd(16)} ZO: ${zo.error}`);
    continue;
  }

  const danoGo = go?.dano;
  const dif = typeof danoGo === 'number' && danoGo ? Math.abs(zo.dano - danoGo) / danoGo : null;

  console.log(`${nombre.padEnd(16)} nivel ${zo.nivel}`);
  console.log(`  ZO   ${zo.golpe}: ${zo.dano?.toFixed(2)}`);
  if (typeof danoGo === 'number') {
    console.log(`  GO   ${danoGo.toFixed(2)}   diferencia ${(dif * 100).toFixed(4)} %`);
    /** Stats: si el dano falla pero las stats cuadran, el fallo es de formula. */
    const st = go.stats ?? {};
    for (const k of ['hp', 'atk', 'def']) {
      if (typeof st[k] === 'number' && typeof zo.stats[k] === 'number') {
        const d = Math.abs(zo.stats[k] - st[k]) / st[k];
        console.log(`  ${k.padEnd(4)} ZO ${zo.stats[k].toFixed(2).padStart(9)}  GO ${st[k].toFixed(2).padStart(9)}  ${(d * 100).toFixed(4)} %`);
      }
    }
    filas.push({ nombre, dif });
  } else {
    console.log('  GO   NO MEDIDO en tools/go-panel.json');
  }
  console.log('');
}

if (filas.length) {
  const peor = filas.reduce((a, b) => (a.dif > b.dif ? a : b));
  const dentro = filas.filter((f) => f.dif <= 0.001).length;
  console.log(`=== resumen: ${dentro}/${filas.length} dentro de 0,1 % ===`);
  console.log(`  peor: ${peor.nombre} ${(peor.dif * 100).toFixed(4)} %`);
}
