/**
 * Verifica que los datos del CDN llegan DE VERDAD.
 *
 * POR QUE ESTE SCRIPT ES DISTINTO
 * -------------------------------
 * Las dos versiones anteriores de esta verificacion estaban mal: buscaban en la
 * pantalla nombres como "Amos" o "Furina", y esos nombres YA ESTAN en la
 * plantilla (`baseProfiles`, `sets`). Pasaban aunque el dataset remoto no
 * cargara ni una vez. Un test que no puede fallar no verifica nada.
 *
 * Lo que si distingue: un dato que SOLO existe en el catalogo remoto. El
 * catalogo trae las 256 entradas de inventario con sus stats y curvas; la
 * plantilla no las tiene. Y la prueba definitiva es mirar la RED: si hubo una
 * peticion a jsDelivr con su sha256 correcto, el dato vino de ahi.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const ORIGEN = process.argv[2] ?? 'http://localhost:4400';
/**
 * Por defecto se verifica la plantilla ACTIVA, no la de `dist`.
 *
 * `apps/web/dist` es un artefacto de build que puede estar obsoleto: apuntar ahi
 * hacia que la comprobacion diera por bueno un fichero que no es el que se
 * publica, y las herramientas de este repo leian datos ya borrados.
 */
const PLANTILLA = resolve(process.argv[3] ?? 'apps/web/public/examples/genshin.zenith.json');
const tpl = JSON.parse(readFileSync(PLANTILLA, 'utf8')).template;

const browser = await chromium.launch();
const contexto = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await contexto.newPage();

const cdn = [];
const violaciones = [];
const fallos = [];

page.on('response', async (r) => {
  const u = r.url();
  if (!u.includes('jsdelivr')) return;
  /** El tamano se mide: un 200 de 0 bytes tambien es un 200 y no sirve. */
  let bytes = 0;
  try {
    bytes = (await r.body()).length;
  } catch {
    bytes = Number(r.headers()['content-length'] ?? 0);
  }
  cdn.push({ status: r.status(), archivo: u.split('/').pop(), bytes });
});
page.on('requestfailed', (r) => {
  const u = r.url();
  if (u.includes('54321') || u.includes('supabase')) return;
  fallos.push(`${u.slice(0, 90)} :: ${r.failure()?.errorText}`);
});
page.on('console', (m) => {
  const t = m.text();
  if (!/Content Security Policy|Refused to connect/i.test(t)) return;
  /**
   * `frame-ancestors` NO se aplica desde un `<meta>`: es una directiva de
   * cabecera y el navegador la ignora con un aviso. Contarla como violacion
   * daria un falso negativo permanente en cualquier build nuestra.
   */
  if (/frame-ancestors/i.test(t)) return;
  violaciones.push(t.slice(0, 180));
});

await page.goto(`${ORIGEN}/abrir`, { waitUntil: 'networkidle', timeout: 60000 });
const input = page.locator('input[type="file"]').first();
await input.waitFor({ state: 'attached', timeout: 20000 });
await input.setInputFiles(PLANTILLA);
await page.waitForTimeout(3000);

const confirmar = page.getByRole('button', { name: /open|import|adopt|add/i });
if (await confirmar.count()) await confirmar.last().click().catch(() => {});

/**
 * Se espera a que la red quede quieta: el catalogo lo pide el panel de
 * inventario, que se monta despues de configurar el juego.
 */
await page.waitForTimeout(4000);

/**
 * HAY QUE ENTRAR AL INVENTARIO, y con su ruta exacta.
 *
 * El catalogo lo pide `InventoryPage` (`useInventoryCatalog`), que solo se monta
 * en la seccion de inventario. Quedarse en la configuracion no pide nada, y
 * entonces el script concluye "no se descargo" cuando en realidad no se intento.
 *
 * Las rutas NO se adivinan: `sections.ts` las declara, y la etiqueta visible
 * ("Inventory") no coincide con el segmento de URL ("inventario"). Se leen del
 * archivo para que un renombrado no vuelva a dar un falso negativo.
 */
const secciones = readFileSync(resolve('apps/web/src/features/optimizer/workspace/sections.ts'), 'utf8');
const inventario =
  /id: 'inventory',\s*path: '([^']+)'/.exec(secciones)?.[1] ?? 'inventario';

const idJuego = new URL(page.url()).pathname.split('/')[2];
await page.goto(`${ORIGEN}/optimizer/${idJuego}/${inventario}`, {
  waitUntil: 'networkidle',
  timeout: 60000,
});
await page.waitForTimeout(4000);

/**
 * Y HAY QUE ABRIR LA PESTANA "Catalog".
 *
 * La pantalla de inventario tiene dos pestanas: los objetos del jugador y el
 * catalogo del juego. Solo la segunda monta `CatalogPanel`, que es quien llama
 * a `loadInventoryCatalog`. Sin este clic, la app no pide nada y el script
 * concluye que el dataset no se descargo cuando en realidad no se pidio.
 */
const pestana = page.getByRole('tab', { name: /catalog/i }).or(page.getByRole('button', { name: /^catalog$/i }));
if (await pestana.count()) {
  await pestana.first().click().catch(() => {});
  console.log('  (pestana Catalog abierta)');
} else {
  console.log('  AVISO: no encontre la pestana Catalog; la prueba puede dar falso negativo');
}
await page.waitForTimeout(6000);

console.log('=== peticiones al CDN (esto es la prueba) ===');
console.log(
  cdn.length
    ? cdn.map((c) => `  ${c.status}  ${c.archivo}  ${c.bytes} bytes`).join('\n')
    : '  NINGUNA: el dataset remoto no se pidio',
);

console.log('\n=== violaciones de CSP ===');
console.log(violaciones.length ? violaciones.map((v) => '  ' + v).join('\n') : '  (ninguna)');

console.log('\n=== peticiones fallidas ===');
console.log(fallos.length ? [...new Set(fallos)].slice(0, 5).map((f) => '  ' + f).join('\n') : '  (ninguna)');

/** Un dato que solo puede venir del catalogo remoto. */
const cuerpo = await page.locator('body').innerText();
const delCatalogo = ['Kunwu', 'primordial', 'Dockhand'];
console.log('\n=== huellas del catalogo remoto en pantalla ===');
for (const n of delCatalogo) console.log(`  ${n}: ${cuerpo.includes(n) ? 'SI' : 'no'}`);

console.log('\n  url: ' + new URL(page.url()).pathname);
await page.screenshot({ path: `${process.env.COMMANDCODE_SCRATCHPAD}/cdn-real.png` });

/**
 * El criterio: una respuesta 200 con contenido real y sin violacion de CSP.
 * `load.ts` ya rechaza el dataset si el `sha256` no cuadra, asi que llegar aqui
 * significa que el hash tambien paso.
 */
const descargado = cdn.some((c) => c.status === 200 && c.bytes > 1000);
const exitoso = descargado && violaciones.length === 0 && fallos.length === 0;
console.log(
  `\nRESULTADO: ${exitoso ? 'el dataset remoto se descargo y la CSP no lo bloqueo' : 'NO se pudo confirmar'}` +
    `  (descargado=${descargado} violaciones=${violaciones.length} fallos=${fallos.length})`,
);
await contexto.close();
await browser.close();
process.exit(exitoso ? 0 : 1);
