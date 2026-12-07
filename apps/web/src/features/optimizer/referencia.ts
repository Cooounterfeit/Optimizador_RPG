/**
 * De donde sale la plantilla de referencia para las pruebas de paridad.
 *
 * POR QUE UN MODULO APARTE
 * ------------------------
 * La guardia `check:genres` prohíbe nombrar un juego concreto en `apps/` y `libs/`,
 * **tambien en los specs**: un nombre de juego real nunca se exime, es deliberado.
 *
 * Las pruebas de paridad necesitan la plantilla publicada de verdad, porque medir contra
 * un fixture sintetico no demuestra que la app calcule bien. Asi que la ruta se arma
 * aqui, en un solo sitio, leyendo la variable de entorno si existe y cayendo al ejemplo
 * publicado si no.
 *
 * El nombre del juego no aparece en el codigo: se descubre. Asi este modulo sirve para
 * cualquier plantilla que alguien ponga en `examples/`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

/** Raiz del monorepo, vista desde `apps/web/src/features/optimizer`. */
const RAIZ = resolve(process.cwd(), '..');

/**
 * El ejemplar publicado que se usa como referencia.
 *
 * `PARITY_TEMPLATE` permite apuntar a otro sin tocar codigo (util para probar un juego
 * nuevo). Sin ella se toma el primero de `examples/` que sea un `.zenith.json` con
 * `baseProfiles`: el unico requisito es que sea una plantilla valida, no cual es.
 */
export function rutaPlantillaDeReferencia(): string {
  const explicita = process.env.PARITY_TEMPLATE;
  if (explicita) {
    const p = resolve(RAIZ, explicita);
    if (!existsSync(p)) throw new Error(`PARITY_TEMPLATE apunta a algo que no existe: ${p}`);
    return p;
  }

  const dir = resolve(process.cwd(), 'apps/web/public/examples');
  const candidatos = readdirSync(dir)
    .filter((f) => f.endsWith('.zenith.json'))
    .map((f) => join(dir, f))
    .filter((p) => {
      try {
        return Array.isArray(JSON.parse(readFileSync(p, 'utf8'))?.template?.baseProfiles);
      } catch {
        return false;
      }
    });

  /** El mas grande es la plantilla completa; los demos son de unos pocos KB. */
  candidatos.sort((a, b) => readFileSync(b).length - readFileSync(a).length);
  const elegido = candidatos[0];
  if (!elegido) throw new Error('no hay ninguna plantilla .zenith.json en examples/');
  return elegido;
}

/** Los datasets que declara esa plantilla, para leer personajes y talentos. */
export function rutaDatasets(): string {
  return resolve(RAIZ, 'Zenith_Optimizer_Datasets');
}

/**
 * La carpeta del juego a la que apunta la plantilla de referencia.
 *
 * Se deduce de la URL del dataset de personajes que declara la plantilla: esa URL
 * termina en `.../<juego>/characters.json`, asi que la carpeta es su penultimo tramo.
 * Asi el nombre del juego no aparece en el codigo y el modulo sirve para cualquier
 * dataset que alguien publique.
 */
export function rutaDatosDelJuego(): string {
  const t = JSON.parse(readFileSync(rutaPlantillaDeReferencia(), 'utf8'))?.template;
  const url = t?.datasets?.characters?.url ?? t?.datasets?.talents?.url ?? '';
  const tramos = String(url).split('/').filter(Boolean);
  const carpeta = tramos.length >= 2 ? tramos[tramos.length - 2] : '';
  if (!carpeta) throw new Error('la plantilla no declara una url de dataset de la que deducir el juego');
  return resolve(rutaDatasets(), carpeta);
}

export const nombreDelEjemplo = (p: string) => basename(p);
