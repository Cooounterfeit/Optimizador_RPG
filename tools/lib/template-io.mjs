/**
 * Lectura y escritura de plantillas y de sus archivos de datos vecinos.
 *
 * POR QUE EXISTE
 * --------------
 * Una plantilla es CONFIGURACION: el catalogo de objetos y el codex viajan en
 * archivos aparte, enlazados por URL. Pero las herramientas se escribieron
 * cuando todo iba embebido, y al separarlo se quedaron sin catalogo que leer.
 *
 * Este modulo centraliza las dos formas para que cada herramienta no tenga que
 * saber en cual esta:
 *
 *   - embebido  -> `inventory.catalog` dentro del `.zenith.json`
 *   - separado  -> archivo vecino, apuntado por `inventory.catalogUrl`
 *
 * La convencion del vecino es lo unico que hay que conocer: mismos nombre y
 * carpeta que la plantilla, con `.catalog.json`.
 *
 *   apps/web/public/examples/genshin.zenith.json
 *   apps/web/public/examples/genshin.catalog.json   <- este
 *
 * Vive en `apps/web/public` y no en `demo/public`: `demo/` es el prototipo
 * archivado y no se despliega, asi que un archivo de ahi no lo sirve nadie.
 *
 * No se resuelve `catalogUrl` contra el disco: es una URL publica (`/examples/…`)
 * y su traduccion a ruta depende del despliegue. Se usa la convencion, que si es
 * portable, y se deja `--catalog` para el caso raro.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';

const SUFIJO = '.zenith.json';

/** Ruta del catalogo vecino segun la convencion. */
export function catalogSidecarPath(zenithPath) {
  const nombre = basename(zenithPath);
  const base = nombre.endsWith(SUFIJO) ? nombre.slice(0, -SUFIJO.length) : nombre.replace(/\.json$/, '');
  return join(dirname(zenithPath), `${base}.catalog.json`);
}

/** Ruta del codex vecino, si la plantilla lo enlaza por id. */
export function datasetSidecarPath(zenithPath, id) {
  return join(dirname(zenithPath), `${basename(zenithPath).split('.')[0]}.${id}.json`);
}

export function loadTemplate(zenithPath) {
  const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
  if (!pkg?.template) throw new Error(`${zenithPath}: no tiene bloque "template".`);
  return pkg;
}

export function saveTemplate(zenithPath, pkg) {
  writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
}

/**
 * Devuelve el catalogo, venga embebido o de su archivo.
 *
 * `donde` dice de donde salio, y se pasa a `saveCatalog` para devolverlo al
 * mismo sitio: una herramienta no debe cambiar el modo de empaquetado del
 * archivo que toca sin decirlo.
 */
export function loadCatalog(pkg, zenithPath, rutaExplicita) {
  const inv = pkg?.template?.extensions?.inventory;
  if (!inv) throw new Error('La plantilla no declara `extensions.inventory`.');

  if (inv.catalog?.entries) {
    return { catalog: inv.catalog, donde: 'embebido', ruta: null };
  }

  const ruta = rutaExplicita ?? catalogSidecarPath(zenithPath);
  if (!existsSync(ruta)) {
    throw new Error(
      `No hay catalogo embebido y no existe el vecino esperado:\n  ${ruta}\n` +
        'Genera el catalogo o pasa la ruta con --catalog.',
    );
  }

  const catalog = JSON.parse(readFileSync(ruta, 'utf8'));
  if (!Array.isArray(catalog.entries)) {
    throw new Error(`${ruta}: el catalogo no tiene una lista "entries".`);
  }
  return { catalog, donde: 'separado', ruta };
}

/** Escribe el catalogo donde estaba. No inventa un modo nuevo. */
export function saveCatalog(pkg, zenithPath, catalog, origen) {
  if (origen.donde === 'embebido') {
    pkg.template.extensions.inventory.catalog = catalog;
    saveTemplate(zenithPath, pkg);
    return `embebido en ${basename(zenithPath)}`;
  }

  writeFileSync(origen.ruta, `${JSON.stringify(catalog)}\n`, 'utf8');
  saveTemplate(zenithPath, pkg);
  return `separado en ${basename(origen.ruta)}`;
}

/** Lee un JSON de entrada obligatorio, con mensaje de uso en vez de traza. */
export function readJson(ruta, uso) {
  if (!ruta) {
    console.error(`Falta un argumento.\nUso: ${uso}`);
    process.exit(1);
  }
  if (!existsSync(ruta)) {
    console.error(`No existe: ${ruta}`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(ruta, 'utf8'));
}
