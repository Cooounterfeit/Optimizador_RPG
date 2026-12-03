/**
 * Carga `@zenith/inventory` desde un `.mjs`.
 *
 * POR QUE HACE FALTA
 * ------------------
 * La logica de las transformaciones vive en `libs/` para que la web pueda
 * ejecutarla. Pero las librerias se publican como TypeScript (`main` apunta a
 * `src/index.ts`) y Node no importa `.ts` sin ayuda.
 *
 * `jiti` resuelve eso en tiempo de ejecucion: el adaptador de `tools/` sigue
 * siendo un `.mjs` normal, sin build previo y sin duplicar la logica.
 *
 * Es `await` porque jiti carga el modulo de forma asincrona.
 */
import { createJiti } from 'jiti';

let promesa;

export function cargarInventario() {
  promesa ??= (async () => {
    const jiti = createJiti(import.meta.url, { interopDefault: true });
    return jiti.import('@zenith/inventory');
  })();
  return promesa;
}
