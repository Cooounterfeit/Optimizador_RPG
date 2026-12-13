import { condVar, ctxVar } from './context.js';

/**
 * Los requisitos de una pasiva o constelacion declarada (`declaradas[].requires`).
 *
 * MAPA LIBRE, NO DOS CAMPOS FIJOS
 * -------------------------------
 * Antes era `{ ascension?: 1..6, constellation?: 1..6 }`: los nombres y el tope
 * de UN juego dentro del contrato generico. Un juego de rangos no podia exigir
 * nada.
 *
 * Ahora cada clave se busca en la base del perfil y, si no esta, en el contexto.
 * `{ ascension: 2 }` sigue siendo valido sin migrar nada (la clave del perfil se
 * llama asi), y un juego de rangos escribe `{ rango: 3 }`.
 */
export type Requisitos = Record<string, number>;

/**
 * Nombres HEREDADOS de requisito.
 *
 * Una plantilla guardada puede llamar `fase` a la clave de su fase
 * (`phaseKey`) y seguir exigiendo con el nombre viejo (`requires.ascension`).
 * Se siguen leyendo: la clave declarada dice DONDE vive el dato, el nombre viejo
 * dice QUE hay que comparar.
 */
const CLAVE_HEREDADA_FASE = 'ascension';
const CLAVE_HEREDADA_RANGO = 'constellation';

/**
 * Los valores contra los que se comprueba un requisito.
 *
 * Es la base del perfil (todas sus claves) mas el contexto resuelto, que ya trae
 * el prefijo (`ctx_` / `cond_`). Un requisito puede depender de una eleccion de la
 * busqueda y no solo del personaje.
 *
 * Ademas se rellenan los alias heredados: si la plantilla declara que su fase vive
 * en `base.fase`, un `requires.ascension` cuenta con `fase`. Lo mismo con el rango
 * y `constellationKey`.
 */
export function valoresDeRequisitos(
  base: Record<string, number>,
  opciones: {
    /** Clave del perfil que guarda la fase (`leveling.phaseKey`). */
    phaseKey?: string;
    /** Clave del perfil que guarda el rango (`leveling.constellationKey`). */
    constellationKey?: string;
    /** Contexto resuelto, con prefijo `ctx_` / `cond_`. */
    contexto?: Record<string, number>;
  } = {},
): Record<string, number> {
  const valores: Record<string, number> = { ...base, ...(opciones.contexto ?? {}) };

  const fase = opciones.phaseKey;
  if (fase !== undefined) {
    const v = valores[fase];
    if (typeof v === 'number') valores[CLAVE_HEREDADA_FASE] = v;
  }
  const rango = opciones.constellationKey;
  if (rango !== undefined) {
    const v = valores[rango];
    if (typeof v === 'number') valores[CLAVE_HEREDADA_RANGO] = v;
  }
  return valores;
}

/**
 * Valor de un requisito: la clave del perfil, y si no esta, el contexto.
 *
 * Una clave que no existe vale 0, que es lo que hacia el motor cuando leia
 * `Number(base[clave] ?? 0)`. Un requisito positivo deja de cumplirse, que es la
 * respuesta conservadora; uno de 0 se cumple, que es la verdad: no se exige nada.
 */
function valorDeRequisito(clave: string, valores: Record<string, number>): number {
  const delPerfil = valores[clave];
  if (typeof delPerfil === 'number') return delPerfil;
  const delCtx = valores[ctxVar(clave)];
  if (typeof delCtx === 'number') return delCtx;
  const delCond = valores[condVar(clave)];
  return typeof delCond === 'number' ? delCond : 0;
}

/**
 * EL unico filtro de `requires`. Lo usan el motor (dos sitios) y la app (el
 * generador de objetivos de golpe), para que no puedan discrepar.
 *
 * Sin `requires` se cumple siempre: una pasiva que no exige nada existe siempre.
 */
export function requisitosCumplidos(
  requires: Requisitos | undefined,
  valores: Record<string, number>,
): boolean {
  for (const [clave, minimo] of Object.entries(requires ?? {})) {
    const v = valorDeRequisito(clave, valores);
    /** `!(v >= minimo)` cubre un minimo que no sea un numero: no se cumple. */
    if (!(v >= minimo)) return false;
  }
  return true;
}
