#!/usr/bin/env node
/**
 * Genera el dataset `codex`: el texto largo que la plantilla NO lleva dentro.
 *
 * QUE ES
 * ------
 * Constelaciones, pasivas, descripcion de armas con su pasiva por
 * refinamiento, y los bonos y piezas de cada set. Todo indexado por ID de
 * plantilla, nunca por nombre visible: el nombre se traduce, el id no.
 *
 * POR QUE ES UN DATASET Y NO VA EN LA PLANTILLA
 * ---------------------------------------------
 * Medido: el texto de este juego en ingles son ~1.8 MB y la plantilla entera
 * 146 KB. Embeberlo multiplicaria por diez el archivo que se parsea al abrir.
 * Como dataset es una descarga diferida que queda cacheada.
 *
 * SANEADO
 * -------
 * Los textos de GO traen marcado (`<strong>`, `<cryo>`, `<c>`). Aqui se
 * convierte a texto plano: la UI nunca inyecta HTML, y si algun dia se quiere
 * color por elemento se hace con un parser de lista blanca en componentes.
 *
 * LO QUE NO ENCUENTRA SE OMITE
 * ----------------------------
 * Cada clave se resuelve por su archivo; si no existe, la entrada no se escribe
 * y se cuenta en el resumen. Nunca se inventa texto.
 *
 * Uso:
 *   node tools/gen-codex.mjs <zenith.json> <locales/en> [salida.json]
 *
 * Con salida escribe el dataset; sin ella, escribe el puntero en la plantilla.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const [, , zenithPath, localeDir, outPath] = process.argv;
if (!zenithPath || !localeDir) {
  console.error('Uso: node tools/gen-codex.mjs <zenith.json> <locales/en> [salida.json]');
  process.exit(1);
}

const leer = (file) => JSON.parse(readFileSync(file, 'utf8'));
const leerLocale = (file) => {
  const full = `${localeDir}/${file}`;
  return existsSync(full) ? leer(full) : undefined;
};

/**
 * Marcado de GO a texto plano.
 *
 * Se quitan las etiquetas y se conservan los saltos, que es como el juego
 * separa parrafos. No se decodifican entidades: los textos de GO no las usan
 * para nada que cambie el sentido.
 */
const limpiar = (valor) => {
  if (valor === undefined || valor === null) return undefined;
  const texto = String(valor)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return texto.length > 0 ? texto : undefined;
};

/**
 * Algunos campos vienen como `{ "0": "texto" }` en vez de texto plano.
 *
 * GO lo hace para los textos que cambian con una version del juego; hoy solo
 * hay una, asi que se toma la primera. No se concatenan: serian dos versiones
 * del mismo parrafo.
 */
const texto = (valor) => {
  if (typeof valor === 'string') return limpiar(valor);
  if (valor && typeof valor === 'object') return limpiar(Object.values(valor)[0]);
  return undefined;
};

const pkg = leer(zenithPath);
const template = pkg.template;

const codex = { version: '', profiles: {}, items: {}, sets: {} };
const faltan = [];

// ---------- personajes ----------
/** Orden de las constelaciones y pasivas: como las numera el juego. */
const CONSTELACIONES = [1, 2, 3, 4, 5, 6];
const PASIVAS = [1, 2, 3];

for (const profile of template.baseProfiles ?? []) {
  const clave = profile.assetKey ?? profile.id;
  const loc = leerLocale(`char_${clave}_gen.json`);
  if (!loc) {
    faltan.push(`profile ${clave}`);
    continue;
  }

  const entries = [];

  for (const n of CONSTELACIONES) {
    const entrada = loc[`constellation${n}`];
    if (!entrada) continue;
    const nombre = texto(entrada.name);
    const descripcion = texto(entrada.description);
    if (!nombre) continue;
    entries.push({
      id: `constellation${n}`,
      name: nombre,
      ...(descripcion ? { description: descripcion } : {}),
      rank: n,
      kind: 'constellation',
    });
  }

  for (const n of PASIVAS) {
    const entrada = loc[`passive${n}`];
    if (!entrada) continue;
    const nombre = texto(entrada.name);
    const descripcion = texto(entrada.description);
    if (!nombre) continue;
    entries.push({
      id: `passive${n}`,
      name: nombre,
      ...(descripcion ? { description: descripcion } : {}),
      kind: 'passive',
    });
  }

  if (entries.length === 0) {
    faltan.push(`profile ${clave} (sin entradas)`);
    continue;
  }

  const titulo = texto(loc.title);
  const descripcion = texto(loc.description);
  codex.profiles[clave] = {
    ...(titulo ? { title: titulo } : {}),
    ...(descripcion ? { description: descripcion } : {}),
    entries,
  };
}

// ---------- armas ----------
/**
 * El catalogo puede estar EMBEBIDO o en su archivo vecino. Las dos formas valen.
 *
 * Leerlo solo de `template.extensions.inventory.catalog` fue un bug real: al
 * separar el catalogo del `.zenith.json` (que es donde debe vivir: la plantilla
 * es configuracion, no datos), este generador escribio el codex con CERO armas
 * y encima lo dio por bueno. Sin armas no hay textos, y el codex queda inutil.
 */
const { loadTemplate, loadCatalog } = await import('./lib/template-io.mjs');
const pkgConCatalogo = loadTemplate(zenithPath);
const armas = loadCatalog(pkgConCatalogo, zenithPath).catalog.entries.filter(
  (entrada) => entrada.type === 'weapon',
);

for (const arma of armas) {
  const loc = leerLocale(`weapon_${arma.key}_gen.json`);
  if (!loc) {
    faltan.push(`weapon ${arma.key}`);
    continue;
  }

  /**
   * La pasiva por refinamiento viene como `{ "0": {...}, "1": {...} }`, donde
   * cada valor es a su vez `{ "0": "texto" }`. Se aplana en `{ "1": texto }`.
   */
  const pasiva = {};
  for (const n of [1, 2, 3, 4, 5]) {
    const bruto = loc.passiveDescription?.[String(n - 1)] ?? loc.passiveDescription?.[String(n)];
    const limpio = texto(bruto);
    if (limpio) pasiva[String(n)] = limpio;
  }

  const nombre = texto(loc.name);
  const descripcion = texto(loc.description);
  const nombrePasiva = texto(loc.passiveName);

  codex.items[arma.key] = {
    ...(nombre ? { name: nombre } : {}),
    ...(descripcion ? { description: descripcion } : {}),
    ...(nombrePasiva ? { passiveName: nombrePasiva } : {}),
    ...(Object.keys(pasiva).length > 0 ? { passive: pasiva } : {}),
  };
}

// ---------- sets ----------
for (const set of template.sets ?? []) {
  const loc = leerLocale(`artifact_${set.id}_gen.json`);
  if (!loc) {
    faltan.push(`set ${set.id}`);
    continue;
  }

  const bonuses = {};
  for (const [piezas, texto_] of Object.entries(loc.setEffects ?? {})) {
    const limpio = texto(texto_);
    if (limpio) bonuses[piezas] = limpio;
  }

  const pieces = {};
  for (const [ranura, pieza] of Object.entries(loc.pieces ?? {})) {
    const nombre = texto(pieza?.name);
    if (!nombre) continue;
    const descripcion = texto(pieza?.desc);
    pieces[ranura] = { name: nombre, ...(descripcion ? { description: descripcion } : {}) };
  }

  const nombre = texto(loc.setName);
  codex.sets[set.id] = {
    ...(nombre ? { name: nombre } : {}),
    ...(Object.keys(bonuses).length > 0 ? { bonuses } : {}),
    ...(Object.keys(pieces).length > 0 ? { pieces } : {}),
  };
}

const perfiles = Object.keys(codex.profiles).length;
const items = Object.keys(codex.items).length;
const sets = Object.keys(codex.sets).length;
const entradas = Object.values(codex.profiles).reduce((n, p) => n + (p.entries?.length ?? 0), 0);

if (!outPath) {
  console.log('sin ruta de salida: no se escribio nada');
  console.log(`(se generarian ${perfiles} perfiles, ${items} armas, ${sets} sets)`);
  process.exit(0);
}

/**
 * La version sale del CONTENIDO, no de una fecha escrita a mano.
 *
 * Si el autor republica y olvida subir la version, el navegador seguiria con la
 * copia vieja para siempre; calculandola del hash, cualquier cambio la mueve.
 *
 * OJO CON EL ORDEN, que aqui ya costo un bug: hay DOS valores distintos.
 *
 *  - `version` identifica el contenido. Se calcula SIN la propia version (no se
 *    puede hashear un texto que depende de su hash), asi que se hashea el
 *    cuerpo con la version vacia.
 *  - `sha256` comprueba la INTEGRIDAD del archivo servido. Debe ser el hash de
 *    los bytes EXACTOS que se escriben, version ya puesta.
 *
 * Calcularlo antes de escribir la version producia un archivo que nunca casaba
 * con su propio hash: `loadDataset` lo rechazaba en todas las cargas.
 */
codex.version = '';
const contenido = `${JSON.stringify(codex, null, 2)}\n`;
codex.version = createHash('sha256').update(contenido).digest('hex').slice(0, 12);

const final = `${JSON.stringify(codex, null, 2)}\n`;
const sha = createHash('sha256').update(final).digest('hex');

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, final, 'utf8');

/**
 * El puntero se actualiza en la plantilla con la MISMA version y hash, para que
 * plantilla y dataset no puedan quedar desfasados.
 */
const relativa = `/${outPath.replace(/\\/g, '/').replace(/^.*?demo\/public\//, '')}`;
template.datasets = {
  ...(template.datasets ?? {}),
  codex: { kind: 'codex', url: relativa, version: codex.version, sha256: sha },
};
writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const kb = Math.round((Buffer.byteLength(final) / 1024) * 10) / 10;
console.log(`codex: ${perfiles} perfiles (${entradas} entradas), ${items} armas, ${sets} sets`);
console.log(`salida: ${outPath} (${kb} KB)`);
console.log(`puntero: ${relativa} @ ${codex.version}`);
console.log(`sin datos: ${faltan.length}`);
if (faltan.length) {
  console.log('  (se omiten, a proposito; nunca se inventa texto)');
  for (const item of faltan.slice(0, 10)) console.log(`  - ${item}`);
  if (faltan.length > 10) console.log(`  ... y ${faltan.length - 10} mas`);
}
