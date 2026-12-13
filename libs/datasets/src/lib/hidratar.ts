/**
 * Rellenar los stats base de los perfiles desde el dataset.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla es CONFIGURACION: lleva `id`, `name` y `assetKey` por personaje,
 * pero los 28 numeros de `base` son DATOS y viven en `characters.json`. Esta
 * funcion los vuelve a juntar justo antes de calcular.
 *
 * POR QUE SE EMPAREJA POR NOMBRE Y NO POR ID
 * ------------------------------------------
 * Los ids no coinciden entre los dos lados: la plantilla usa el id corto
 * (`Aino`, `HuTao`) y el dataset el de la fuente (`10000002`). Se comprobo: 0 de
 * 123 coinciden por id y 123 de 123 por nombre normalizado.
 *
 * EL CASO DEL VIAJERO
 * -------------------
 * `Traveler` aparece CATORCE veces en el dataset: uno por elemento y por gemelo
 * (`<id>-<elementoA>`, `<id>-<elementoB>`...). Sus stats base son iguales, pero el flag
 * de elemento NO: elegir el primero daba siempre el mismo elemento, y una variante de
 * otro elemento se calculaba como la primera.
 *
 * Por eso los perfiles con variante llevan el sufijo en el id (`<personaje>-<elemento>`)
 * y aqui se exige que coincida con el del dataset. Es una regla general, no un
 * caso especial del Viajero: si un juego tiene perfiles que se distinguen por un
 * sufijo, el mismo sufijo elige la entrada.
 */

/**
 * Las claves de ascension y constelacion, con sus defectos, salen de la misma
 * definicion que usa el motor (`leveling.phaseKey` / `leveling.constellationKey`).
 * Una copia local de `'ascension'` seria la cuarta y acabaria discrepando.
 *
 * Lo mismo con las claves del nivel de talento: las declara la plantilla
 * (`talentVars.talentLevelKeys`) y el defecto vive en `shared-types`
 * (`talentLevelKeysOf`). Antes eran tres literales aqui dentro.
 */
import { constellationKeyOf, phaseKeyOf, talentLevelKeysOf } from '@zenith/shared-types';

/** Normaliza para comparar: sin tildes, sin espacios, sin mayusculas. */
const normalizar = (texto: string): string =>
  String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();

/**
 * Sufijo que distingue variantes del mismo personaje (`<personaje>-<elemento>`).
 *
 * El id del dataset lo lleva pegado al numero (`<id>-<elemento>`): se toma lo que
 * va despues del ultimo guion. Si el id no tiene guion, el perfil no declara
 * variante y se empareja solo por nombre.
 */
const varianteDe = (id: string | number | undefined): string | null => {
  const partes = String(id ?? '').split('-');
  return partes.length > 1 ? normalizar(partes[partes.length - 1]) : null;
};

interface EntradaPersonaje {
  id?: string | number;
  name: string;
  base?: Record<string, number | string | null>;
}

interface PerfilConBase {
  id: string;
  name?: string;
  assetKey?: string;
  base?: Record<string, number>;
}

export interface HidratarReport {
  /** Perfiles que recibieron sus numeros del dataset. */
  hidratados: number;
  /** Perfiles que se quedaron con lo que traia la plantilla. */
  sinDatos: string[];
  /** Emparejamientos con mas de un candidato, y si sus bases coincidian. */
  ambiguos: { perfil: string; candidatos: number; basesIguales: boolean }[];
}

/**
 * Devuelve una plantilla NUEVA con los `base` rellenos.
 *
 * No muta la original: el objeto de la plantilla se usa en varios sitios a la
 * vez (la peticion, el equipo, la hoja) y modificarlo en un sitio cambiaria lo
 * que ven los demas.
 *
 * Si el dataset no llega o no trae el personaje, el perfil se queda como estaba.
 * Nunca se borra un `base` existente: la plantilla sigue siendo un respaldo
 * valido cuando el dataset falla, y eso es lo que permite cumplir "tolerar y
 * avisar" en vez de reventar.
 */
export function hidratarPerfiles<
  T extends {
    baseProfiles?: PerfilConBase[];
    /**
     * Las claves del perfil que son DEL JUGADOR las declara la plantilla. Se piden
     * aqui, en el tipo, porque la lista de exclusiones se arma con ellas: con la
     * lista constante, una plantilla que llama `nivel` a su nivel veia el 90 del
     * jugador pisado por el 1 del catalogo.
     */
    leveling?: {
      levelKey?: string;
      /** Nombre nuevo y viejo: `phaseKeyOf` hace la doble lectura. */
      phaseKey?: string;
      ascensionKey?: string;
      constellationKey?: string;
    };
    /**
     * El nivel de talento tambien es un numero DEL JUGADOR, y su clave la declara
     * la plantilla. Sin este bloque se usan los tres nombres de siempre.
     */
    talentVars?: { talentLevelKeys?: string[] };
  },
>(template: T, contenido: unknown): { template: T; report: HidratarReport } {
  const report: HidratarReport = { hidratados: 0, sinDatos: [], ambiguos: [] };
  const perfiles = template.baseProfiles ?? [];

  const entradas = (contenido as { entries?: EntradaPersonaje[] } | null)?.entries;
  if (!Array.isArray(entradas) || entradas.length === 0) {
    return { template, report: { ...report, sinDatos: perfiles.map((p) => p.id) } };
  }

  /** Indice por nombre normalizado; puede haber varios (por ejemplo el Viajero). */
  const porNombre = new Map<string, EntradaPersonaje[]>();
  for (const e of entradas) {
    const k = normalizar(e.name ?? '');
    if (!k) continue;
    const lista = porNombre.get(k);
    if (lista) lista.push(e);
    else porNombre.set(k, [e]);
  }

  const baseDe = (e: EntradaPersonaje) => {
    const b = e.base ?? {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(b)) {
      if (typeof v === 'number') out[k] = v;
    }
    return out;
  };

  const nuevos = perfiles.map((p) => {
    /** Se prueba por id, por nombre visible y por assetKey: cualquiera vale. */
    const claves = [p.id, p.name?.split('·')[0], p.assetKey]
      .filter(Boolean)
      .map((k) => normalizar(String(k)));

    let candidatos: EntradaPersonaje[] = [];
    for (const k of claves) {
      const lista = porNombre.get(k);
      if (lista?.length) {
        candidatos = lista;
        break;
      }
    }

    /**
     * Si el perfil lleva sufijo (`<personaje>-<elemento>`), se queda solo con la entrada
     * cuyo id termine igual. Sin esto, una variante se hidrataba con los flags de la
     * primera, porque todas comparten nombre.
     */
    if (candidatos.length > 1) {
      const sufijo = varianteDe(p.id);
      if (sufijo) {
        const porVariante = candidatos.filter((c) => varianteDe(c.id) === sufijo);
        if (porVariante.length) candidatos = porVariante;
      }
    }

    if (candidatos.length === 0) {
      report.sinDatos.push(p.id);
      return p;
    }

    const base = baseDe(candidatos[0]);
    if (Object.keys(base).length === 0) {
      report.sinDatos.push(p.id);
      return p;
    }

    if (candidatos.length > 1) {
      /**
       * Varios candidatos con el mismo nombre. Sus bases deberian coincidir
       * (el Viajero las tiene iguales); si no, se dice, porque entonces elegir
       * el primero es una decision y no un detalle.
       */
      const primera = JSON.stringify(base);
      const iguales = candidatos.every((c) => JSON.stringify(baseDe(c)) === primera);
      report.ambiguos.push({ perfil: p.id, candidatos: candidatos.length, basesIguales: iguales });
    }

    report.hidratados++;
    /**
     * LA FICHA DEL JUGADOR GANA SOBRE EL CATALOGO.
     *
     * El dataset publica TODOS los personajes a nivel 1, ascension 0, C0 y talentos
     * 1: es el catalogo, no la ficha de nadie. El GOOD dice los valores reales
     * (Eula: nivel 80, ascension 6, talentos 8/8/9).
     *
     * Antes se hacia `{...perfil, ...dataset}` y el catalogo PISABA la ficha: la
     * ascension 6 se convertia en 0 y los talentos 8 en 1. Medido contra GO, eso
     * daba Char. ATK 301.76 en vez de 317.98 y un multiplicador de talento del
     * 89.7 % en vez del 153.4 %.
     *
     * Los cuatro campos que describen al PERSONAJE del jugador se quedan con lo que
     * traiga el perfil; el resto (stats base, curvas, flags) sale del dataset, que es
     * lo que el catalogo si sabe.
     *
     * EL NIVEL NO TIENE NOMBRE FIJO
     * -----------------------------
     * La primera version era una constante con `'level'` dentro. Una plantilla que
     * llama `nivel` a esa clave no estaba en la lista, asi que el catalogo (nivel 1)
     * pisaba el nivel del jugador (90): el personaje quedaba a nivel 90 con los
     * numeros de nivel 1, y no habia ningun error. Lo mismo con la ascension: el
     * catalogo la trae a 0 y el motor la necesita para la fase de la curva.
     *
     * Por eso la lista se arma EN TIEMPO DE EJECUCION con las claves que declara la
     * plantilla, y solo cae a los nombres de siempre (`level`, `ascension`,
     * `constellation`, los talentos) cuando no declara ninguna.
     *
     * LOS TALENTOS TAMBIEN
     * --------------------
     * Los tres niveles de talento eran literales de este fichero. Ahora salen de
     * `talentVars.talentLevelKeys`, con los tres de siempre como defecto
     * (`talentLevelKeysOf`): una plantilla sin talentos no tiene por que ver tres
     * claves mas en la lista de exclusiones, y una que los llame de otra forma
     * conserva la ficha del jugador.
     */
    const delJugador = [
      template.leveling?.levelKey ?? 'level',
      phaseKeyOf(template.leveling),
      constellationKeyOf(template.leveling),
      ...talentLevelKeysOf(template.talentVars),
    ];
    const delCatalogo = { ...base };
    for (const clave of delJugador) {
      if (p.base?.[clave] !== undefined) delete delCatalogo[clave];
    }
    return { ...p, base: { ...(p.base ?? {}), ...delCatalogo } };
  });

  return { template: { ...template, baseProfiles: nuevos }, report };
}
