import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Un puntero de dataset contra el archivo que se sirve.
 *
 * Este test existe por un bug real: el generador calculaba el sha256 del JSON
 * ANTES de escribir `version`, asi que el archivo publicado nunca casaba con
 * su propio hash y `loadDataset` lo rechazaba en todas las cargas. No fallaba
 * nada al generarlo; solo se veia al descargarlo.
 *
 * DOS FORMAS DE PUNTERO, y las dos se comprueban:
 *
 *   relativa (`/examples/x.json`)  el archivo vive en `apps/web/public`
 *   absoluta (`https://…`)         el archivo se sirve desde un CDN
 *
 * Antes solo entendia la primera y leia de `demo/public`, el prototipo que ya no
 * se despliega. Comprobar el hash de un archivo que no se sirve no protege nada:
 * un puntero roto en la app real pasaba la prueba.
 *
 * Las absolutas NO se descargan aqui: un test no debe depender de la red ni
 * fallar porque un CDN tenga un mal dia. Lo que si se exige es que cumplan las
 * dos condiciones que hacen verificable lo que llega: declarar `sha256` y fijar
 * un commit. Si alguna falta, la comprobacion de integridad de `load.ts` no
 * puede hacer su trabajo en produccion, y eso si es un fallo del repo.
 */
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
/** Raiz servida por la app: `/x.json` se resuelve como `apps/web/public/x.json`. */
const SERVIBLE = resolve(raiz, 'apps/web/public');
const ejemplos = resolve(SERVIBLE, 'examples');

/** Todas las plantillas de ejemplo, con su ruta. */
const plantillas = (): { archivo: string; template: Record<string, unknown> }[] => {
  if (!existsSync(ejemplos)) return [];
  return readdirSync(ejemplos)
    .filter((name) => name.endsWith('.zenith.json'))
    .flatMap((name) => {
      try {
        const raw = JSON.parse(readFileSync(resolve(ejemplos, name), 'utf8'));
        return raw?.template ? [{ archivo: name, template: raw.template }] : [];
      } catch {
        return [];
      }
    });
};

/** Si la URL apunta a otro origen: se sirve por red y no hay archivo local. */
const esRemota = (url: string): boolean => /^https?:\/\//i.test(url);

interface Puntero {
  ref: Record<string, unknown>;
  /** Vacio si el archivo no esta en disco (caso de una URL remota). */
  texto: string;
  archivo: string;
  url: string;
}

const punteros = (): Puntero[] => {
  const out: Puntero[] = [];
  for (const { archivo, template } of plantillas()) {
    const datasets = template.datasets as Record<string, Record<string, unknown>> | undefined;
    for (const ref of Object.values(datasets ?? {})) {
      const url = String(ref?.url ?? '');
      if (!url.endsWith('.json')) continue;

      if (esRemota(url)) {
        out.push({ ref, texto: '', archivo, url });
        continue;
      }

      const file = resolve(SERVIBLE, url.replace(/^\//, ''));
      out.push({
        ref,
        texto: existsSync(file) ? readFileSync(file, 'utf8') : '',
        archivo,
        url,
      });
    }
  }
  return out;
};

const locales = () => punteros().filter((p) => !esRemota(p.url));
const remotas = () => punteros().filter((p) => esRemota(p.url));

describe('punteros de dataset publicados', () => {
  it('la plantilla de ejemplo declara al menos un puntero', () => {
    expect(punteros().length).toBeGreaterThan(0);
  });

  it('cada archivo local existe y su sha256 es el publicado', () => {
    for (const { ref, texto, archivo } of locales()) {
      // Texto vacio significa "el puntero apunta a un archivo que no esta".
      expect(texto.length, `sin archivo para un puntero de ${archivo}`).toBeGreaterThan(0);
      const real = createHash('sha256').update(texto).digest('hex');
      expect(real, `sha256 no coincide en ${archivo}`).toBe(ref.sha256);
    }
  });

  it('la version del archivo local es la que anuncia el puntero', () => {
    for (const { ref, texto, archivo } of locales()) {
      const contenido = JSON.parse(texto) as { version?: string };
      expect(contenido.version, `version no coincide en ${archivo}`).toBe(ref.version);
    }
  });

  it('el contenido local no lleva marcado HTML: la UI nunca inyecta HTML', () => {
    for (const { texto, archivo } of locales()) {
      expect(texto, `HTML en ${archivo}`).not.toContain('<strong>');
      expect(texto, `HTML en ${archivo}`).not.toContain('</');
    }
  });

  it('el codex local trae texto de personajes, armas y sets', () => {
    for (const { ref, texto, archivo } of locales()) {
      if (ref.kind !== 'codex') continue;
      const contenido = JSON.parse(texto) as {
        profiles?: Record<string, unknown>;
        items?: Record<string, unknown>;
        sets?: Record<string, unknown>;
      };
      expect(Object.keys(contenido.profiles ?? {}).length, `sin perfiles en ${archivo}`).toBeGreaterThan(0);
      expect(Object.keys(contenido.items ?? {}).length, `sin armas en ${archivo}`).toBeGreaterThan(0);
      expect(Object.keys(contenido.sets ?? {}).length, `sin sets en ${archivo}`).toBeGreaterThan(0);
    }
  });
});

describe('punteros de dataset remotos', () => {
  it('una URL remota declara sha256: sin el no se puede verificar lo que llega', () => {
    for (const { ref, archivo } of remotas()) {
      expect(Boolean(ref.sha256), `sin sha256 en ${archivo}`).toBe(true);
    }
  });

  it('una URL remota fija un commit, no una rama', () => {
    for (const { url, archivo } of remotas()) {
      /**
       * Apuntar a `main` haria que cada push cambiara el archivo bajo los pies
       * de los usuarios y el sha256 publicado dejaria de cuadrar.
       */
      expect(/@[0-9a-f]{7,64}(\/|$)/i.test(url), `sin commit fijo en ${archivo}: ${url}`).toBe(true);
    }
  });
});
