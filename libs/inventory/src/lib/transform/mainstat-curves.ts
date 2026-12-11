/**
 * Curvas de stat principal de artefacto: normalizacion y aplicacion.
 *
 * Logica PURA. No lee ni escribe archivos: recibe objetos y devuelve objetos.
 *
 * POR QUE AQUI Y NO EN `tools/`
 * -----------------------------
 * Estas transformaciones las ejecuta el autor de la plantilla desde la web. Un
 * `.mjs` que hace `readFileSync` no se puede llamar desde el navegador, y el
 * autor no instala Node. La herramienta de `tools/` queda como adaptador de
 * disco para CI; la web importa esta misma funcion.
 *
 * Por eso nada de este archivo puede nombrar un juego: recibe ids de stat y
 * devuelve los mismos ids.
 */

/** Una stat es porcentual si su id termina en `_`. Convencion de la plantilla. */
export function esPorcentual(statId: string): boolean {
  return statId.endsWith('_');
}

export interface CurvasMainStat {
  unit: { percent: string[]; flat: string[] };
  levels: Record<string, Record<string, Array<[number, number]>>>;
}

/**
 * Detecta si los valores vienen en fraccion (0.466) y no en porcentaje (46.6).
 *
 * Se decide POR STAT, nunca por archivo. Un criterio global falla siempre: las
 * estadisticas planas tienen valores de cientos o miles y dominan el maximo del
 * archivo, tapando que las porcentuales vienen como 0.07. Resultado: se
 * escribian sin multiplicar y las builds salian con un 1 % del bono real.
 *
 * Por stat funciona: una estadistica porcentual de pieza nunca vale menos de 1
 * en porcentaje, asi que un maximo por debajo de 1 solo puede ser fraccion.
 */
export function estaEnFraccion(valores: unknown[]): boolean {
  const numeros = valores.filter((v): v is number => typeof v === 'number');
  if (numeros.length === 0) return false;
  const maximo = Math.max(...numeros);
  return maximo > 0 && maximo < 1;
}

const redondear = (v: number) => Math.round(v * 100) / 100;

export interface NormalizeReport {
  rarezas: string[];
  statsPorRareza: Record<string, number>;
  nivelesPorRareza: Record<string, number>;
  corregidasDeFraccion: string[];
}

/**
 * Adapta una tabla indexada por nivel (`{rareza: {stat: [v0, v1, ...]}}`) al
 * formato neutral `{unit, levels}` que consume el aplicador.
 *
 * El indice del array es el nivel, que es como lo guardan las bases de datos de
 * artefactos: el nivel no se repite porque es la posicion.
 */
export function normalizeMainStatCurves(
  origen: Record<string, Record<string, unknown>>,
): { curvas: CurvasMainStat; report: NormalizeReport } {
  const percent = new Set<string>();
  const flat = new Set<string>();
  const levels: CurvasMainStat['levels'] = {};
  const corregidas = new Set<string>();

  for (const [rareza, porStat] of Object.entries(origen)) {
    levels[rareza] = {};
    for (const [stat, valores] of Object.entries(porStat)) {
      if (!Array.isArray(valores)) continue;

      const porcentual = esPorcentual(stat);
      (porcentual ? percent : flat).add(stat);

      const factor = porcentual && estaEnFraccion(valores) ? 100 : 1;
      if (factor === 100) corregidas.add(stat);

      levels[rareza][stat] = valores.map((v, nivel) => [
        nivel,
        redondear((typeof v === 'number' ? v : 0) * factor),
      ]);
    }
  }

  const statsPorRareza: Record<string, number> = {};
  const nivelesPorRareza: Record<string, number> = {};
  for (const [rareza, porStat] of Object.entries(levels)) {
    statsPorRareza[rareza] = Object.keys(porStat).length;
    const primera = Object.values(porStat)[0];
    nivelesPorRareza[rareza] = primera?.length ?? 0;
  }

  return {
    curvas: { unit: { percent: [...percent].sort((a, b) => a.localeCompare(b)), flat: [...flat].sort((a, b) => a.localeCompare(b)) }, levels },
    report: {
      rarezas: Object.keys(levels),
      statsPorRareza,
      nivelesPorRareza,
      corregidasDeFraccion: [...corregidas].sort((a, b) => a.localeCompare(b)),
    },
  };
}

/** Lo minimo de una plantilla que esta transformacion necesita tocar. */
interface ConReglasInventario {
  extensions?: { inventory?: { rules?: Record<string, any> } };
}

export interface ApplyMainStatReport {
  escritas: number;
  rarezas: string[];
  maxPorRareza: Record<string, number>;
  sinStatDeclarada: string[];
  conMenosDeTresPuntos: string[];
  sospechosasDeFraccion: string[];
}

/**
 * Escribe las curvas en `rules.mainStats` y publica `artifactMaxLevel`.
 *
 * Solo toca stats que la plantilla ya declara: una curva para una stat que el
 * motor no conoce no sirve de nada y ensucia el archivo.
 *
 * `artifactMaxLevel` se publica porque `artifactLevelRange` es un rango unico y
 * eso no es cierto en ningun juego: una pieza de 5 estrellas llega a 20 y una de
 * 1 a 4. Se toma el mayor nivel que aparezca en cada lista, no se deriva del
 * numero de puntos.
 */
export function applyMainStatCurves(
  template: ConReglasInventario,
  curvas: CurvasMainStat,
): { template: ConReglasInventario; report: ApplyMainStatReport } {
  const rules = template.extensions?.inventory?.rules;
  if (!rules) throw new Error('La plantilla no declara reglas de inventario: nada que rellenar.');

  rules.mainStats ??= {};

  const porcentuales = new Set(curvas.unit?.percent ?? []);
  const niveles = curvas.levels ?? {};
  const declaradas = new Set(Object.keys(rules.mainStats));

  let escritas = 0;
  const sinStatDeclarada = new Set<string>();
  const conMenosDeTresPuntos = new Set<string>();
  const sospechosas: string[] = [];

  for (const [rareza, porStat] of Object.entries(niveles)) {
    for (const [stat, puntos] of Object.entries(porStat)) {
      if (!declaradas.has(stat)) {
        sinStatDeclarada.add(stat);
        continue;
      }
      if (!Array.isArray(puntos) || puntos.length < 3) {
        conMenosDeTresPuntos.add(`${stat}@${rareza}`);
        continue;
      }

      /**
       * Aviso de fraccion, no correccion: se escribe lo que venga. Silenciarlo
       * daria builds con un 1 % del bono real, y corregirlo aqui ocultaria que
       * la fuente viene en otra unidad que la esperada.
       */
      if (porcentuales.has(stat) && puntos.some(([, v]) => v > 0 && v < 1)) {
        sospechosas.push(`${stat}@${rareza}`);
      }

      rules.mainStats[stat] ??= {};
      rules.mainStats[stat][rareza] = puntos;
      escritas++;
    }
  }

  const maxPorRareza: Record<string, number> = {};
  for (const [rareza, porStat] of Object.entries(niveles)) {
    let max = -1;
    for (const puntos of Object.values(porStat)) {
      for (const [nivel] of puntos) if (nivel > max) max = nivel;
    }
    if (max >= 0) maxPorRareza[rareza] = max;
  }
  if (Object.keys(maxPorRareza).length) rules.artifactMaxLevel = maxPorRareza;

  return {
    template,
    report: {
      escritas,
      rarezas: Object.keys(maxPorRareza),
      maxPorRareza,
      sinStatDeclarada: [...sinStatDeclarada].sort((a, b) => a.localeCompare(b)),
      conMenosDeTresPuntos: [...conMenosDeTresPuntos].sort((a, b) => a.localeCompare(b)),
      sospechosasDeFraccion: sospechosas.sort((a, b) => a.localeCompare(b)),
    },
  };
}
