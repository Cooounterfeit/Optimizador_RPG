/**
 * Convertir el dataset de talentos en los valores que espera el motor.
 *
 * POR QUE EXISTE
 * --------------
 * El dataset guarda los parametros indexados por HABILIDAD y NOMBRE:
 *
 *   { abilities: { normal: { params: [{ id: 'Frostflake Arrow DMG', values: [...] }] } } }
 *
 * El motor espera un mapa plano `ruta -> serie`, con la MISMA ruta que declara
 * `context.values[].from.path` (`normal.Frostflake Arrow DMG`). Esta funcion
 * hace esa traduccion una vez por busqueda, y esta en `libs/datasets` porque es
 * quien conoce el formato del dataset; el motor no debe saberlo.
 *
 * POR QUE NO SE FILTRA POR OBJETIVO
 * ---------------------------------
 * Se entrega el personaje entero. Filtrar por las rutas que el objetivo de turno
 * menciona obligaria a este modulo a leer formulas, y ademas romperia al cambiar
 * de objetivo sin recargar: el jugador cambiaria de ataque y veria el mismo
 * numero. El mapa es pequeno (unas decenas de series) y se arma una vez.
 */

/** Forma laxa de una entrada de `talents.json`, para no atarse a un esquema. */
interface TalentsEntry {
  name: string;
  abilities?: Record<
    string,
    { name?: string; params?: { id: string; values: number[] | null }[] }
  >;
}

const normalizar = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * Mapa `ruta -> serie` del personaje, o `null` si el dataset no lo trae.
 *
 * La busqueda del personaje se hace por nombre normalizado: el dataset usa el
 * nombre visible ("Hu Tao", "Kamisato Ayaka") y la plantilla usa un id
 * (`HuTao`), asi que comparar en crudo fallaria justo en los nombres compuestos.
 */
export function talentsOf(
  contenido: unknown,
  nombrePersonaje: string | null | undefined,
): Record<string, number[]> | null {
  if (!nombrePersonaje) return null;

  const entradas = (contenido as { entries?: TalentsEntry[] } | null)?.entries;
  if (!Array.isArray(entradas) || entradas.length === 0) return null;

  const buscado = normalizar(nombrePersonaje);
  const entrada =
    entradas.find((e) => normalizar(e.name) === buscado) ??
    /** El id de la plantilla pierde los espacios: `HuTao` vs "Hu Tao". */
    entradas.find((e) => normalizar(e.name).replace(/\s+/g, '') === buscado);

  if (!entrada?.abilities) return null;

  const valores: Record<string, number[]> = {};
  for (const [habilidad, bloque] of Object.entries(entrada.abilities)) {
    for (const parametro of bloque?.params ?? []) {
      if (!Array.isArray(parametro.values) || parametro.values.length === 0) continue;
      valores[`${habilidad}.${parametro.id}`] = parametro.values;
    }
  }

  return Object.keys(valores).length > 0 ? valores : null;
}
