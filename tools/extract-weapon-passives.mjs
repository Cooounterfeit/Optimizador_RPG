#!/usr/bin/env node
/**
 * Extrae las pasivas de arma de las formulas de GO.
 *
 * QUE SE COPIA Y QUE NO
 * ---------------------
 * Se leen SOLO los DATOS: el array de valores por refinamiento y a que stat va
 * el bono. Esos numeros son del juego.
 *
 * NO se copia el codigo: sus expresiones `ownBuff.premod...` y su motor Pando
 * no tienen nada que ver con el nuestro. Aqui se traducen a la forma de ZO
 * (`{ statId, values, cond }`), que es nuestra y ya existia.
 *
 * QUE SE TRADUCE Y QUE NO
 * -----------------------
 * Se traduce lo que es "un bono fijo a un stat, opcionalmente condicionado":
 *
 *     ownBuff.premod.dmg_.charged.add(percent(subscript(refinement, arr)))
 *       -> { statId: 'dmg_charged_', values: arr }
 *
 * NO se traduce (se marca `notModeled`):
 *   - bonos que dependen de un stat del personaje (Homa: ATK por HP)
 *   - bonos que dependen del elemento del personaje (Mistsplitter)
 *   - listas de estados con mas de dos opciones (Mistsplitter: 3 emblemas)
 *   - lo que toca stats que la plantilla no declara
 *
 * Uso:
 *   node tools/extract-weapon-passives.mjs <ruta-a-formulas> <armas.json> <salida.json>
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , formulaDir, armasPath, outPath] = process.argv;
if (!formulaDir || !armasPath || !outPath) {
  console.error('Uso: node tools/extract-weapon-passives.mjs <formulas> <armas.json> <salida.json>');
  process.exit(1);
}

const armas = JSON.parse(readFileSync(armasPath, 'utf8'));

/**
 * Destino -> stat de nuestra plantilla.
 *
 * La clave es la RUTA COMPLETA hasta el metodo `.add`, tal como aparece en su
 * codigo: `premod.dmg_.charged.add`, `premod.atk_.add`...
 *
 * Se usa la ruta completa y no el sufijo porque asi el patron es literal y no
 * hay que adivinar donde acaba la capa (`premod`, `final`) y empieza el stat.
 */
const STAT = {
  'premod.dmg_.normal.add': 'dmg_normal_',
  'premod.dmg_.charged.add': 'dmg_charged_',
  'premod.dmg_.plunging.add': 'dmg_plunge_',
  'premod.dmg_.skill.add': 'dmg_skill_',
  'premod.dmg_.burst.add': 'dmg_burst_',
  'premod.dmg_.physical.add': 'physical_dmg_',
  'premod.dmg_.add': 'allDmg_',
  'premod.atk_.add': 'atk_',
  'premod.hp_.add': 'hp_',
  'premod.def_.add': 'def_',
  'premod.critRate_.add': 'critRate_',
  'premod.critDMG_.add': 'critDMG_',
  'premod.enerRech_.add': 'enerRech_',
  'premod.eleMas.add': 'eleMas',
  'premod.heal_.add': 'heal_',
};

/**
 * Identificadores que no son constantes del arma: funciones del motor,
 * propiedades de `own` y literales. Se excluyen al seguir la cadena de nombres,
 * porque buscarlos como `const` no tiene sentido y solo cuesta tiempo.
 */
const RESERVADAS = new Set([
  'refinement', 'percent', 'subscript', 'prod', 'add', 'ifOn', 'final', 'premod',
  'ownBuff', 'own', 'weapon', 'const', 'true', 'false', 'cmpEq', 'cmpGE', 'cmpNE',
  'cmpLT', 'cmpGT', 'lookup', 'sum', 'min', 'max', 'allNumConditionals',
]);

/**
 * Devuelve el texto de las declaraciones de todos los const que el cuerpo
 * nombra, siguiendo la cadena. Sirve para buscar el condicional y la forma
 * `prod(...)` cuando no estan en el cuerpo inmediato.
 *
 * No le importa si la declaracion resuelve a un array de cinco: aqui se busca
 * TEXTO, no numeros, asi que se devuelve todo lo que se encuentre.
 */
const cadenaDeDeclaraciones = (cuerpo, src, profundidad = 0, visto = new Set()) => {
  if (profundidad > 3) return [];
  const textos = [];
  for (const m of cuerpo.matchAll(/\b([a-zA-Z_$][\w$]*)\b/g)) {
    const nombre = m[1];
    if (RESERVADAS.has(nombre) || visto.has(nombre)) continue;
    visto.add(nombre);
    const decl = new RegExp(
      `const\\s+${nombre}\\s*(?::\\s*[\\w\\[\\]<>|\\s]+)?\\s*=\\s*([^\\n]{0,300})`,
    ).exec(src);
    if (!decl) continue;
    textos.push(decl[1]);
    textos.push(...cadenaDeDeclaraciones(decl[1], src, profundidad + 1, visto));
  }
  return textos;
};

/**
 * Busca el array de cinco valores que declare `nombre` en este archivo.
 *
 * Acepta dos formas:
 *   const arr = [-1, 0.2, ...]                  (array literal)
 *   const x  = percent(subscript(ref, arr))     (indireccion: se sigue)
 *
 * La segunda aparece en Amos: el bono se llama `auto_dmg_` y el array esta
 * dentro de su declaracion. Sin seguir ese nivel, Amos queda sin traducir.
 */
const arrayDe = (nombre, src, profundidad = 0) => {
  if (profundidad > 3) return [];
  const decl = new RegExp(
    `const\\s+${nombre}\\s*(?::\\s*[\\w\\[\\]<>|\\s]+)?\\s*=\\s*([^\\n]{0,300})`,
  ).exec(src);
  if (!decl) return [];

  const cuerpo = decl[1];
  // Si la declaracion empieza por un corchete, los numeros estan ahi.
  if (cuerpo.trim().startsWith('[')) {
    /**
     * Decimales primero y enteros despues, pero sin `\d*` delante del punto:
     * `\d*\.\d+` puede intentar el punto en cada posicion y Sonar lo marca
     * como superlineal. `(?:\d+\.\d+|\.\d+)` cubre "1.5" y ".5" sin ambiguedad.
     */
    const nums = [...cuerpo.matchAll(/-?(?:\d+\.\d+|\.\d+|\d+)/g)].map((m) => Number(m[0]));
    if (nums.length >= 5) return nums.slice(-5);
  }

  /**
   * Si el cuerpo trae los numeros escritos, se usan directamente.
   *
   * Decimales primero y enteros despues, pero sin `\d*` delante del punto:
   * `\d*\.\d+` puede intentar el punto en cada posicion y Sonar lo marca como
   * superlineal. `(?:\d+\.\d+|\.\d+)` cubre "1.5" y ".5" sin retroceso ambiguo.
   */
  const nums = [...cuerpo.matchAll(/-?(?:\d+\.\d+|\.\d+|\d+)/g)].map((m) => Number(m[0]));
  if (nums.length >= 5) return nums.slice(-5);

  /**
   * Si no, puede nombrar OTRO const, que a su vez nombra otro. GO encadena
   * hasta tres niveles:
   *
   *   const dmg_      = [-1, 0.12, ...]                  <- los numeros
   *   const dmgInc    = percent(subscript(ref, dmg_))    <- los envuelve
   *   const stacked_  = prod(KaguraDance, dmgInc)        <- lo multiplica
   *   ownBuff.premod.dmg_.skill.add(stacked_)            <- lo instala
   *
   * El cuerpo que llega aqui es `stacked_`, asi que hay que seguir la cadena
   * hacia abajo. Antes solo se seguia el caso `subscript(ref, nombre)` escrito
   * en el propio cuerpo, y cuando el cuerpo era un nombre suelto se abandonaba:
   * asi se perdian las armas que declaran intermedias (Kagura's Verity entre
   * ellas, 13 que daban "no se pudo leer un array de 5 valores").
   *
   * `profundidad` acota la recursion: las formulas no tienen ciclos, pero un
   * limite evita un bucle infinito si alguna los tuviera.
   */
  for (const m of cuerpo.matchAll(/\b([a-zA-Z_$][\w$]*)\b/g)) {
    const nombre = m[1];
    if (RESERVADAS.has(nombre)) continue;
    const siguiente = arrayDe(nombre, src, profundidad + 1);
    if (siguiente.length === 5) return siguiente;
  }

  return [];
};
/**
 * Un bono es TRADUCIBLE si su valor depende del refinamiento y, como mucho, de
 * UN condicional de cargas del propio arma.
 *
 * Se aceptan tres formas:
 *
 *   subscript(refinement, arr)                  -> bono fijo
 *   cond.ifOn(percent(subscript(ref, arr)))     -> bono de interruptor
 *   prod(cond, percent(subscript(ref, arr)))    -> bono POR CARGA (Kagura)
 *
 * NO se acepta nada que mezcle equipo, elemento, dos condiciones o stats del
 * personaje: ahi el "bono" no es un numero y tomarlo como tal hace que el
 * optimizador elija un arma por algo que no tiene.
 */
const DEPENDE_DE_LA_SITUACION = [
  /\bteam\s*\./,
  /\bown\s*\.\s*char\s*\./,
  /\bcmpEq\s*\(/,
  /\bcmpGE\s*\(/,
  /\bcmpNE\s*\(/,
  /\bcmpLT\s*\(/,
  /\bcmpGT\s*\(/,
  /\blookup\s*\(/,
  /\bsum\s*\(/,
  /\bown\s*\.\s*premod/,
  /\bown\s*\.\s*weapon/,
];

const esBonoFijo = (cuerpo) =>
  !DEPENDE_DE_LA_SITUACION.some((patron) => patron.test(cuerpo));

/**
 * ¿El bono escala con un NUMERO de cargas?
 *
 * `prod(KaguraDance, dmgInc)` significa "+12 % por cada carga". Se detecta por
 * la forma: una multiplicacion cuyo primer factor es el condicional y el
 * segundo el valor. Dos `ifOn` o un `ifElse` son interruptores, no cargas.
 *
 * El ancla al principio (`^`) que habia antes solo funcionaba cuando `prod` era
 * el cuerpo entero. Ahora el texto llega concatenado con las declaraciones, asi
 * que la multiplicacion puede estar en cualquier posicion. Dos `prod` distintos
 * no pueden ser el mismo bono, asi que basta con encontrar uno.
 */
const esPorCarga = (texto) => /\bprod\s*\(/.test(texto);

/**
 * Extrae el cuerpo de la llamada que empieza en `desde`.
 *
 * Las expresiones anidadas (`percent(subscript(refinement, arr))`) no las
 * resuelve una regex: hace falta contar parentesis de verdad. Se devuelve el
 * texto entre el primer `(` y su cierre correspondiente.
 */
const cuerpoDe = (src, desde) => {
  const abre = src.indexOf('(', desde);
  if (abre < 0) return null;
  let nivel = 0;
  for (let i = abre; i < src.length; i++) {
    if (src[i] === '(') nivel++;
    else if (src[i] === ')') {
      nivel--;
      if (nivel === 0) return src.slice(abre + 1, i);
    }
  }
  return null;
};
/**
 * Saca los cinco valores de refinamiento del cuerpo de un bono.
 *
 * `arrayDe` ya resuelve las cuatro formas que aparecen en las formulas —numeros
 * inline, array literal declarado, cadena de `const` intermedias y el envoltorio
 * `subscript(ref, nombre)`— asi que aqui solo hay que probar cada identificador
 * del cuerpo hasta que uno resuelva.
 */
const valores = (cuerpo, src) => {
  for (const m of cuerpo.matchAll(/\b([a-zA-Z_$][\w$]*)\b/g)) {
    if (RESERVADAS.has(m[1])) continue;
    const v = arrayDe(m[1], src);
    if (v.length === 5) return v;
  }
  return [];
};

/**
 * GO guarda los porcentajes como FRACCION (0.2 = 20 %). La plantilla los usa
 * como porcentaje, asi que se multiplican por 100.
 *
 * Solo para statIds porcentuales: un bono de maestria elementa es plano y no se
 * toca. Se decide por el nombre del stat, que es la misma convencion que usa la
 * plantilla (guion bajo final = porcentual).
 */
const esPorcentual = (statId) => statId.endsWith('_');

const archivos = readdirSync(formulaDir).filter((f) => f.endsWith('.ts'));
const salida = {};
/** Condicionales que hay que declarar en el contexto de la plantilla. */
const conds = new Set();
/**
 * De esos, los que son un NUMERO de cargas y no un interruptor.
 *
 * Es un mapa y no un conjunto porque cada arma tiene su TOPE: Whiteblind 4,
 * Kagura 3, Akuoumaru 360. El aplicador lo necesita para declarar el rango del
 * contador; con un 10 fijo, Akuoumaru se queda muy corto y Whiteblind permite
 * stacks que el juego no da.
 */
const cargas = new Map();
const resumen = { traducidas: 0, conCondicion: 0, omitidas: 0 };

for (const archivo of archivos) {
  const key = archivo.replace(/\.ts$/, '');
  // Solo armas que existan en nuestro inventario: el resto no aporta nada.
  if (!(key in armas)) continue;

  const src = readFileSync(join(formulaDir, archivo), 'utf8');

  /**
   * Se parte por cada `ownBuff.<algo>` para analizar las lineas una a una: una
   * misma arma puede tener varios bonos (Rust: normal y cargado).
   */
  const bonos = [];
  const motivos = [];

  // Nombre del condicional que la formula declara, si hay uno.
  const condMatch = src.match(/const\s*\{\s*(\w+)\s*\}\s*=\s*all(Bool|Num|List)Conditionals/);
  const condNombre = condMatch?.[1];

  /**
   * Tope de cargas que el PROPIO arma declara: `allNumConditionals(key, true, 0, N)`.
   *
   * Varía por arma y no es un detalle: Whiteblind acumula hasta 4, Kagura 3,
   * Akuoumaru usa 360 (lee el ATK del equipo, no cargas). Aplicar un 10 fijo a
   * todas —que es lo que hacia el aplicador— deja a Akuoumaru en "+10 %" cuando
   * su bono depende de un numero mucho mayor, y a Whiteblind con seis stacks
   * que el juego no permite.
   */
  const topeMatch = src.match(/allNumConditionals\s*\([^,]+,\s*\w+\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/);
  const tope = topeMatch ? { min: Number(topeMatch[1]), max: Number(topeMatch[2]) } : undefined;

  for (const [patron, statId] of Object.entries(STAT)) {
    /**
     * Se localiza `ownBuff.<patron>` y se extrae el cuerpo contando parentesis.
     *
     * Se hace asi y no con una regex porque las expresiones anidan dos o tres
     * niveles: `passive.ifOn(percent(subscript(refinement, dmg_arr)))`. Una
     * regex perezosa se queda en el primer cierre y pierde el array.
     */
    const marcador = `ownBuff.${patron}`;
    let desde = 0;
    for (;;) {
      const i = src.indexOf(marcador, desde);
      if (i < 0) break;
      desde = i + marcador.length;

      const cuerpo = cuerpoDe(src, desde);
      if (cuerpo === null) continue;

      /**
       * Un bono que depende del equipo, del elemento o de un estado multiple no
       * es un numero fijo. Se descarta: inventarlo hace que el optimizador
       * elija un arma por un bono que no tiene.
       */
      if (!esBonoFijo(cuerpo)) {
        motivos.push(`${statId}: el bono depende del equipo o del estado`);
        continue;
      }

      const v = valores(cuerpo, src);
      if (v.length !== 5) {
        motivos.push(`${statId}: no se pudo leer un array de 5 valores`);
        continue;
      }

      /**
       * Fraccion -> porcentaje. El motor y la plantilla trabajan en porcentaje:
       * `atk_ = 18` significa +18 %, no +18 veces.
       */
      const enPorcentaje = esPorcentual(statId) ? v.map((x) => Math.round(x * 1000) / 10) : v;

      /**
       * Una pasiva es condicionada si el cuerpo menciona el condicional que el
       * archivo declaro (`passive`, `RecklessCinnabar`...). Si no, siempre esta
       * activa y se guarda sin `cond`.
       *
       * Excepcion: `passive` a secas es el nombre generico que GO usa cuando la
       * condicion es "el enemigo es del tipo X". No se puede modelar con un
       * interruptor limpio, asi que se deja SIN condicion y se avisa: sumar de
       * mas es visible; silenciarla esconde un bono que el jugador espera.
       */
      /**
       * El condicional puede no estar escrito en el cuerpo inmediato: Kagura
       * instala `stacked_dmg_`, y el `prod(KaguraDance, dmgInc)` esta en su
       * declaracion, dos niveles mas abajo. Por eso se mira el cuerpo Y todas
       * las declaraciones de los const que nombra.
       *
       * Sin esto, Kagura salia con un bono plano de +12 % en vez de +12 % POR
       * carga: un numero inventado que el motor aplicaria siempre.
       */
      const textoDelBono = [cuerpo, ...cadenaDeDeclaraciones(cuerpo, src)].join(' ');
      const condicionada = Boolean(condNombre) && textoDelBono.includes(condNombre);
      const porCarga = condicionada && esPorCarga(textoDelBono);

      if (condicionada && condNombre !== 'passive') {
        bonos.push({
          cond: `w_${key}`,
          ...(porCarga ? { porCarga: true } : {}),
          statId,
          values: enPorcentaje,
        });
        conds.add(`w_${key}`);
        if (porCarga) {
          cargas.set(`w_${key}`, tope);
        }
      } else {
        bonos.push({ statId, values: enPorcentaje });
        if (condicionada) motivos.push(`${statId}: condicion generica no modelada`);
      }
    }
  }

  if (bonos.length === 0) {
    resumen.omitidas++;
    salida[key] = { notModeled: motivos[0] ?? 'no se encontro un bono fijo a un stat de la plantilla' };
    continue;
  }

  /**
   * Se quitan duplicados por (cond, statId, valores).
   *
   * Un arma puede declarar el MISMO bono en dos lineas (Hamayumi: una para el
   * ataque normal base y otra condicionada), y al leer ambas sale repetido.
   * Sumarlo dos veces duplicaria el bono, que es peor que perderlo.
   */
  const vistos = new Set();
  const unicos = bonos.filter((b) => {
    const k = `${b.cond ?? ''}|${b.statId}|${b.values.join(',')}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });

  resumen.traducidas++;
  if (unicos.some((b) => b.cond)) resumen.conCondicion++;
  salida[key] = { bonuses: unicos };
  if (motivos.length) salida[key].notModeled = [...new Set(motivos)].slice(0, 2).join('; ');
}

writeFileSync(
  outPath,
  `${JSON.stringify(
    {
      armas: salida,
      condicionales: [...conds],
      porCarga: [...cargas.keys()],
      topes: Object.fromEntries([...cargas].filter(([, t]) => t)),
    },
    null,
    2,
  )}\n`,
  'utf8',
);
console.log(`armas en el inventario: ${Object.keys(armas).length}`);
console.log(`traducidas: ${resumen.traducidas}  (con condicion: ${resumen.conCondicion})`);
console.log(`sin traducir: ${resumen.omitidas}`);
console.log(`condicionales que hay que declarar: ${[...conds].length}`);
console.log(`salida: ${outPath}`);
