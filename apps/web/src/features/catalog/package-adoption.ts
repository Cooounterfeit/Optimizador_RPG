import {
  importGame,
  parsePackage,
  type GamePackage,
  type PackageDeps,
} from '@zenith/data-access';

/**
 * Adoptar un optimizador ajeno
 * ============================
 * Un paquete `.zenith.json` es lo que produce el boton de exportar: la plantilla
 * con sus formulas, sus conjuntos y sus reglas, mas el inventario si lo tiene.
 * Hasta ahora se podia exportar pero no volver a entrar, y eso dejaba el
 * circuito abierto por la mitad: el unico modo de tener un juego con reglas de
 * inventario era escribirlo a mano pieza a pieza.
 *
 * Esto NO decide que juegos existen. Acepta lo que venga en el archivo, le da
 * un id libre y lo guarda como un juego del usuario. Es la razon por la que el
 * producto puede seguir sin conocer ningun juego concreto y aun asi abrir uno
 * real: el juego viaja como contenido, no como codigo.
 *
 * La validacion no se repite aqui: `parsePackage` ya rechaza un paquete que no
 * sea de Zenith o cuya plantilla no cumpla el esquema. Duplicar esas reglas
 * seria tener dos versiones que se separan a la primera de cambio.
 */

/** Lo que se puede contar de un paquete antes de guardarlo, para la vista previa. */
export interface PackageSummary {
  name: string;
  gameId: string;
  stats: number;
  slots: number;
  sets: number;
  objectives: number;
  profiles: number;
  /** Si el juego declara reglas de inventario: es lo que habilita importar GOOD. */
  declaresInventory: boolean;
  /** Lo que trae el archivo, que se sumara al inventario del juego nuevo. */
  items: number;
}

/**
 * Lee un archivo sin tocar la base.
 *
 * Devuelve el resumen y el error por separado en vez de lanzar: la vista previa
 * necesita el mensaje para pintarlo al lado del campo, y un `try/catch` en el
 * componente para algo que es el caso normal —un archivo que no es de
 * Zenith— acabaria siendo un `catch` que solo asigna una variable.
 */
export function readPackageFile(
  raw: unknown,
): { pkg: GamePackage; summary: PackageSummary } | { error: string } {
  let pkg: GamePackage;
  try {
    pkg = parsePackage(raw);
  } catch (cause) {
    return {
      error:
        cause instanceof Error && cause.message
          ? cause.message
          : 'The file is not a Zenith optimizer.',
    };
  }

  const template = pkg.template;
  return {
    pkg,
    summary: {
      name: template.name || template.gameId,
      gameId: template.gameId,
      stats: template.stats.length,
      slots: template.slots.length,
      sets: template.sets.length,
      objectives: template.objectives.length,
      profiles: template.baseProfiles.length,
      declaresInventory: Boolean(template.extensions?.inventory),
      items: pkg.items.length,
    },
  };
}

/** Guarda el paquete como un juego mas y devuelve su id. */
export async function adoptPackage(raw: unknown, deps: PackageDeps): Promise<{ id: string }> {
  const result = await importGame(raw, deps);
  return { id: result.id };
}
