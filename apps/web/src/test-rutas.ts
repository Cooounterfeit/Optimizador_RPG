/**
 * Las rutas del repositorio que usan las pruebas.
 *
 * POR QUE NO SE USA `process.cwd()`
 * ---------------------------------
 * El mismo spec se lanza desde la raiz del monorepo (`npx vitest`), desde `apps/web` o desde
 * nx, y cada uno da un `cwd` distinto. Los tests que leian archivos del repo pasaban o
 * fallaban segun como se invocaran: `sets-cobertura` buscaba `docs/` en un sitio y
 * `comparacion-sincronizada` en otro.
 *
 * El valor lo fija `vite.config.mts` en `test.env`, que si sabe donde esta porque es el
 * propio archivo de configuracion.
 */
import { resolve } from 'node:path';

const RAIZ = process.env['ZENITH_REPO_ROOT'];
if (!RAIZ) {
  throw new Error('ZENITH_REPO_ROOT no esta definida: la fija vite.config.mts en `test.env`');
}

/** Raiz del monorepo. */
export const REPO = RAIZ;

/** Carpeta que CONTIENE el monorepo: el dataset y el GOOD viven al lado, no dentro. */
export const JUNTO_AL_REPO = resolve(REPO, '..');

/** Una ruta dentro del monorepo. */
export const enRepo = (...tramos: string[]): string => resolve(REPO, ...tramos);

/** Una ruta al lado del monorepo (dataset, GOOD). */
export const juntoAlRepo = (...tramos: string[]): string => resolve(JUNTO_AL_REPO, ...tramos);
