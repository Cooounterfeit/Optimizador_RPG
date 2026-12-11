/// <reference types='vitest' />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

/**
 * Raiz del monorepo, calculada desde ESTE archivo.
 *
 * `process.cwd()` no sirve: el mismo spec se lanza desde la raiz, desde `apps/web` o desde
 * nx, y cada uno da un cwd distinto. Las pruebas que leian archivos del repo pasaban o
 * fallaban segun como se invocaran, y eso es peor que una prueba que siempre falla. El
 * valor se publica a `test.env` y las pruebas lo leen de ahi.
 */
const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

/**
 * CSP solo en el build: en desarrollo bloquearia el WebSocket del HMR.
 *
 * Las imagenes pueden venir de cualquier HTTPS: el creador pega la base de su
 * CDN en `template.assets.sources` y no sube archivos a Supabase. Los scripts
 * siguen limitados a `'self'`; `connect-src` sigue cerrado a Supabase y al CDN
 * de datasets.
 *
 * POR QUE `cdn.jsdelivr.net` ESTA ABIERTO
 * ---------------------------------------
 * Los datos de un juego (catalogo, codex) viven en un repositorio aparte y la
 * plantilla los enlaza por URL. Sin este dominio, el navegador bloquea la
 * descarga y el juego se abre sin textos ni objetos.
 *
 * Lo que hace seguro abrirlo es lo que ya hay en `libs/datasets`: cada dataset
 * trae su `sha256` en la plantilla y se verifica ANTES de parsear. Un archivo
 * alterado en el CDN no se carga. Lo que se cede es que la peticion pueda salir
 * a ese dominio, no la integridad de lo que llega.
 *
 * Se usa jsDelivr y no `raw.githubusercontent.com` por dos razones concretas:
 * jsDelivr cachea de verdad, y GitHub aplica limites de peticiones en su
 * hospedaje de archivos que no son un CDN.
 */
const cspPlugin: Plugin = {
  name: 'zenith-csp',
  apply: 'build',
  transformIndexHtml() {
    const CSP = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "worker-src 'self' blob:",
      "connect-src 'self' https://*.supabase.co https://cdn.jsdelivr.net",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ');

    return [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ];
  },
};

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/web',
  server: {
    port: 4200,
    host: 'localhost',
  },
  preview: {
    port: 4300,
    host: 'localhost',
  },
  plugins: [react(), tailwindcss(), cspPlugin],
  worker: {
    format: 'es' as const,
  },
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: '@zenith/web',
    watch: false,
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    testTimeout: 60_000,
    /**
     * En CI, dos hilos y no mas.
     *
     * Esta app tiene ~96 archivos de test. Vitest por defecto abre un worker
     * por nucleo disponible, y en un runner de 2 nucleos eso significa 96
     * archivos peleando por dos turnos de CPU. El sintoma no es lentitud: es
     * que `findByRole` deja de ver cambios porque los timers del entorno no
     * avanzan, y un test que aislado tarda 1,4 s expira a los 15 s con
     * "Unable to find role=button" —parece un fallo de producto y no lo es—.
     * Dos hilos dejan CPU para que los timers corran.
     */
    maxWorkers: process.env['CI'] ? 2 : undefined,
    /**
     * Vitest da por fallida la corrida si su RPC interno revienta, aunque todas
     * las pruebas pasen. Bajo cobertura en un runner de 2 nucleos aparece
     * `[vitest-worker]: Timeout calling "onTaskUpdate"`: el principal tarda mas de
     * lo que el worker espera en contestarle. En esa corrida pasaron 1033/1033 y
     * el job salio en 1 igual.
     *
     * La opcion SI existe en Vitest 3.2.7 y es la documentada para esto. Queda
     * comprobado en el paquete instalado, que es la unica fuente que cuenta:
     *   - `vitest/dist/config.d.ts`: `configDefaults.dangerouslyIgnoreUnhandledErrors`.
     *   - `vitest/dist/chunks/cli-api.*.js`: `if (errors.length &&
     *     !this.config.dangerouslyIgnoreUnhandledErrors) process.exitCode = 1;`
     *     (es el sitio que convierte en exit 1 un error no manejado recogido por
     *     la corrida; ese es justo el caso de `onTaskUpdate`).
     *   - `vitest/dist/chunks/cac.*.js`: opcion de CLI `--dangerouslyIgnoreUnhandledErrors`.
     * Y llega al config resuelto: con `CI` puesta el reporter de diagnostico
     * imprimia `dangerouslyIgnoreUnhandledErrors: true`. Si no existiera, Vitest
     * la habria descartado y ese valor seria `undefined`.
     *
     * Se ignora SOLO ese tipo de error y SOLO en CI. Cualquier prueba que falle
     * sigue haciendo fallar la corrida: esto no toca aserciones ni resultados.
     * El otro sintoma del mismo timeout —un clic que se pierde cuando el worker
     * se queda sin turno— se arregla en `CharacterSheetPage.spec.tsx`, no aqui.
     */
    dangerouslyIgnoreUnhandledErrors: Boolean(process.env['CI']),
    // `nx affected` corre lint, tsc y vitest a la vez: con 4 núcleos una prueba
    // de un segundo puede pasar de los 30 s y caer por timeout, no por una
    // aserción. El margen es del entorno; ver `test-setup.ts`.
    // Las pruebas nunca tocan el proyecto real: sin variables, todo va a mock.
    env: {
      VITE_USE_MOCKS: '1',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
      ZENITH_REPO_ROOT: REPO_ROOT,
    },
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
      reporter: ['lcov', 'text-summary'],
    },
  },
}));
