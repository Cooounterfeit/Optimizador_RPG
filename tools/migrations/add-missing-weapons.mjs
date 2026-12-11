#!/usr/bin/env node
/**
 * Anade al catalogo las armas que el juego tiene y la plantilla no declara.
 *
 * POR QUE EXISTE
 * --------------
 * El catalogo se genero cuando el juego tenia 122 armas; hoy `weapon-stats.json`
 * conoce 266 y `passives.json` 253. Las 144 que faltan incluyen **69 de cinco
 * estrellas** (Freedom-Sworn, Haran Geppaku Futsu, Uraku Misugiri...), que son
 * justo las que la gente usa. Sin ellas el optimizador no puede proponerlas.
 *
 * POR QUE NO BASTA CON ANADIR EL ARMA
 * -----------------------------------
 * Un arma sin su pasiva se puntua como si no la tuviera, y el jugador confia en
 * un numero que esta mal. Por eso este script aplica, por cada arma nueva:
 *   - sus stats reales (weaponAtk y la subestadistica de nivel 90);
 *   - su `requires` de tipo de arma, que es lo que impide que un espadachin
 *     lleve un arco;
 *   - sus `passives` si el extractor las modelo, y si no, la nota `notModeled`
 *     que la interfaz ya sabe mostrar.
 *
 * LAS QUE NO ENTRAN
 * -----------------
 * Las que no tienen stats o no tienen nombre legible. Son objetos que no son
 * armas jugables (OneSide, TheOtherSide son objetos de mision; Quartz,
 * PrizedIsshinBlade y compania fueron eliminadas del juego). Anadirlas ensuciaria
 * el selector con entradas que nadie puede equipar.
 *
 * GENÉRICO: no sabe que juego es. Recibe las rutas y la tabla de tipos de arma
 * por la linea de comandos; no hay ningun nombre de juego escrito aqui.
 *
 * Uso:
 *   node tools/add-missing-weapons.mjs <plantilla.zenith.json> <weapon-stats.json> <passives.json>
 *
 * Los nombres visibles se descargan de Enka en cada ejecucion. Opcionalmente se
 * pueden pasar dos rutas locales con esos dos archivos (weapons.json y locs.json)
 * para trabajar sin red; el orden es el de la firma de arriba.
 */
import { loadTemplate, loadCatalog, saveCatalog, readJson } from '../lib/template-io.mjs';

const [, , zenithPath, statsPath, passivesPath, enkaWeaponsPath, enkaLocsPath] = process.argv;

if (!zenithPath || !statsPath || !passivesPath) {
  console.error(
    'Uso: node tools/add-missing-weapons.mjs <zenith.json> <weapon-stats.json> <passives.json> [enka-weapons.json] [enka-locs.json]',
  );
  process.exit(1);
}

/**
 * Tipo de arma del juego al flag que usa la plantilla.
 *
 * Se declara aqui y no se importa de `libs/` a proposito: es vocabulario del
 * juego concreto, y `libs/` no puede saberlo. Un juego nuevo pasa su propia
 * tabla por argumento (pendiente: leerla de un archivo si hace falta).
 */
const TIPO_A_FLAG = {
  WEAPON_SWORD_ONE_HAND: 'wt_sword',
  WEAPON_CLAYMORE: 'wt_claymore',
  WEAPON_POLE: 'wt_polearm',
  WEAPON_BOW: 'wt_bow',
  WEAPON_CATALYST: 'wt_catalyst',
};

const pkg = loadTemplate(zenithPath);
const stats = readJson(statsPath, 'add-missing-weapons <zenith.json> <weapon-stats.json> <passives.json>');
const pasivas = readJson(passivesPath, 'add-missing-weapons <zenith.json> <weapon-stats.json> <passives.json>');

const origen = loadCatalog(pkg, zenithPath);
const catalogo = origen.catalog;

/**
 * `goodKey` vive en `@zenith/inventory`, pero este script corre sin build. Se
 * replica aqui con la MISMA logica (quit apostrofes, partir por no
 * alfanumerico, capitalizar cada palabra). Si cambia alli, cambia aqui: por eso
 * lleva el comentario.
 */
const claveDeNombre = (nombre) =>
  nombre
    .replace(/['’]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((palabra) => palabra[0].toUpperCase() + palabra.slice(1))
    .join('');

/** Nombre visible por clave. Se rellena desde Enka, en disco o por red. */
const nombrePorClave = new Map();

const leerEnka = async () => {
  if (enkaWeaponsPath && enkaLocsPath) {
    return [
      JSON.parse(readFileSync(enkaWeaponsPath, 'utf8')),
      JSON.parse(readFileSync(enkaLocsPath, 'utf8')),
    ];
  }

  /**
   * Sin archivos, se descarga. Los nombres NO estan en el repo: son 257 KB que
   * solo hacen falta al ejecutar esto, y dejarlos versionados seria guardar un
   * dataset que envejece sin que nada lo actualice. El script los pide cada vez.
   */
  const base = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/';
  console.log('nombres: descargando de Enka...');
  const bajar = async (f) => {
    const r = await fetch(base + f);
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r.json();
  };
  return Promise.all([bajar('weapons.json'), bajar('locs.json')]);
};

{
  const [enka, locs] = await leerEnka();
  const en = locs.en ?? {};
  for (const info of Object.values(enka)) {
    const nombre = en[String(info.NameTextMapHash)];
    if (nombre) nombrePorClave.set(claveDeNombre(nombre), nombre);
  }
}

const existentes = new Set(
  catalogo.entries
    .filter((entrada) => entrada.type === 'weapon')
    .map((entrada) => entrada.key),
);

const nuevas = [];
const sinNombre = [];
const sinTipo = [];

for (const [clave, datos] of Object.entries(stats)) {
  if (existentes.has(clave)) continue;

  /**
   * Se exige nombre legible. Sin el, la entrada se llamaria como la clave
   * ("FreedomSworn"), y el jugador veria eso en el selector. Una entrada que no
   * se puede nombrar es casi siempre un objeto que no es un arma jugable.
   */
  const nombre = nombrePorClave.get(clave);
  if (!nombre) {
    sinNombre.push(clave);
    continue;
  }

  const flag = TIPO_A_FLAG[datos.type];
  if (!flag) {
    sinTipo.push(clave);
    continue;
  }

  const atk90 = datos.level90?.atk;
  if (typeof atk90 !== 'number') {
    sinTipo.push(clave);
    continue;
  }

  /**
   * La subestadistica es el segundo campo de `level90`, si lo hay. Se copia tal
   * cual porque los ids de stat del archivo ya son los de la plantilla.
   */
  const statsArma = { weaponAtk: { value: atk90 } };
  for (const [statId, valor] of Object.entries(datos.level90)) {
    if (statId === 'atk') continue;
    if (typeof valor === 'number') statsArma[statId] = { value: valor };
  }

  const entrada = {
    key: clave,
    name: nombre,
    rarity: datos.rarity,
    type: 'weapon',
    slot: 'weapon',
    maxLevel: 90,
    stats: statsArma,
    requires: { [flag]: 1 },
  };

  /**
   * Pasivas: solo si el extractor modelo un bono real. `notModeled` NO es una
   * pasiva: es la constancia de que no se pudo modelar. Se guarda como nota para
   * que la interfaz lo diga, en vez de fingir que el arma no tiene pasiva.
   *
   * Si el extractor no trae NADA de esa arma, tambien se anota: un arma sin
   * pasiva y sin explicacion es indistinguible de un arma que no aporta, y el
   * jugador no puede saber que el problema es del dato, no de su build.
   */
  const extraida = pasivas.armas?.[clave];
  if (extraida?.bonuses?.length) {
    entrada.passives = extraida.bonuses.map((b) => ({
      ...(b.cond ? { cond: b.cond } : {}),
      ...(b.porCarga ? { porCarga: true } : {}),
      statId: b.statId,
      values: b.values,
    }));
  }
  if (extraida?.notModeled) {
    entrada.notModeled = extraida.notModeled;
  } else if (!extraida) {
    entrada.notModeled =
      'la fuente de datos no trae pasiva para esta arma (no editada en el origen)';
  }

  nuevas.push(entrada);
}

/**
 * Condicionales de las armas nuevas: se declaran APAGADOS.
 *
 * Un condicional encendido por defecto daria un numero optimista que el jugador
 * no puede sostener. Apagado, el jugador decide cuando se cumple.
 */
const t = pkg.template;
t.context ??= { values: {}, conditionals: {} };
t.context.conditionals ??= {};
t.context.values ??= {};

const cargas = new Set(pasivas.porCarga ?? []);
const nuevos = new Set(nuevas.flatMap((e) => (e.passives ?? []).map((p) => p.cond)).filter(Boolean));
let interruptores = 0;
let contadores = 0;

for (const cond of nuevos) {
  if (t.context.conditionals[cond] || t.context.values[cond]) continue;
  if (cargas.has(cond)) {
    t.context.values[cond] = {
      label: `${cond.replace(/^w_/, '')} stacks`,
      default: 0,
      min: 0,
      max: 10,
    };
    contadores++;
  } else {
    t.context.conditionals[cond] = {
      label: `${cond.replace(/^w_/, '')} passive active`,
      default: 0,
    };
    interruptores++;
  }
}

catalogo.entries.push(...nuevas);
const destino = saveCatalog(pkg, zenithPath, catalogo, origen);

const total = catalogo.entries.filter((e) => e.type === 'weapon').length;
const conPasiva = nuevas.filter((e) => e.passives?.length).length;

console.log(`armas anadidas: ${nuevas.length}`);
console.log(`catalogo guardado: ${destino}`);
console.log(`  con pasiva modelada: ${conPasiva}`);
console.log(`  solo con notModeled: ${nuevas.length - conPasiva}`);
console.log(`condicionales nuevos: ${interruptores} interruptores, ${contadores} contadores`);
console.log(`sin nombre legible (no entran): ${sinNombre.length}`);
if (sinNombre.length) console.log(`  -> ${sinNombre.join(', ')}`);
console.log(`sin tipo o sin atk (no entran): ${sinTipo.length}`);
if (sinTipo.length) console.log(`  -> ${sinTipo.join(', ')}`);
console.log(`total de armas en el catalogo: ${total}`);
