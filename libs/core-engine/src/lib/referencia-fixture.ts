/**
 * De donde sale la plantilla de referencia para un test de integracion.
 *
 * POR QUE EXISTE
 * --------------
 * Un test que lee la plantilla publicada de verdad demuestra algo que un fixture
 * sintetico no: que el artefacto que se despliega es el que el motor entiende. Pero la
 * guardia `check:genres` prohibe nombrar un juego concreto en `libs/`, **tambien en los
 * specs**, y con razon: el motor no debe saber de juegos ni siquiera por un literal.
 *
 * Asi que la ruta se DESCRUBRE en vez de nombrarse:
 *
 *   1. `PARITY_TEMPLATE`, si esta en el entorno (para apuntar a otro juego sin tocar
 *      codigo).
 *   2. La plantilla mas grande de `apps/web/public/examples`, que es la completa; los
 *      demos son de unos pocos KB.
 *
 * Cualquier `.zenith.json` con `baseProfiles` sirve. El test no asume cual.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));

/** `libs/core-engine/src/lib` -> la raiz del monorepo. */
const RAIZ = resolve(AQUI, '..', '..', '..', '..');

export function rutaPlantilla(): string {
  const explicita = process.env.PARITY_TEMPLATE;
  if (explicita) {
    const p = resolve(RAIZ, explicita);
    if (!existsSync(p)) throw new Error(`PARITY_TEMPLATE apunta a algo que no existe: ${p}`);
    return p;
  }

  const dir = join(RAIZ, 'apps', 'web', 'public', 'examples');
  const candidatas = readdirSync(dir)
    .filter((f) => f.endsWith('.zenith.json'))
    .map((f) => join(dir, f))
    .filter((p) => {
      try {
        return Array.isArray(JSON.parse(readFileSync(p, 'utf8'))?.template?.baseProfiles);
      } catch {
        return false;
      }
    });

  /** La mas grande es la plantilla completa; los demos son de unos pocos KB. */
  candidatas.sort((a, b) => readFileSync(b).length - readFileSync(a).length);
  const elegida = candidatas[0];
  if (!elegida) throw new Error(`no hay ninguna plantilla .zenith.json con baseProfiles en ${dir}`);
  return elegida;
}
