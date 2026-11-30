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
 * No nombra ningun juego a proposito: recorre las plantillas de ejemplo y
 * comprueba CADA puntero que encuentre. Un juego nuevo queda cubierto sin tocar
 * este archivo, y la guardia de generos sigue valiendo aqui dentro.
 */
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const ejemplos = resolve(raiz, 'demo/public/examples');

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

interface Punitor {
  ref: Record<string, unknown>;
  texto: string;
  archivo: string;
}

const punteros = (): Punitor[] => {
  const out: Punitor[] = [];
  for (const { archivo, template } of plantillas()) {
    const datasets = template.datasets as Record<string, Record<string, unknown>> | undefined;
    for (const ref of Object.values(datasets ?? {})) {
      const url = String(ref?.url ?? '').replace(/^\//, '');
      if (!url.endsWith('.json')) continue;
      const file = resolve(raiz, 'demo/public', url);
      out.push({ ref, texto: existsSync(file) ? readFileSync(file, 'utf8') : '', archivo });
    }
  }
  return out;
};

describe('punteros de dataset publicados', () => {
  const lista = punteros();

  it('la plantilla de ejemplo declara al menos un puntero', () => {
    expect(lista.length).toBeGreaterThan(0);
  });

  it('cada archivo existe y su sha256 es el publicado', () => {
    for (const { ref, texto, archivo } of lista) {
      // Texto vacio significa "el puntero apunta a un archivo que no esta".
      expect(texto.length, `sin archivo para un puntero de ${archivo}`).toBeGreaterThan(0);
      const real = createHash('sha256').update(texto).digest('hex');
      expect(real, `sha256 no coincide en ${archivo}`).toBe(ref.sha256);
    }
  });

  it('la version del archivo es la que anuncia el puntero', () => {
    for (const { ref, texto, archivo } of lista) {
      const contenido = JSON.parse(texto) as { version?: string };
      expect(contenido.version, `version no coincide en ${archivo}`).toBe(ref.version);
    }
  });

  it('el contenido no lleva marcado HTML: la UI nunca inyecta HTML', () => {
    for (const { texto, archivo } of lista) {
      expect(texto, `HTML en ${archivo}`).not.toContain('<strong>');
      expect(texto, `HTML en ${archivo}`).not.toContain('</');
    }
  });

  it('el codex trae texto de personajes, armas y sets', () => {
    for (const { ref, texto, archivo } of lista) {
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
