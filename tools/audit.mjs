#!/usr/bin/env node
/**
 * Auditoria automatica del par plantilla + datasets.
 *
 * POR QUE EXISTE
 * --------------
 * Las mismas comprobaciones se hicieron a mano muchas veces y cada vez se
 * olvidaba alguna. Esto las fija en un script: si algo se rompe, sale aqui con
 * un codigo y un numero, no con una impresion.
 *
 * QUE NO HACE
 * -----------
 * No arregla nada. Lee, mide y sale con codigo 1 si hay algun defecto de
 * severidad ALTA. Es el juez, no el mecanico.
 *
 * Uso:
 *   node tools/audit.mjs [carpeta-datos] [plantilla]
 *
 * Por defecto:
 *   ../Zenith_Optimizer_Datasets/genshin
 *   apps/web/public/examples/genshin.zenith.json
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const raiz = resolve(process.argv[2] ?? '../Zenith_Optimizer_Datasets/genshin');
const plantillaPath =
  process.argv[3] ?? 'apps/web/public/examples/genshin.zenith.json';

const fallos = [];
const avisos = [];
const ok = [];

const add = (lista, codigo, mensaje, evidencia) => lista.push({ codigo, mensaje, evidencia });

const leer = (f) => {
  const p = join(raiz, f);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

const normalizar = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();

// ---------------------------------------------------------------- carga
const chars = leer('characters.json');
const talents = leer('talents.json');
const consts = leer('constellations.json');
const codex = leer('codex.en.json');
const weapons = leer('weapons.json');
const artifacts = leer('artifacts.json');
const catalog = leer('catalog.json');
const pasivas = leer('weapon-passives.json');
const perfil = leer('profile.json');

if (!existsSync(plantillaPath)) {
  console.error(`No existe la plantilla: ${plantillaPath}`);
  process.exit(1);
}
const pkg = JSON.parse(readFileSync(plantillaPath, 'utf8'));
const t = pkg.template;

// ---------------------------------------------------------------- 1. existencia
console.log('=== 1. archivos esperados ===');
const esperados = [
  ['characters.json', chars],
  ['talents.json', talents],
  ['constellations.json', consts],
  ['codex.en.json', codex],
  ['weapons.json', weapons],
  ['artifacts.json', artifacts],
  ['catalog.json', catalog],
  ['weapon-passives.json', pasivas],
  ['profile.json', perfil],
];
for (const [nombre, contenido] of esperados) {
  if (contenido) ok.push(nombre);
  else add(fallos, 'AUD-DATA-01', `falta o no es JSON valido: ${nombre}`);
}

// ---------------------------------------------------------------- 2. metadatos
console.log('=== 2. procedencia declarada ===');
for (const [nombre, contenido] of esperados) {
  if (!contenido || nombre === 'profile.json') continue;
  const tiene = Boolean(contenido.source || contenido.about?.source);
  if (tiene) ok.push(`${nombre} declara source`);
  else add(avisos, 'AUD-META-01', `${nombre} no declara source`, 'no se puede auditar su procedencia');
}

// ---------------------------------------------------------------- 3. duplicados
console.log('=== 3. claves repetidas ===');
const duplicadosPor = (lista, clave) => {
  const m = new Map();
  for (const x of lista ?? []) {
    const k = normalizar(x[clave]);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return [...m.values()].filter((v) => v.length > 1);
};

for (const [nombre, lista, clave] of [
  ['weapons.json', weapons?.entries, 'name'],
  ['artifacts.json', artifacts?.entries, 'name'],
  ['catalog.json', catalog?.entries, 'key'],
]) {
  const dup = duplicadosPor(lista, clave);
  if (!dup.length) {
    ok.push(`${nombre} sin duplicados`);
    continue;
  }
  for (const grupo of dup) {
    const ids = grupo.map((e) => e.id ?? e.key).join(', ');
    add(
      fallos,
      'AUD-DUP-01',
      `${nombre}: "${grupo[0][clave]}" aparece ${grupo.length} veces`,
      ids,
    );
  }
}

// ---------------------------------------------------------------- 4. coherencia entre archivos
console.log('=== 4. coherencia entre archivos ===');
if (weapons && catalog) {
  const armas = catalog.entries.filter((e) => e.type === 'weapon');
  const enCatalogo = new Set(armas.map((e) => normalizar(e.key)));
  const sinEntrada = weapons.entries.filter((w) => !enCatalogo.has(normalizar(w.name)));
  if (sinEntrada.length === 0) ok.push('todas las armas tienen entrada');
  else
    add(fallos, 'AUD-CROSS-01', `${sinEntrada.length} armas sin entrada en el catalogo`,
      sinEntrada.slice(0, 5).map((w) => w.name).join(', '));
}

if (pasivas && catalog) {
  const conBono = catalog.entries.filter((e) => e.type === 'weapon' && e.passives?.length).length;
  const enArchivo = Object.keys(pasivas.entries ?? {}).length;
  if (conBono === enArchivo) ok.push(`pasivas cuadran (${enArchivo})`);
  else
    add(fallos, 'AUD-CROSS-02',
      `armas con pasiva en catalogo (${conBono}) != armas en weapon-passives (${enArchivo})`,
      conBono > enArchivo ? 'imposible: hay mas entradas que fuente' : 'se perdieron bonos');
}

if (codex && chars) {
  const nombres = new Set(chars.entries.map((c) => c.name));
  const sinPerfil = [...nombres].filter((n) => !codex.profiles[n]);
  if (sinPerfil.length === 0) ok.push('todos los personajes tienen codex');
  else
    add(avisos, 'AUD-CROSS-03', `${sinPerfil.length} personajes sin perfil de codex`,
      sinPerfil.slice(0, 5).join(', '));
}

// ---------------------------------------------------------------- 5. variables que usan las formulas
console.log('=== 5. variables base_* de las formulas vs el dataset ===');
const formulas = [];
const recorrer = (nodo) => {
  if (Array.isArray(nodo)) return nodo.forEach(recorrer);
  if (!nodo || typeof nodo !== 'object') return;
  for (const [k, v] of Object.entries(nodo)) {
    if (k === 'formula' && typeof v === 'string') formulas.push(v);
    else if (k === 'growth' && v && typeof v === 'object') {
      for (const f of Object.values(v)) if (typeof f === 'string') formulas.push(f);
    } else recorrer(v);
  }
};
recorrer(t);
const variables = new Set();
for (const f of formulas) {
  for (const m of f.matchAll(/\bbase_([a-zA-Z0-9_]+)/g)) variables.add(m[1]);
}

/**
 * No basta con mirar `entries[0]`: si el primer personaje tiene la clave y otro
 * no, el defecto se escapa. Se comprueba la variable contra TODAS las entradas
 * y se reporta cuantas la tienen.
 *
 * La plantilla ya NO lleva `base`: los numeros del personaje son datos y viven
 * aqui. Por eso la fuente de verdad de `base_*` es el dataset, no el perfil.
 */
const entradas = chars?.entries ?? [];
const cuantas = (v) => entradas.filter((e) => v in (e.base ?? {})).length;

const ausentesEnDataset = [...variables].filter((v) => cuantas(v) === 0);
const parciales = [...variables].filter((v) => {
  const n = cuantas(v);
  return n > 0 && n < entradas.length;
});
const noNumericas = [...variables].filter((v) => {
  const valores = entradas.map((e) => e.base?.[v]).filter((x) => x !== undefined);
  return valores.length > 0 && valores.some((x) => typeof x !== 'number');
});

/**
 * Variables donde la AUSENCIA es un valor, no un hueco.
 *
 * Un personaje de un elemento no tiene `pyro_dmg_`: vale 0. Exigir la clave en los 138
 * perfiles obligaria a escribir 136 ceros por variable, que es ruido y no un dato, y
 * ademas el cero seria lo mismo que la ausencia para cualquier formula.
 *
 * La lista es CERRADA y explicita. Cualquier otra variable parcial sigue siendo un fallo:
 * el caso C2 del test negativo lo fija con `sel_pyro`, que no esta aqui.
 */
const PARCIAL_ES_CERO = new Set([
  'physical_dmg_', 'pyro_dmg_', 'hydro_dmg_', 'electro_dmg_',
  'cryo_dmg_', 'anemo_dmg_', 'geo_dmg_', 'dendro_dmg_',
]);
const parcialesReales = parciales.filter((v) => !PARCIAL_ES_CERO.has(v));
const parcialesExplicadas = parciales.filter((v) => PARCIAL_ES_CERO.has(v));

if (ausentesEnDataset.length === 0 && noNumericas.length === 0 && parcialesReales.length === 0) {
  ok.push(`${variables.size} variables cubiertas en los ${entradas.length} perfiles`);
  if (parcialesExplicadas.length)
    ok.push(`${parcialesExplicadas.length} variables de elemento: ausencia = 0 (${parcialesExplicadas.join(', ')})`);
} else {
  if (ausentesEnDataset.length)
    add(fallos, 'AUD-VAR-01',
      `${ausentesEnDataset.length} variables base_* que usan las formulas no estan en NINGUNA de las ${entradas.length} entradas`,
      ausentesEnDataset.join(', '));
  if (parcialesReales.length)
    add(fallos, 'AUD-VAR-03',
      `${parcialesReales.length} variables solo estan en parte de los perfiles`,
      parcialesReales.map((v) => `${v}: ${cuantas(v)}/${entradas.length}`).join(', '));
  if (noNumericas.length)
    add(fallos, 'AUD-VAR-02',
      `${noNumericas.length} variables existen en el dataset pero NO son numeros`,
      noNumericas.map((v) => `${v}: ${typeof entradas.find((e) => e.base?.[v] !== undefined)?.base?.[v]}`).join(', '));
}

// ---------------------------------------------------------------- 6. integridad del catalogo
console.log('=== 6. punteros de la plantilla ===');
for (const [clave, ref] of Object.entries(t.datasets ?? {})) {
  if (!ref.sha256) add(avisos, 'AUD-URL-01', `dataset "${clave}" sin sha256`, ref.url ?? '');
  else ok.push(`${clave} con sha256`);
}
const inv = t.extensions?.inventory;
if (inv?.catalogUrl && !inv.catalogSha256) {
  add(fallos, 'AUD-URL-02',
    'catalogUrl sin catalogSha256: se descarga y se valida el esquema, pero NO la integridad',
    'la CSP se abrio a cdn.jsdelivr.net justificandolo con el hash');
} else if (inv?.catalogUrl && inv.catalogSha256) {
  ok.push('catalogo con catalogSha256 declarado');
}

// ---------------------------------------------------------------- 7. sesgo del dataset
console.log('=== 7. lo que el dataset trae y la plantilla no declara ===');
if (t.baseProfiles?.length && chars) {
  const enPlantilla = new Set(t.baseProfiles.map((p) => normalizar((p.name ?? p.id).split('·')[0])));
  const enDataset = chars.entries.map((c) => c.name);
  const faltan = enDataset.filter((n) => !enPlantilla.has(normalizar(n)));
  if (faltan.length)
    add(avisos, 'AUD-BIAS-01',
      `${faltan.length} personajes del dataset no estan en la plantilla (no salen en la app)`,
      faltan.join(', '));
  else ok.push('plantilla y dataset coinciden en personajes');
}

/**
 * Los SETS: ambr conoce mas que la plantilla. Un set que el dataset trae y la plantilla no declara
 * no se puede equipar. Es el mismo hueco que los personajes nuevos.
 */
if (artifacts?.entries && t.sets) {
  const enPlantilla = new Set(t.sets.map((s) => normalizar(s.name)));
  const faltan = artifacts.entries.filter((a) => !enPlantilla.has(normalizar(a.name)));
  if (faltan.length)
    add(avisos, 'AUD-BIAS-02',
      `${faltan.length} sets del dataset no estan en la plantilla (no se pueden equipar)`,
      faltan.slice(0, 6).map((a) => a.name).join(', '));
  else ok.push('todos los sets del dataset estan en la plantilla');
}

// ---------------------------------------------------------------- 8. forma de los archivos
console.log('=== 8. forma de talents / constellations / artifacts ===');
if (talents?.entries) {
  const malos = [];
  for (const e of talents.entries) {
    for (const [k, ab] of Object.entries(e.abilities ?? {})) {
      for (const p of ab.params ?? []) {
        if (!Array.isArray(p.values) || p.values.length !== 15) malos.push(`${e.name}.${k}`);
      }
    }
  }
  if (malos.length) add(fallos, 'AUD-FORM-01', `${malos.length} params de talento sin 15 niveles`, malos.slice(0, 5).join(', '));
  else ok.push('todos los params de talento tienen 15 niveles');
}

if (consts?.entries) {
  const malos = consts.entries.filter((e) => Object.keys(e.levels ?? {}).length !== 6);
  if (malos.length) add(fallos, 'AUD-FORM-02', `${malos.length} perfiles sin 6 constelaciones`, malos.slice(0, 5).map((e) => e.name).join(', '));
  else ok.push('todos los perfiles tienen 6 constelaciones');
}

if (artifacts?.entries) {
  const sin4 = artifacts.entries.filter((a) => (a.bonuses?.four ?? '') === '');
  if (sin4.length) add(avisos, 'AUD-FORM-03', `${sin4.length} sets con bono de 4pc vacio`, sin4.map((a) => a.name).join(', '));
  else ok.push('todos los sets tienen bono de 4pc');
}

// ---------------------------------------------------------------- 9. el perfil se cumple a si mismo
console.log('=== 9. profile.json: claves declaradas vs claves leidas ===');
let fuenteExtractor = '';
try {
  fuenteExtractor = readFileSync(new URL('./extract-game-data.mjs', import.meta.url), 'utf8');
} catch {
  fuenteExtractor = '';
}

if (perfil?.map && fuenteExtractor) {
  const bloques = [];
  for (const seccion of Object.keys(perfil.map)) {
    for (const k of Object.keys(perfil.map[seccion] ?? {})) bloques.push({ ruta: `map.${seccion}.${k}`, clave: k });
  }
  const noLeidos = bloques.filter(({ clave }) => !new RegExp(`\\.${clave}\\b|\\[['"\`]${clave}['"\`]\\]`).test(fuenteExtractor));
  /**
   * `about` es documentacion, no configuracion: no cuenta como defecto.
   */
  const ejecutables = noLeidos.filter((b) => b.clave !== 'about');
  for (const b of ejecutables) {
    add(fallos, 'AUD-PROF-01', `profile.json declara "${b.ruta}" y el extractor no lo lee`,
      b.clave === 'noElement' ? 'es la causa de AUD-VAR-01 (falta sel_physical)' : '');
  }
  if (!ejecutables.length) ok.push('todas las claves ejecutables del perfil se leen');
  else ok.push(`bloques del perfil revisados: ${bloques.length}`);
}

if (perfil?.map && perfil?.fetch) {
  /**
   * Carpetas que el extractor emite por otra via. `curves` no tiene bloque en `map`
   * porque se escribe aparte y se lee de `map.characters.curves`; contarlo como
   * huerfano era un falso positivo (error 83).
   */
  const EMITIDAS_APARTE = new Set(['curves']);
  const sinFetch = Object.keys(perfil.map).filter((k) => !perfil.fetch[k]);
  const huerfanasFetch = Object.keys(perfil.fetch).filter((k) => !perfil.map[k] && !EMITIDAS_APARTE.has(k));
  const aparte = Object.keys(perfil.fetch).filter((k) => !perfil.map[k] && EMITIDAS_APARTE.has(k));
  if (huerfanasFetch.length)
    add(fallos, 'AUD-PROF-02', `fetch declara carpetas sin mapeo: ${huerfanasFetch.join(', ')}`);
  else ok.push(`fetch coherente (${Object.keys(perfil.fetch).length} carpetas con mapeo)`);
  if (aparte.length) ok.push(`fetch: ${aparte.join(', ')} se emite aparte, sin bloque propio en map`);
  if (sinFetch.length) {
    /** No es un fallo: codex y catalog se COMPONEN. Solo avisar de que no este documentado. */
    const noSonCompuestas = sinFetch.filter((k) => !['codex', 'catalog'].includes(k));
    if (noSonCompuestas.length)
      add(fallos, 'AUD-PROF-03', `map declara sin fetch ni composicion: ${noSonCompuestas.join(', ')}`);
    else ok.push(`compuestas (no descargadas): ${sinFetch.join(', ')}`);
  }
}

// ---------------------------------------------------------------- 10. el catalogo no tiene id
console.log('=== 10. el catalogo no distingue por id ===');
if (catalog?.entries) {
  const conId = catalog.entries.filter((e) => 'id' in e).length;
  if (conId === 0) {
    add(avisos, 'AUD-CAT-01',
      `0 de ${catalog.entries.length} entradas del catalogo tienen "id": la clave es el nombre`,
      'por eso el duplicado de AUD-DUP-01 es irreparable sin cambiar el esquema');
  } else ok.push(`catalogo con id en ${conId} entradas`);
}

// ---------------------------------------------------------------- 11. los documentos no mienten
/**
 * Se puede desactivar con AUDIT_SKIP_DOCS=1. El selftest lo necesita: prueba el
 * auditor contra un dataset temporal, pero los documentos que lee son los
 * REALES del proyecto, y marcarian fallos que no tienen que ver con el caso.
 */
const revisarDocs = process.env.AUDIT_SKIP_DOCS !== '1';
if (revisarDocs) console.log('=== 11. docs contra la realidad ===');
const leerDoc = (f) => {
  try {
    return readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
  } catch {
    return null;
  }
};

/**
 * Cada entrada es una afirmacion que en algun momento se escribio en los docs y
 * que se demostro FALSA. Si vuelve a aparecer, es un defecto: el documento
 * estaria guiando a quien lo lea hacia el error otra vez.
 */
if (revisarDocs) {
  const DESMENTIDAS = [
    { patron: /trae \*\*6\*\* de los 28|dataset trae \*\*6\*\*/, que: 'el dataset trae 17 de 21 extra como numero, no 6 de 28' },
    { patron: /los 22 campos que faltan|escribir esos 22 campos/, que: 'no faltan 22 campos: faltan 4 variables (3 curvas como string + sel_physical)' },
  ];

  /**
   * `catalog.curves` se revisa por LINEA, no por documento: afirmar que "NO
   * sirve reusar catalog.curves" es correcto, y un `test()` sobre el texto
   * entero lo marcaria como si lo estuviera proponiendo.
   */
  const proponeCurves = (texto) =>
    texto
      .split('\n')
      .filter((l) => /reusar .?catalog\.curves/i.test(l))
      .filter((l) => !/no sirve|no usar|NO sirve|no conviene/i.test(l));

  for (const doc of ['state.md', 'auditoria.md']) {
    const texto = leerDoc(doc);
    if (!texto) continue;
    for (const { patron, que } of DESMENTIDAS) {
      if (patron.test(texto)) add(fallos, 'AUD-DOC-01', `${doc} repite una afirmacion desmentida`, que);
    }
    for (const linea of proponeCurves(texto)) {
      add(fallos, 'AUD-DOC-01', `${doc} propone reusar catalog.curves`, linea.trim().slice(0, 70));
    }
  }

  /** Y las cifras que el documento debe sostener contra la realidad. */
  const docState = leerDoc('state.md');
  if (docState && chars?.entries && t.baseProfiles?.[0]) {
    const statIds = new Set(t.stats.map((s) => s.id));
    /**
     * La plantilla ya no lleva `base`: los numeros viven en el dataset. La
     * comparacion se hace contra la entrada del dataset, que es donde estan las
     * claves extra (`sel_*`, `wt_*`, `curve_*`...).
     */
    const entrada = chars.entries[0];
    const extras = Object.keys(entrada?.base ?? {}).filter((k) => !statIds.has(k));
    const bd = entrada?.base ?? {};
    const numericas = extras.filter((k) => typeof bd[k] === 'number').length;
    const strings = extras.filter((k) => typeof bd[k] === 'string').length;
    const ausentes = extras.filter((k) => !(k in bd)).length;

    /** Si el documento da estas cifras, tienen que cuadrar. */
    const esperado = `| De las ${extras.length} extra, el dataset trae **como número** | **${numericas}** |`;
    if (docState.includes('De las') && docState.includes('extra, el dataset trae')) {
      if (!docState.includes(esperado)) {
        add(fallos, 'AUD-DOC-02', 'state.md da cifras de cobertura que no cuadran con los archivos',
          `real: ${numericas} numericas, ${strings} strings, ${ausentes} ausentes`);
      } else ok.push('state.md coincide con la cobertura real');
    }
  }

  /** Los errores no pueden tener numeros repetidos ni saltos. */
  const docErr = leerDoc('errores-cometidos.md');
  if (docErr) {
    const nums = [...docErr.matchAll(/^## (\d+)\./gm)].map((m) => Number(m[1]));
    const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
    if (dup.length) add(fallos, 'AUD-DOC-03', `numeros de error repetidos: ${[...new Set(dup)].join(', ')}`);
    else ok.push(`${nums.length} errores, numeracion continua`);
  }

  /**
   * Los .md se han corrompido antes al reescribirlos con PowerShell 5.1, que
   * los lee como ANSI. Se comprueba la firma del mojibake, no la consola: la
   * terminal los muestra mal aunque el archivo este bien.
   */
  const FIRMAS = ['Ã¡', 'Ã©', 'Ã­', 'Ã³', 'Ãº', 'Ã±', 'â€'];
  for (const doc of ['state.md', 'auditoria.md', 'errores-cometidos.md']) {
    const texto = leerDoc(doc);
    if (!texto) continue;
    const malas = texto.split('\n').map((l, i) => ({ l, i: i + 1 })).filter(({ l }) => FIRMAS.some((f) => l.includes(f)));
    if (malas.length)
      add(fallos, 'AUD-DOC-04', `${doc} tiene ${malas.length} lineas con mojibake`,
        `L${malas[0].i}: ${malas[0].l.trim().slice(0, 50)}`);
    else ok.push(`${doc} sin mojibake`);
  }

}

// ---------------------------------------------------------------- 12. contenido de los datos
console.log('=== 12. contenido: markup, numeros, integridad cruzada ===');
if (codex) {
  let textos = 0;
  let conMarkup = null;
  let conPlaceholder = null;
  let vacios = 0;

  const revisar = (t, donde) => {
    if (typeof t !== 'string') return;
    textos++;
    if (/<[a-z/]/i.test(t) && !conMarkup) conMarkup = `${donde}: ${t.slice(0, 60)}`;
    if (/\{param\d+\}|\{param\}/.test(t) && !conPlaceholder) conPlaceholder = `${donde}: ${t.slice(0, 60)}`;
    if (t.trim() === '') vacios++;
  };

  for (const p of Object.values(codex.profiles ?? {})) {
    revisar(p.title, 'title');
    revisar(p.description, 'description');
    for (const e of p.entries ?? []) { revisar(e.name, e.id); revisar(e.description, e.id); }
  }
  for (const [k, i] of Object.entries(codex.items ?? {})) {
    revisar(i.name, k); revisar(i.description, k); revisar(i.passiveName, k);
    for (const t of Object.values(i.passive ?? {})) revisar(t, k);
  }
  for (const [k, s] of Object.entries(codex.sets ?? {})) {
    revisar(s.name, k);
    for (const t of Object.values(s.bonuses ?? {})) revisar(t, k);
    for (const pc of Object.values(s.pieces ?? {})) { revisar(pc.name, k); revisar(pc.description, k); }
  }

  if (conMarkup) add(fallos, 'AUD-TXT-01', 'el codex tiene etiquetas HTML sin limpiar', conMarkup);
  else ok.push(`${textos} textos sin markup`);
  if (conPlaceholder) add(fallos, 'AUD-TXT-02', 'el codex tiene {paramN} sin resolver', conPlaceholder);
  else ok.push('sin placeholders sin resolver');
  if (vacios) add(avisos, 'AUD-TXT-03', `${vacios} textos vacios en el codex`);
}

/** Numeros con sentido: ni NaN, ni infinitos, ni negativos. */
let numeros = 0;
const malosNum = [];
const revisarNum = (v, donde) => {
  if (typeof v !== 'number') return;
  numeros++;
  if (!Number.isFinite(v)) malosNum.push(`${donde}: ${v}`);
  else if (v < 0) malosNum.push(`${donde}: negativo ${v}`);
};
for (const c of chars?.entries ?? []) for (const [k, v] of Object.entries(c.base ?? {})) revisarNum(v, `${c.name}.${k}`);
for (const w of weapons?.entries ?? []) { revisarNum(w.baseAtk, `${w.name}.baseAtk`); revisarNum(w.mainStat?.value, `${w.name}.mainStat`); }
for (const e of catalog?.entries ?? []) for (const [s, d] of Object.entries(e.stats ?? {})) revisarNum(d.base, `${e.key}.${s}`);
if (malosNum.length) add(fallos, 'AUD-NUM-01', `${malosNum.length} numeros invalidos`, malosNum.slice(0, 3).join(', '));
else ok.push(`${numeros} numeros sanos`);

/** Integridad cruzada: lo que existe en uno tiene que existir en el otro. */
const nrm = (s) => normalizar(s);
if (weapons?.entries && codex?.items) {
  const enCodex = new Set(Object.keys(codex.items).map(nrm));
  const sinTexto = weapons.entries.filter((w) => !enCodex.has(nrm(w.name)));
  if (sinTexto.length) add(avisos, 'AUD-CROSS-03', `${sinTexto.length} armas sin entrada en el codex`, sinTexto.slice(0, 5).map((w) => w.name).join(', '));
  else ok.push('todas las armas tienen texto en el codex');
}
if (artifacts?.entries && codex?.sets) {
  const enCodex = new Set(Object.keys(codex.sets).map(nrm));
  const sinTexto = artifacts.entries.filter((a) => !enCodex.has(nrm(a.name)));
  if (sinTexto.length) add(avisos, 'AUD-CROSS-04', `${sinTexto.length} sets sin entrada en el codex`, sinTexto.slice(0, 5).map((a) => a.name).join(', '));
  else ok.push('todos los sets tienen texto en el codex');
}

/** La ascension de arma no puede bajar. */
if (catalog?.entries) {
  const noMono = [];
  for (const e of catalog.entries) {
    const a = e.stats?.weaponAtk?.ascension;
    if (!Array.isArray(a) || a.length < 2) continue;
    for (let i = 1; i < a.length; i++) if (a[i] < a[i - 1]) { noMono.push(e.key); break; }
  }
  if (noMono.length) add(fallos, 'AUD-NUM-02', `${noMono.length} armas con ascension decreciente`, noMono.slice(0, 5).join(', '));
  else ok.push('ascension de arma monotona');
}

// ---------------------------------------------------------------- 13. herramientas que arrancan
/**
 * Tambien se puede desactivar con AUDIT_SKIP_TOOLS=1, por la misma razon que
 * los docs: el selftest prueba un dataset temporal, pero los imports revisados
 * son los del proyecto real y sus defectos contaminarian el caso "sano".
 */
const revisarTools = process.env.AUDIT_SKIP_TOOLS !== '1';
if (revisarTools) console.log('=== 13. imports relativos de las herramientas ===');
let rotosImport = 0;
if (revisarTools) {
for (const dir of ['tools', 'tools/migrations']) {
  const abs = new URL(`../${dir}/`, import.meta.url);
  let archivos = [];
  try {
    archivos = readdirSync(abs).filter((f) => f.endsWith('.mjs'));
  } catch {
    continue;
  }
  for (const f of archivos) {
    let src;
    try {
      src = readFileSync(new URL(f, abs), 'utf8');
    } catch {
      continue;
    }
    const relativos = [
      ...[...src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]),
      ...[...src.matchAll(/import\(\s*['"](\.[^'"]+)['"]\s*\)/g)].map((m) => m[1]),
    ];
    for (const rel of new Set(relativos)) {
      try {
        readFileSync(new URL(rel, new URL(f, abs)));
      } catch {
        rotosImport++;
        add(fallos, 'AUD-TOOL-01', `${dir}/${f}: import roto`,
          `${rel} no existe (los helpers estan en tools/lib/)`);
      }
    }
  }
}
if (!rotosImport) ok.push('todos los imports relativos resuelven');
}

// ---------------------------------------------------------------- 13. escalado de talentos
/**
 * El stat de escalado se INFIERE del texto del dataset, y un error ahi no da
 * fallo: da un numero plausible y equivocado. Por eso se comprueba aqui.
 *
 * Lo que se puede afirmar sin el juego delante:
 *
 *   - `statScaling` solo nombra perfiles que existen en la plantilla;
 *   - solo usa stats que la plantilla declara (mas los cuatro nombres heredados);
 *   - ningun golpe de un personaje queda sin stat resoluble.
 *
 * Lo que NO se puede comprobar aqui es que el stat sea el correcto: eso exige
 * contrastar con el juego, y se hace en los tests de `talent-scaling.spec.ts`
 * con los casos reales.
 */
console.log('=== 13. escalado de talentos ===');
if (t.statScaling && t.baseProfiles) {
  const perfiles = new Set(t.baseProfiles.map((p) => p.id));
  /**
   * Los cuatro nombres heredados valen siempre (`atk` -> `totalAtk`, etc., ver
   * `statDeEscalado`). Cualquier otro valor tiene que ser un stat o un derivado de
   * la plantilla: es lo que el autor declara desde que el campo dejo de ser una
   * lista cerrada.
   */
  const validos = new Set(['atk', 'hp', 'def', 'em']);
  for (const s of t.stats ?? []) validos.add(s.id);
  for (const d of t.derived ?? []) validos.add(d.id);
  const fantasmas = [];
  const invalidos = [];

  for (const [perfil, porHabilidad] of Object.entries(t.statScaling)) {
    if (!perfiles.has(perfil)) fantasmas.push(perfil);
    for (const [habilidad, stat] of Object.entries(porHabilidad ?? {})) {
      if (!validos.has(stat)) invalidos.push(`${perfil}.${habilidad}=${stat}`);
    }
  }

  if (fantasmas.length)
    add(fallos, 'AUD-SCALE-01', `statScaling nombra perfiles que no existen: ${fantasmas.slice(0, 5).join(', ')}`,
      'un id mal escrito no hace nada y nadie se entera');
  if (invalidos.length)
    add(fallos, 'AUD-SCALE-02', `statScaling usa stats invalidos: ${invalidos.slice(0, 5).join(', ')}`,
      'validos: atk, hp, def, em o un stat/derivado declarado en la plantilla');
  if (!fantasmas.length && !invalidos.length)
    ok.push(`statScaling coherente (${Object.keys(t.statScaling).length} perfiles declarados)`);
} else if (t.talentVars) {
  /**
   * Sin `statScaling` todo se infiere del texto. No es un fallo: es el modo
   * normal. Se deja dicho para que nadie lo lea como que falta configuracion.
   */
  ok.push('escalado inferido del dataset (la plantilla no declara excepciones)');
}

// ---------------------------------------------------------------- 14. clasificacion de golpes
/**
 * El clasificador decide que parametros se ofrecen como objetivo. Un golpe mal
 * excluido desaparece del selector en silencio; uno mal incluido ofrece
 * optimizar una tonteria.
 *
 * Lo que se puede comprobar con el dataset delante: que el clasificador no este
 * aceptando nombres que su propio texto desmiente. El control inverso es la
 * unica red que atrapa una exclusion que falta.
 */
if (talents?.entries) {
  console.log('=== 14. clasificacion de golpes ===');
  const DESMIENTEN = /Bonus|Absorption|Reduction|Increase|Cost|Duration|CD|Interval|Shield|Heal|Regen|Gain|Drain|Inherited|Consumption|Ratio|Radius/i;
  const aceptadosMalos = new Set();
  let golpes = 0;
  let total = 0;

  for (const e of talents.entries) {
    for (const hab of ['normal', 'skill', 'burst']) {
      for (const p of e.abilities?.[hab]?.params ?? []) {
        if (!Array.isArray(p.values) || !p.values.length) continue;
        total++;
        /** Se replica la regla del clasificador, sin importar la lib. */
        const esGolpe = /DMG/i.test(p.id) && !DESMIENTEN.test(p.id) && (!p.unit || p.unit === 'percent');
        if (esGolpe) golpes++;
        if (p.unit && p.unit === 'flat' && !DESMIENTEN.test(p.id) && /DMG/i.test(p.id)) {
          aceptadosMalos.add(p.id);
        }
      }
    }
  }

  /**
   * El control inverso no puede ser perfecto: un `flat` que mencione DMG y no
   * lo desmienta es sospechoso, no un fallo probado. Se avisa, no se falla.
   */
  if (aceptadosMalos.size)
    add(avisos, 'AUD-HIT-01', `${aceptadosMalos.size} parametros flat que mencionan DMG: ${[...aceptadosMalos].slice(0, 3).join(', ')}`,
      'puede ser un golpe con unidad equivocada');
  ok.push(`clasificacion: ${golpes} golpes de ${total} parametros`);
}

// ---------------------------------------------------------------- 15. infusiones declaradas
/**
 * La infusion convierte los golpes fisicos en elementales. Es una eleccion del
 * jugador, asi que se declara; lo que se comprueba aqui es que la declaracion no
 * apunte a nadie que no exista, porque un id mal escrito no hace nada.
 */
if (t.infusions && t.baseProfiles) {
  console.log('=== 15. infusiones declaradas ===');
  const perfiles = new Set(t.baseProfiles.map((p) => p.id));
  const validos = new Set(['physical', 'pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro']);
  const fantasmas = Object.keys(t.infusions).filter((id) => !perfiles.has(id));
  const invalidos = Object.entries(t.infusions).filter(([, e]) => !validos.has(e));

  if (fantasmas.length)
    add(fallos, 'AUD-INF-01', `infusions nombra perfiles que no existen: ${fantasmas.slice(0, 5).join(', ')}`,
      'un id mal escrito no infunde nada y nadie se entera');
  if (invalidos.length)
    add(fallos, 'AUD-INF-02', `infusions usa elementos invalidos: ${invalidos.slice(0, 5).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  if (!fantasmas.length && !invalidos.length)
    ok.push(`infusiones coherentes (${Object.keys(t.infusions).length} perfiles)`);
} else if (t.talentVars) {
  ok.push('sin infusiones declaradas: los golpes fisicos se quedan fisicos');
}

// ---------------------------------------------------------------- 16. pasivas declaradas
/**
 * Las pasivas y constelaciones no se pueden extraer del dataset: solo hay prosa,
 * y no toda prosa con un porcentaje es dano ("12% chance to obtain double the
 * product" es cocina). Se declaran a mano, y lo que el auditor puede vigilar es
 * que la declaracion sea coherente y que la cobertura se vea.
 */
if (t.declaradas) {
  console.log('=== 16. pasivas declaradas ===');
  const perfiles = new Set(t.baseProfiles.map((p) => p.id));
  const statsValidas = new Set(t.stats.map((s) => s.id));
  const condicionales = new Set(Object.keys(t.context?.conditionals ?? {}));
  const fantasmas = Object.keys(t.declaradas).filter((id) => !perfiles.has(id));
  const statsRotas = [];

  let total = 0;
  for (const [perfil, lista] of Object.entries(t.declaradas)) {
    total += lista.length;
    for (const h of lista) {
      for (const e of h.effects ?? []) {
        /**
         * Solo los efectos `stat` tienen `statId`. Los otros dos no: `flatDamage` cuelga
         * de `hpScalePct` y `resShred` de `resShredPct`. Validarlos como stats daba
         * `Zhongli.a4:undefined`, que parece un id mal escrito y era un tipo de efecto
         * que el auditor no conocia.
         */
        const tipo = e.kind ?? 'stat';
        if (tipo === 'stat') {
          if (!e.statId || !statsValidas.has(e.statId)) statsRotas.push(`${perfil}.${h.id}:${e.statId}`);
        } else if (tipo === 'flatDamage') {
          if (!Number.isFinite(e.hpScalePct)) statsRotas.push(`${perfil}.${h.id}: flatDamage sin hpScalePct`);
        } else if (tipo === 'resShred') {
          if (!Number.isFinite(e.resShredPct)) statsRotas.push(`${perfil}.${h.id}: resShred sin resShredPct`);
        } else if (tipo === 'dmgBonus') {
          /**
           * `dmgBonus` cuelga de `scaleStat` y `perPoint`. El stat tiene que existir en la
           * plantilla: un nombre mal escrito daria un termino que no compila y el motor lo
           * rechazaria AL OPTIMIZAR, que es el peor momento. Se caza aqui.
           */
          /**
           * Vale un stat o un derivado. `emTotal` (base + equipo) es un derivado, y la A2
           * de Alhaitham escala con el TOTAL de EM, no solo con lo que dan las piezas.
           */
          const derivados = new Set((t.derived ?? []).map((d) => d.id));
          if (!e.scaleStat || (!statsValidas.has(e.scaleStat) && !derivados.has(e.scaleStat))) {
            statsRotas.push(`${perfil}.${h.id}: dmgBonus con scaleStat "${e.scaleStat}" inexistente`);
          }
          if (!Number.isFinite(e.perPoint)) statsRotas.push(`${perfil}.${h.id}: dmgBonus sin perPoint`);
        } else {
          statsRotas.push(`${perfil}.${h.id}: tipo de efecto desconocido "${tipo}"`);
        }
        if (e.conditional && !condicionales.has(e.conditional)) {
          statsRotas.push(`${perfil}.${h.id}:cond_${e.conditional} inexistente`);
        }
      }
    }
  }

  if (fantasmas.length)
    add(fallos, 'AUD-DECL-01', `declaradas nombra perfiles que no existen: ${fantasmas.slice(0, 5).join(', ')}`);
  if (statsRotas.length)
    add(fallos, 'AUD-DECL-02', `declaradas usa stats o condicionales inexistentes: ${statsRotas.slice(0, 5).join(', ')}`,
      'un id mal escrito aplica 0 puntos en silencio');
  if (!fantasmas.length && !statsRotas.length)
    ok.push(`declaradas coherentes (${total} en ${Object.keys(t.declaradas).length} perfiles)`);
} else if (t.talentVars) {
  /**
   * Sin declarar no es un fallo: es el estado actual y la cobertura es 0. Se dice
   * la cifra en vez de dejarlo implicito, para que nadie lo lea como "ya estan".
   */
  ok.push(`pasivas declaradas: 0 de ${t.baseProfiles.length} perfiles (curaduria pendiente)`);
}

// ---------------------------------------------------------------- salida
console.log('\n' + '='.repeat(64));
if (avisos.length) {
  console.log(`AVISOS (${avisos.length})`);
  for (const a of avisos) console.log(`  [${a.codigo}] ${a.mensaje}${a.evidencia ? '  · ' + a.evidencia : ''}`);
}
/**
 * La cabecera FALLOS solo se imprime si los hay. Antes salia siempre, y un
 * test que busque la palabra para saber si el archivo esta sano se confundia
 * con la cabecera vacia.
 */
if (fallos.length) {
  console.log(`\nFALLOS (${fallos.length})`);
  for (const f of fallos) console.log(`  [${f.codigo}] ${f.mensaje}${f.evidencia ? '  · ' + f.evidencia : ''}`);
} else {
  console.log('SIN FALLOS');
}
console.log(`\ncomprobaciones OK: ${ok.length}`);
process.exit(fallos.length ? 1 : 0);
