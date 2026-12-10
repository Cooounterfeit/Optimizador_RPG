/**
 * Efectos numericos del TEXTO de refinamiento de un objeto.
 *
 * POR QUE EXISTE
 * --------------
 * El catalogo resume las pasivas de cada arma, pero se queda corto: 192 efectos frente a 251 del
 * texto. El dato que falta esta en el dataset; el problema es que nadie lo leia. Esto lo lee, sin
 * tocar el dataset.
 *
 * LO QUE NO PUEDE HACER, Y POR ESO TRES CUBETAS
 * ---------------------------------------------
 * Una frase como "ATK +12 % despues de derrotar a un enemigo" NO es un bono fijo. Sumarla siempre
 * da un numero plausible y alto, que es el peor modo de fallo del proyecto. Asi que cada efecto
 * sale clasificado:
 *
 *   sumable       -> se puede sumar siempre.
 *   condicional   -> depende de un estado; se lista, no se aplica.
 *   no-expresable -> no hay stat donde ponerlo (crit por habilidad, escudo) o no hay regla.
 *
 * Solo la primera cubeta la consume el inventario.
 *
 * EL EMPAREJAMIENTO
 * -----------------
 * El valor es el primer `%` de la SUBCLAUSULA que case con la regla, no el primero de la frase. Sin
 * eso, "Skill DMG 16 % and Skill CRIT Rate 6 %" daba `critRate_ = 16`: el numero de un efecto
 * puesto en otro. Cuando una frase tiene mas de un porcentaje se parte por comas y `and`, para que
 * cada numero quede junto a su etiqueta.
 */

/** Regla declarada por la plantilla: etiqueta -> stat, o descarte con motivo. */
export interface ReglaEfecto {
  /** Expresion regular sobre la subclausula. */
  match: string;
  /** Stats a los que corresponde el numero. Si falta, la regla descarta. */
  statIds?: string[];
  /** Motivo del descarte, para el informe. */
  skip?: string;
}

/** Un efecto que el inventario puede sumar sin preguntar. */
export interface EfectoSumable {
  statId: string;
  value: number;
  /** Clausula de la que salio, para poder rastrearlo. */
  clausula: string;
}

export type EfectoDeTexto =
  | ({ clase: 'sumable' } & EfectoSumable)
  | { clase: 'condicional'; motivo: string; clausula: string; value: number }
  | { clase: 'no-expresable'; motivo: string; clausula: string; value: number };

/**
 * Palabras que convierten un efecto en condicional: dispara con algo, escala con algo, se acumula o
 * depende del equipo. La lista es deliberadamente amplia: es mejor no sumar un bono real que sumar
 * uno que no tienes.
 */
const DISPARADOR =
  /when|after|upon|on hit|while|for every|for each|each |every \d|up to|maximum|max\.? \d|stacks?|party|nearby|switch|equipped with|if |during|within|once every|per \d|for \d+\s?s|trigger/i;

/** Critico de UNA habilidad: la plantilla tiene un critico global, no por golpe. */
const CRIT_POR_HABILIDAD = /\b(normal|charged|plunging|elemental skill|elemental burst|skill|burst)\b[^.]*?\bcrit/i;

const sinEtiquetas = (texto: string): string =>
  texto.replace(/<[^>]+>/g, '').replace(/\\n/g, '\n');

/**
 * Extrae los efectos numericos de un texto de refinamiento.
 *
 * `reglas` se aplica EN ORDEN y gana la primera que case, igual que el mapa de la plantilla: las
 * reglas de descarte van delante.
 */
export function efectosDelTexto(
  descripcion: string,
  reglas: readonly ReglaEfecto[],
): EfectoDeTexto[] {
  const compiladas = reglas.map((regla) => ({ ...regla, re: new RegExp(regla.match, 'i') }));
  const salida: EfectoDeTexto[] = [];

  for (const frase of sinEtiquetas(descripcion ?? '').split(/\n|\.\s|;/)) {
    const porcentajes = (frase.match(/%/g) ?? []).length;
    if (!porcentajes) continue;

    /** Con un solo numero, la etiqueta compuesta ("Normal and Charged") se conserva entera. */
    const trozos = porcentajes === 1 ? [frase] : frase.split(/,|\band\b/i);

    /**
     * El disparador se mira en la FRASE, no en el trozo: al partir "For every 1,000 DEF, ATK +4 %"
     * el "for every" se queda en el trozo sin numero y el otro pareceria fijo. Si la frase depende
     * de un estado, todos sus trozos dependen.
     */
    const fraseCondicionada = DISPARADOR.test(frase);

    for (const trozo of trozos) {
      const numero = /(\d+(?:\.\d+)?)\s*%/.exec(trozo);
      if (!numero) continue;
      const value = Number(numero[1]);
      const clausula = trozo.trim().replace(/[.\s]+$/, '');

      const regla = compiladas.find((candidata) => candidata.re.test(clausula));
      if (!regla) {
        salida.push({ clase: 'no-expresable', motivo: 'sin regla', clausula, value });
        continue;
      }
      if (regla.skip || !regla.statIds?.length) {
        salida.push({
          clase: 'no-expresable',
          motivo: regla.skip ?? 'la regla no declara stat',
          clausula,
          value,
        });
        continue;
      }
      if (fraseCondicionada || DISPARADOR.test(clausula)) {
        salida.push({
          clase: 'condicional',
          motivo: 'depende de un estado, una carga o una escala',
          clausula,
          value,
        });
        continue;
      }
      if (CRIT_POR_HABILIDAD.test(clausula)) {
        salida.push({
          clase: 'no-expresable',
          motivo: 'critico de una habilidad: la plantilla solo tiene critico global',
          clausula,
          value,
        });
        continue;
      }
      for (const statId of regla.statIds) salida.push({ clase: 'sumable', statId, value, clausula });
    }
  }

  return salida;
}

/** Solo lo que el inventario puede sumar. */
export function efectosSumables(
  descripcion: string,
  reglas: readonly ReglaEfecto[],
): EfectoSumable[] {
  return efectosDelTexto(descripcion, reglas)
    .filter((efecto): efecto is Extract<EfectoDeTexto, { clase: 'sumable' }> => efecto.clase === 'sumable')
    .map(({ statId, value, clausula }) => ({ statId, value, clausula }));
}
