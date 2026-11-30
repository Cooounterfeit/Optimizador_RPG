import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GameTemplateSchema, ItemSchema } from '@zenith/shared-types';

/** Lo que un ejemplo publicado contiene: plantilla e inventario de muestra. */
export interface ExamplePackage {
  template: ReturnType<typeof GameTemplateSchema.parse>;
  items: ReturnType<typeof ItemSchema.parse>[];
}

/**
 * Cargar un fixture de `demo/public/examples`
 * ==========================================
 * Tres de los ejemplos (`arpg`, `gacha`, `sandbox`) son SYMLINKS en git a otros
 * archivos del mismo directorio. Git los guarda con modo `120000` y contenido
 * igual a la ruta destino.
 *
 * En Windows sin modo desarrollador, el checkout materializa un symlink como un
 * archivo de TEXTO con aquella ruta dentro. `JSON.parse` recibe entonces el
 * nombre del destino y falla con `Unexpected token`.
 *
 * Esto resuelve el enlace a mano: si el contenido no empieza por `{`, se trata
 * como la ruta destino y se lee esa. Un archivo real (que si empieza por `{`)
 * se lee tal cual. Asi el fixture funciona en las dos plataformas, que es lo que
 * un dato de prueba deberia hacer.
 *
 * DEVUELVE EL PAQUETE VALIDADO, no `unknown`.
 *
 * Antes devolvia `unknown` y cada spec lo casteaba a su manera; tres de esos
 * casts eran incorrectos y el typecheck los marcaba (TS18046, TS2345, TS2698).
 * Validar aqui tiene una segunda ventaja: un ejemplo roto falla con el error de
 * esquema que dice QUE campo esta mal, no con un "no puedo leer la propiedad de
 * undefined" tres lineas despues.
 */
export function loadExample(file: string): ExamplePackage {
  const here = dirname(fileURLToPath(import.meta.url));
  const base = resolve(here, '../../../../demo/public/examples');
  const read = (name: string): string => readFileSync(resolve(base, name), 'utf8');

  let text = read(file);
  for (let depth = 0; depth < 5; depth++) {
    if (text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) break;
    // El contenido es un nombre de archivo: es un symlink sin materializar.
    text = read(text.trim());
  }

  const raw = JSON.parse(text) as { template?: unknown; items?: unknown };
  const template = GameTemplateSchema.safeParse(raw.template);
  if (!template.success) {
    throw new Error(`el ejemplo ${file} tiene una plantilla invalida: ${template.error.message}`);
  }
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    template: template.data,
    items: items.map((item, index) => {
      const parsed = ItemSchema.safeParse(item);
      if (!parsed.success) {
        throw new Error(`el objeto ${index + 1} de ${file} no es valido: ${parsed.error.message}`);
      }
      return parsed.data;
    }),
  };
}
