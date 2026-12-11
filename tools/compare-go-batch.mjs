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
import { hitObjectivesOf, withHitObjectives } from '../apps/web/src/features/optimizer/hit-objectives.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DATOS = path.resolve(RAIZ, '..', 'Zenith_Optimizer_Datasets', 'genshin');
/**
 * El GOOD: el de la maquina del autor si esta, y si no el fixture del repo.
 *
 * En CI no existe `../GOOD_solicitado.json`; leerlo a pelo dejaba el job en rojo.
 */
const GOOD = [
  path.resolve(RAIZ, '..', 'GOOD_solicitado.json'),
  path.join(RAIZ, 'apps', 'web', 'tests', 'fixtures', 'good.json'),
].find((p) => fs.existsSync(p));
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

/**
 * Medir UN personaje. Devuelve el numero de ZO o el motivo por el que no hay.
 *
 * `panelGo` es la entrada del panel para este personaje: de ahi salen los `activos`
 * (casillas marcadas en GO) que hay que reproducir del lado de ZO.
 */
function medirZo(nombre, panelGo = {}) {
  const enGood = (good.characters ?? []).find((c) => norm(c.key) === norm(nombre));
  if (!enGood) return { error: 'no esta en el GOOD' };

  const perfil = plantilla.baseProfiles.find(
    (p) => norm(p.id) === norm(nombre) || norm(p.name.split('·')[0]) === norm(nombre),
  );
  if (!perfil) return { error: 'no esta en la plantilla' };

  /**
   * LA FICHA DEL JUGADOR VA ANTES DE PROYECTAR.
   *
   * `projectProfile` lee `base.ascension` para sumar la constante de ascension, y el
   * catalogo publica a todo el mundo con `ascension: 0`. Proyectando el perfil crudo,
   * Eula a nivel 80 sale con 208,65 de ATK base en vez de 317,98: **34,38 % abajo**, y
   * sin ningun error.
   *
   * Se escribe antes lo que NO depende del nivel (ascension, constelacion, talentos) y
   * se proyecta despues, que es el orden de `ImportPanel.tsx`. Es el mismo orden del
   * spec de paridad; si aqui se invierte, este script mide otra cosa que aquel.
   */
  const conFicha = {
    ...perfil,
    base: {
      ...perfil.base,
      ...(Number.isFinite(enGood.ascension) ? { ascension: enGood.ascension } : {}),
      ...(Number.isFinite(enGood.constellation) ? { constellation: enGood.constellation } : {}),
    },
  };

  const nivel = enGood.level ?? 90;
  const proy = projectProfile(plantilla, conFicha, nivel);
  if (!proy.ok) return { error: proy.error };

  /** La ficha manda tambien sobre lo que la proyeccion no toca. */
  const base = {
    ...proy.base,
    ...(Number.isFinite(enGood.ascension) ? { ascension: enGood.ascension } : {}),
    ...(Number.isFinite(enGood.constellation) ? { constellation: enGood.constellation } : {}),
    ...(enGood.talent
      ? {
          talent_auto: enGood.talent.auto,
          talent_skill: enGood.talent.skill,
          talent_burst: enGood.talent.burst,
        }
      : {}),
  };

  const variables = talentVarsOf(talentos, perfil.name.split('·')[0].trim(), plantilla.talentVars, {
    perfilId: perfil.id,
    scaling: plantilla.statScaling,
    base,
    infusions: plantilla.infusions,
  });

  /**
   * LA PLANTILLA CON LA FICHA, ANTES DE GENERAR LOS GOLPES.
   *
   * `withHitObjectives` filtra los efectos declarados por `requires.ascension` y
   * `requires.constellation`, y los lee del PERFIL. Si se le pasa la plantilla del
   * catalogo (ascension 0), la A4 de Zhongli no cumple `ascension >= 4` y **se cae sin
   * avisar**: el golpe sale 550,07 en vez de 1145,26.
   *
   * El orden importa y es el de la app: primero la ficha del jugador, despues los
   * objetivos. Si se invierte, se mide una build que no existe.
   */
  const conFichaTemplate = {
    ...plantilla,
    baseProfiles: plantilla.baseProfiles.map((p) => (p.id === perfil.id ? { ...p, base } : p)),
  };

  const objetivos = hitObjectivesOf(variables, perfil.id);
  /**
   * QUE GOLPE SE MIDE.
   *
   * Por defecto el primer golpe del ataque normal, que es lo que el panel de GO muestra para
   * casi todos. Pero `go-panel.json` puede declarar otro en `golpe` (p. ej. el Rush Attack de
   * Alhaitham, que es el que ejercita el escalado doble). Sin esto el tool comparaba el normal
   * contra un numero de skill y reportaba un 86 % de diferencia que no existe.
   *
   * El patron se busca en el NOMBRE, que es lo que el jugador reconoce.
   */
  const pedido = (panelGo?.golpe ?? '').toLowerCase();
  const primerGolpe = pedido
    ? objetivos.find((o) => String(o.name).toLowerCase().includes(pedido.replace(/ dmg.*$/, '')))
      ?? objetivos.find((o) => o.id.includes('_normal_'))
    : objetivos.find((o) => o.id.includes('_normal_'));
  if (!primerGolpe) return { error: 'sin golpes de ataque normal' };

  /**
   * De que habilidad es el golpe, para elegir SU nivel de talento.
   *
   * El id es `hit_<varId>` y la variable lleva la habilidad. Se busca la variable por id para
   * no adivinar: un golpe de `skill` se lee con el nivel de skill, no con el del normal.
   */
  const varDelGolpe = variables.find((v) => `hit_${v.id}` === primerGolpe.id);
  const golpeDeHabilidad = varDelGolpe?.ability ?? 'normal';

  const nivelDeTalentoDe = (enGood, habilidad, objectiveId) => {
    const t = enGood?.talent ?? {};
    if (habilidad === 'skill') return t.skill ?? t.auto ?? 1;
    if (habilidad === 'burst') return t.burst ?? t.auto ?? 1;
    return t.auto ?? 1;
  };

  const talentValues = {};
  for (const v of variables) {
    const [hab, ...resto] = v.path.split('.');
    const entrada = talentos.entries.find((e) => norm(e.name) === norm(perfil.name.split('·')[0]));
    const p = entrada?.abilities?.[hab]?.params?.find((x) => x.id === resto.join('.'));
    if (p?.values?.length) talentValues[v.path] = p.values;
  }

  /**
   * `withHitObjectives`, NO `hitObjectivesOf`.
   *
   * `hitObjectivesOf` escribe la formula del golpe sin los efectos de personaje.
   * `withHitObjectives` lee `template.declaradas` y METE el dano plano dentro del
   * parentesis: la A4 de Zhongli suma `0.0139 * totalHp`. La app usa la segunda.
   */
  const conEfectos = withHitObjectives(conFichaTemplate, variables, perfil.id);
  const golpeConEfectos = conEfectos.objectives.find((o) => o.id === primerGolpe.id) ?? primerGolpe;

  const template = {
    ...conEfectos,
    objectives: [golpeConEfectos, ...conEfectos.objectives.filter((o) => o.id !== golpeConEfectos.id)],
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
      /**
       * EL NIVEL DE TALENTO ES EL DE LA HABILIDAD DEL GOLPE, NO EL DEL ATAQUE NORMAL.
       *
       * Antes ponia siempre `talent.auto`. Con un golpe de skill eso usa el nivel del normal
       * (8 en Alhaitham) donde toca el de skill (9): el coeficiente pasa de 3,2912 a 3,0976,
       * un 6,25 % de menos. Medido: 9951,52 en vez de 10570.
       */
      talent_level: nivelDeTalentoDe(enGood, golpeDeHabilidad, primerGolpe.id),
      /**
       * EL MODO DE CRITICO ES POR PERSONAJE, NO GLOBAL.
       *
       * Comprobado: con 0 (promedio) Eula da 2481 donde su panel dice 3574, o sea un 30 % de
       * error. Su captura era de la pestana de GOLPE CRITICO. Alhaitham, en cambio, es de la
       * pestana prometido: su desglose usa `1 + CR*CD`.
       *
       * Asi que se declara en `go-panel.json` con `"critMode"`, y el defecto es 1 (critico),
       * que es lo que usaban todas las capturas anteriores. Ponerlo a 0 globalmente rompia a
       * los dos personajes ya verificados.
       */
      crit_mode: panelGo?.critMode ?? 1,
      /** Los same que GO usa por defecto: enemigo 100, resistencia 10 %. */
      enemy_level: 100,
      enemy_res: 10,
      /**
       * LOS CONDICIONALES DE LA BUILD SE ACTIVAN DESDE EL PANEL.
       *
       * Un condicional (el 4-piece de Tenacity, por ejemplo) no lo adivina el motor: es
       * una casilla del jugador. Si GO la tiene marcada y aqui no, el ATK sale 10,34 %
       * abajo y la diferencia parece un defecto de formula cuando es una casilla.
       *
       * Se leen de `go.activos`, que se escribe a mano junto al numero de GO. Asi el
       * script no decide por su cuenta que buffs estan puestos.
       */
      ...(panelGo?.activos ?? {}),
    },
  });
  if (typeof ev === 'string') return { error: ev };

  return {
    dano: ev.objetivos?.[primerGolpe.id],
    golpe: primerGolpe.name,
    /**
     * LOS TOTALES SON LOS DERIVADOS, NO `finalStats`.
     *
     * `finalStats` es la suma de las aportaciones PLANAS por stat: no incluye los
     * porcentuales. Compararla contra el "Total HP" de GO da un 3,78 % que no existe
     * (error 79 de `docs/errores-cometidos.md`). Los totales que pinta GO son
     * `totalHp`, `totalAtk` y `totalDef`.
     */
    stats: {
      hp: ev.vars?.get('totalHp'),
      atk: ev.vars?.get('totalAtk'),
      def: ev.vars?.get('totalDef'),
      critRate_: ev.finalStats?.critRate_,
      critDMG_: ev.finalStats?.critDMG_,
      eleMas: ev.vars?.get('emTotal'),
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
  const zo = medirZo(nombre, panel[nombre] ?? {});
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
