/**
 * Curvas de arma: extraccion desde una fuente y aplicacion al catalogo.
 *
 * Logica PURA. Recibe objetos y devuelve objetos.
 *
 * POR QUE AQUI Y NO EN `tools/`
 * -----------------------------
 * El autor de una plantilla usa estas transformaciones desde la web, subiendo
 * los archivos que le da la comunidad. Un `.mjs` con `readFileSync` no se puede
 * llamar desde el navegador. `tools/` queda como adaptador de disco.
 *
 * Este archivo no nombra ningun juego: todo lo que cambia entre juegos entra por
 * parametro (los renombres de stat, la lista de descartes).
 */

/** Curvas indexadas por nombre: `curva -> [multiplicador por nivel]`. */
export type CurvasArma = Record<string, number[]>;

export interface ArmaStat {
  base: number;
  curve: string;
  ascension?: number[];
  percent?: boolean;
}

export interface ExtraccionArmas {
  levels: number;
  units: { percent: string[] };
  curves: CurvasArma;
  weapons: Record<string, { stats: Record<string, ArmaStat> }>;
}

export interface ExtractWeaponReport {
  armas: number;
  curvas: number;
  curvasUsadas: number;
  statsPorcentuales: number;
  ignoradasPorCurvaDesconocida: number;
  /** Comprobacion de humo: un arma de muestra con su valor a nivel 1 y 90. */
  muestra?: { clave: string; stat: string; nivel1: number; nivel90: number };
}

/** Forma laxa de la fuente: dos bloques con `expCurve` y `data`. */
interface FuenteArmas {
  expCurve?: Record<string, number[]>;
  data?: Record<
    string,
    {
      mainStat?: { type?: string; base?: number; curve?: string };
      subStat?: { type?: string; base?: number; curve?: string };
      ascensionBonus?: Record<string, number[]>;
    }
  >;
}

/**
 * Valor de un stat de arma a un nivel.
 *
 * Se expone porque es la comprobacion que delata una tabla transpuesta: si a
 * nivel 1 y a nivel 90 sale lo mismo, el multiplicador cayo a 1 y el arma vale
 * igual siempre. Ese fue un error real: ATK 198 a nivel 90 en vez de 509,6.
 */
export function weaponStatValue(
  stat: ArmaStat,
  curva: number[] | undefined,
  level: number,
  ascensionThresholds: number[],
): number {
  if (!curva) return 0;
  const multiplicador = curva[level] ?? 0;
  const escalones = ascensionThresholds.filter((t) => level > t).length;
  const asc = stat.ascension?.[escalones] ?? 0;
  const valor = stat.base * multiplicador * (stat.percent ? 100 : 1) + asc;
  return Math.round(valor * 100) / 100;
}

export interface ExtractWeaponOptions {
  /** Niveles a conservar. El indice del array es el nivel. */
  levels?: number;
  /** Traduccion `stat de la fuente -> stat de la plantilla`. */
  renames?: Record<string, string>;
  /** Cortes de ascension, para la comprobacion de humo. */
  ascensionThresholds?: number[];
}

/**
 * Convierte la fuente en el archivo neutral que consume el aplicador.
 *
 * `renames` es imprescindible y va fuera del codigo: el stat del ataque base
 * suele llamarse igual que un stat plano de la plantilla, y escribirlo tal cual
 * lo sumaria dos veces. Es traduccion de vocabulario, no logica.
 */
export function extractWeaponCurves(
  fuente: FuenteArmas,
  options: ExtractWeaponOptions = {},
): { datos: ExtraccionArmas; report: ExtractWeaponReport } {
  const niveles = options.levels ?? 90;
  const renames = options.renames ?? {};
  const umbrales = options.ascensionThresholds ?? [20, 40, 50, 60, 70, 80];

  const source = fuente.expCurve ?? {};
  const data = fuente.data ?? {};

  const curves: CurvasArma = {};
  for (const [nombre, valores] of Object.entries(source)) {
    if (!Array.isArray(valores) || valores.length < 2) continue;
    curves[nombre] = valores.slice(0, niveles + 1);
  }

  const percent = new Set<string>();
  const weapons: ExtraccionArmas['weapons'] = {};
  const curvasUsadas = new Set<string>();
  let ignoradas = 0;

  for (const [clave, entrada] of Object.entries(data)) {
    const stats: Record<string, ArmaStat> = {};
    const fuentes = [entrada.mainStat, entrada.subStat].filter(Boolean) as NonNullable<
      FuenteArmas['data']
    >[string]['mainStat'][];

    for (const s of fuentes) {
      if (!s?.type || typeof s.base !== 'number' || !s.curve) continue;
      if (!curves[s.curve]) {
        ignoradas++;
        continue;
      }
      curvasUsadas.add(s.curve);

      /**
       * El renombrado va ANTES de decidir si es porcentual: el destino decide
       * como se escribe. Asi la convencion del id de la plantilla se evalua
       * sobre el id de la plantilla, no sobre el de la fuente.
       */
      const destino = renames[s.type] ?? s.type;
      const pct = destino.endsWith('_');
      if (pct) percent.add(destino);

      /** El bono de ascension se busca por el nombre en ORIGEN. */
      const asc = entrada.ascensionBonus?.[s.type];

      stats[destino] = {
        base: s.base,
        curve: s.curve,
        ...(Array.isArray(asc) && asc.some((v) => v !== 0) ? { ascension: asc } : {}),
        ...(pct ? { percent: true } : {}),
      };
    }

    if (Object.keys(stats).length) weapons[clave] = { stats };
  }

  const datos: ExtraccionArmas = {
    levels: niveles,
    units: { percent: [...percent].sort((a, b) => a.localeCompare(b)) },
    curves,
    weapons,
  };

  /** Comprobacion de humo: la primera arma y su primer stat. */
  const primera = Object.keys(weapons)[0];
  let muestra: ExtractWeaponReport['muestra'];
  if (primera) {
    const statId = Object.keys(weapons[primera].stats)[0];
    const s = weapons[primera].stats[statId];
    /**
     * El nivel alto es el que declara la fuente, no un 90 fijo: un juego con
     * otro tope daria 0 y la comprobacion no diria nada.
     */
    const curva = curves[s.curve] ?? [];
    const nivelAlto = Math.min(niveles, curva.length - 1);
    muestra = {
      clave: primera,
      stat: statId,
      nivel1: weaponStatValue(s, curva, 1, umbrales),
      nivel90: weaponStatValue(s, curva, nivelAlto, umbrales),
    };
  }

  return {
    datos,
    report: {
      armas: Object.keys(weapons).length,
      curvas: Object.keys(curves).length,
      curvasUsadas: curvasUsadas.size,
      statsPorcentuales: percent.size,
      ignoradasPorCurvaDesconocida: ignoradas,
      muestra,
    },
  };
}

interface ConCatalogo {
  extensions?: { inventory?: { catalog?: { entries: any[]; curves?: unknown } } };
}

export interface ApplyWeaponReport {
  curvasEscritas: number;
  curvas: number;
  armasReescritas: number;
  armasSinDatos: number;
  armas: number;
  statsEscritos: string[];
  conValorFijo: string[];
}

/**
 * Escribe en el catalogo la tabla de curvas y los stats con curva.
 *
 * Las curvas se TRANSPONEN al publicarlas. La fuente las da `curva -> niveles`,
 * que es comodo de auditar; el motor las busca al reves, `nivel -> curva`. Sin
 * transponer, `curves["40"]` es `undefined`, el multiplicador cae a 1 y todas
 * las armas valen lo mismo a cualquier nivel.
 *
 * Los stats que la fuente no trae se CONSERVAN: el catalogo puede tener stats
 * extra que otro proceso calculo, y borrarlos perderia dato bueno.
 */
export function applyWeaponCurveStats(
  template: ConCatalogo,
  datos: ExtraccionArmas,
): { template: ConCatalogo; report: ApplyWeaponReport } {
  const catalogo = template.extensions?.inventory?.catalog;
  if (!catalogo?.entries) {
    throw new Error('La plantilla no tiene catalogo de inventario.');
  }

  const porNivel: Record<string, Record<string, number>> = {};
  for (const [nombre, valores] of Object.entries(datos.curves ?? {})) {
    if (!Array.isArray(valores)) continue;
    valores.forEach((v, nivel) => {
      if (nivel === 0) return;
      porNivel[String(nivel)] ??= {};
      porNivel[String(nivel)][nombre] = v;
    });
  }
  catalogo.curves = porNivel;

  let reescritas = 0;
  let sinDatos = 0;
  const statsEscritos = new Set<string>();

  for (const entrada of catalogo.entries) {
    const fuente = datos.weapons?.[entrada.key];
    if (!fuente?.stats) {
      if (entrada.type === 'weapon') sinDatos++;
      continue;
    }

    const stats = { ...(entrada.stats ?? {}) };
    for (const [stat, definicion] of Object.entries(fuente.stats)) {
      stats[stat] = definicion;
      statsEscritos.add(stat);
    }
    entrada.stats = stats;
    reescritas++;
  }

  const conValorFijo = catalogo.entries
    .filter(
      (e) =>
        e.type === 'weapon' &&
        e.stats &&
        Object.values(e.stats).some((s: any) => s && s.value !== undefined),
    )
    .map((e) => e.key);

  return {
    template,
    report: {
      curvasEscritas: Object.keys(porNivel).length,
      curvas: Object.keys(porNivel).length,
      armasReescritas: reescritas,
      armasSinDatos: sinDatos,
      armas: catalogo.entries.filter((e) => e.type === 'weapon').length,
      statsEscritos: [...statsEscritos].sort((a, b) => a.localeCompare(b)),
      conValorFijo,
    },
  };
}
