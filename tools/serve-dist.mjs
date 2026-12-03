/**
 * Sirve `apps/web/dist` con las dos cosas que importan para verificar la CSP:
 * cabeceras de un servidor estatico real y un SPA fallback.
 *
 * POR QUE NO VALE `vite preview`
 * ------------------------------
 * Hace falta controlar las cabeceras (para no colar el JS con un MIME raro) y
 * sobre todo servir la app con la CSP ya inyectada en el HTML, que es lo que
 * hay en produccion. Un servidor de 40 lineas es mas facil de auditar que una
 * configuracion.
 *
 * Uso: node tools/serve-dist.mjs [puerto]
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const puerto = Number(process.argv[2] ?? 4400);
const raiz = resolve('apps/web/dist');

const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

createServer((req, res) => {
  const pedida = decodeURIComponent((req.url ?? '/').split('?')[0]);

  /**
   * Se normaliza y se comprueba que sigue dentro de `dist`: sin esto, una ruta
   * con `..` serviria archivos de fuera del build.
   */
  let ruta = resolve(join(raiz, normalize(pedida)));
  if (!ruta.startsWith(raiz)) {
    res.writeHead(403).end('fuera del build');
    return;
  }

  if (existsSync(ruta) && statSync(ruta).isDirectory()) ruta = join(ruta, 'index.html');

  /** SPA fallback: una ruta sin archivo devuelve index.html, como en el hosting real. */
  if (!existsSync(ruta)) ruta = join(raiz, 'index.html');

  res.writeHead(200, { 'Content-Type': tipos[extname(ruta)] ?? 'application/octet-stream' });
  createReadStream(ruta).pipe(res);
}).listen(puerto, 'localhost', () => {
  console.log(`dist servido en http://localhost:${puerto}`);
});
