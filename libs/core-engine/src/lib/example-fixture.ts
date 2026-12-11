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
 * Cargar un fixture de `libs/core-engine/test-fixtures`
 * ====================================================
 * Los fixtures viven JUNTO AL CODIGO, no en `demo/`.
 *
 * Antes se leian de `demo/public/examples`, que es el prototipo archivado y no
 * se despliega. Eso hacia que los tests de la libreria dependieran de una
 * carpeta que el producto ya no usa: mover o borrar la demo rompia el motor, y
 * una libreria no puede depender de la demo de la aplicacion.
 *
 * Varios de aquellos ejemplos eran symlinks a otro archivo del mismo
 * directorio. Aqui se guardan como COPIAS REALES con su propio nombre: en
 * Windows sin modo desarrollador git materializa un symlink como un archivo de
 * texto con la ruta destino dentro, y `JSON.parse` fallaba con
 * `Unexpected token`. El resolutor de abajo lo tolera, pero no depender de el es
 * mejor que tolerarlo.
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
  /** `src/lib` -> `test-fixtures`, subiendo dos niveles. */
  const base = resolve(here, '../../test-fixtures');
  const read = (name: string): string => readFileSync(resolve(base, name), 'utf8');

  let text = read(file);
  for (let depth = 0; depth < 5; depth++) {
    if (text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) break;
    // El contenido es un nombre de archivo: un symlink sin materializar.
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
