#!/usr/bin/env node
/**
 * Mete en el catalogo los stats REALES de cada arma: ascension y nivel 90.
 *
 * QUE ESTABA MAL
 * --------------
 * El catalogo guardaba un unico valor fijo a nivel 90 para las 122 armas y una
 * sola curva aproximada (`weaponAtk`, igual para todas). Consecuencia: el motor
 * ignoraba el nivel de la pieza, y una Amos a nivel 40 daba el mismo ataque que
 * a 90.
 *
 * QUE PUEDE HACERSE CON LOS DATOS QUE HAY
 * ---------------------------------------
 * `stats/Data/Weapons/<Tipo>/<Clave>/data.json` trae, por arma:
 *
 *   lvlCurves:     base de cada stat y el NOMBRE de su curva de crecimiento
 *   ascensionBonus: el bono de ascension por escalon (real, del juego)
 *
 * Lo que NO trae es el multiplicador por nivel de cada curva: la tabla
 * `WeaponCurveExcelConfigData` solo existe en los JSON de la DM, que no estan
 * versionados. Sin ella no se puede reconstruir el valor exacto nivel a nivel
 * y fingirlo seria peor que no tenerlo.
 *
 * Asi que se escribe lo que si es exacto —base, ascension y valor a nivel
 * maximo— y la variacion entre nivel 1 y 90 queda como interpolacion lineal de
 * dos puntos REALES. Es el mismo criterio que ya usa el stat principal de los
 * artefactos en este proyecto: entre dos puntos medidos, linea recta.
 *
 * Cuando las curvas esten disponibles, este script pasa a escribirlas en
 * `stats[<stat>].curve` y el motor deja de interpolar. El hueco queda anotado
 * en el resumen, no escondido.
 *
 * Uso:
 *   node tools/apply-weapon-curves.mjs <zenith.json> <stats/Data/Weapons>
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , zenithPath, dataDir] = process.argv;
if (!zenithPath || !dataDir) {
  console.error('Uso: node tools/apply-weapon-curves.mjs <zenith.json> <stats/Data/Weapons>');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(zenithPath, 'utf8'));
const template = pkg.template;
const catalogo = template.extensions.inventory.catalog;

/**
 * Sin las curvas por nivel NO se puede escribir el catalogo.
 *
 * Comprobado con Amos: sin curva, `base * 3 + ascension` da 324.5 cuando el
 * valor real a nivel 90 es 608.1. El multiplicador a nivel maximo de su curva
 * no es 3, y adivinarlo desplazaria TODOS los scores. Escribir un numero peor
 * que el que ya hay es peor que no escribir nada.
 *
 * La tabla `WeaponCurveExcelConfigData` vive en los JSON de la DM, que no estan
 * versionados (pesan ~1.7 MB y se descargan a mano). Este script esta escrito
 * para cuando esten: se le pasa la carpeta `_dm` y escribe `curve` por nivel,
 * con lo que el motor deja de interpolar.
 */
const curvaPath = process.argv[4];
if (!curvaPath || !existsSync(curvaPath)) {
  console.error('Falta la tabla de curvas por nivel. Uso:');
  console.error('  node tools/apply-weapon-curves.mjs <zenith.json> <stats/Data/Weapons> <_dm>');
  console.error('');
  console.error('La carpeta `_dm` son los JSON de ExcelBinOutput (WeaponCurveExcelConfigData).');
  console.error('No se versionan en el repo: se descargan a mano.');
  console.error('');
  console.error('Sin ella NO se toca el catalogo, a proposito:');
  console.error('sin el multiplicador real por nivel, escribir "base * 3" da 324.5');
  console.error('donde el juego da 608.1, y un catalogo peor que el actual es un retroceso.');
  process.exit(2);
}

/** Curva real por nivel: `{ [nombreCurva]: { [nivel]: multiplicador } }`. */
const curvasExcel = JSON.parse(
  readFileSync(join(curvaPath, 'WeaponCurveExcelConfigData.json'), 'utf8'),
);
const multiplicadores = {};
for (const fila of curvasExcel) {
  for (const info of fila.curveInfos ?? []) {
    multiplicadores[info.type] ??= {};
    multiplicadores[info.type][fila.level] = info.value;
  }
}

/** Todas las armas del arbol de datos, por clave, sin importar el tipo. */
const arbol = new Map();
for (const tipo of readdirSync(dataDir)) {
  const dir = join(dataDir, tipo);
  if (!statSync(dir).isDirectory()) continue;
  for (const clave of readdirSync(dir)) {
    const file = join(dir, clave, 'data.json');
    if (!existsSync(file)) continue;
    arbol.set(clave, JSON.parse(readFileSync(file, 'utf8')));
  }
}

/**
 * Stats del juego que se escriben como porcentaje.
 *
 * En los datos, `atk_` vale 0.108; en la plantilla, 10.8. Si no se convierte,
 * el motor suma un 0.108 % en vez de un 10.8 %.
 */
const ES_PORCENTAJE = new Set([
  'atk_', 'hp_', 'def_', 'critRate_', 'critDMG_', 'enerRech_',
  'heal_', 'physical_dmg_', 'pyro_dmg_', 'hydro_dmg_', 'electro_dmg_',
  'cryo_dmg_', 'anemo_dmg_', 'geo_dmg_', 'dendro_dmg_',
]);

const redondear = (valor) => Math.round(valor * 10) / 10;

/** Curvas que hay que publicar en el catalogo: solo las que usan las armas. */
const usadas = new Set();

let aplicadas = 0;
const faltan = [];
const discrepancias = [];

for (const entrada of catalogo.entries) {
  if (entrada.type !== 'weapon') continue;

  const arma = arbol.get(entrada.key);
  if (!arma) {
    faltan.push(entrada.key);
    continue;
  }

  const ascension = arma.ascensionBonus ?? {};
  const maxLevel = entrada.maxLevel ?? 90;
  const stats = {};

  for (const lvlCurve of arma.lvlCurves ?? []) {
    const statId = lvlCurve.key;
    const base = lvlCurve.base;
    if (typeof base !== 'number') continue;

    const percent = ES_PORCENTAJE.has(statId);
    const serie = Array.isArray(ascension[statId]) ? ascension[statId] : [];
    const factor = percent ? 100 : 1;
    const curva = lvlCurve.curve;

    /**
     * El multiplicador a nivel maximo sale de la tabla REAL, no de un "3".
     *
     * Es lo que hacia invalido el calculo anterior: con la curva de Amos, el
     * multiplicador a 90 no es 3, y suponerlo daba 324.5 donde el juego da
     * 608.1.
     */
    const multiplicadorMax = curva ? multiplicadores[curva]?.[maxLevel] : undefined;
    if (curva) usadas.add(curva);

    const maxAscension = serie.length > 0 ? (serie[serie.length - 1] ?? 0) : 0;
    const valorMaximo =
      multiplicadorMax === undefined
        ? undefined
        : base * factor * multiplicadorMax + maxAscension;

    stats[statId] = {
      /**
       * `base` se guarda CRUDO (0.108), no escalado.
       *
       * `entryStats` ya multiplica por 100 cuando `percent` esta puesto
       * (`entries.ts:106`). Escalarlo aqui lo aplicaria dos veces y un 10.8 %
       * se convertiria en 1080 %.
       */
      base,
      ...(valorMaximo === undefined ? {} : { value: redondear(valorMaximo) }),
      ...(percent ? { percent: true } : {}),
      ...(serie.length > 0 ? { ascension: serie } : {}),
      ...(curva ? { curve: curva } : {}),
    };

    /**
     * Control de cordura: si el valor calculado se aleja mucho del que ya habia,
     * se avisa en vez de escribirlo en silencio. Un catalogo que empeora los
     * numeros no se nota hasta que las builds salen mal.
     */
    const previo = entrada.stats?.[statId]?.value;
    if (valorMaximo !== undefined && typeof previo === 'number') {
      const desvio = Math.abs(valorMaximo - previo) / Math.max(1, Math.abs(previo));
      if (desvio > 0.02) discrepancias.push(`${entrada.key}.${statId}: ${previo} -> ${redondear(valorMaximo)}`);
    }
  }

  entrada.stats = stats;
  aplicadas++;
}

/**
 * Curvas en el catalogo, con el mismo formato que ya usa el motor:
 * `curves[nivel][nombreCurva] = multiplicador`.
 *
 * Se publican una sola vez y las comparten todas las armas de esa curva; el
 * catalogo ya tenia esta estructura con una unica curva aproximada.
 */
catalogo.curves = {};
for (const curva of usadas) {
  const tabla = multiplicadores[curva];
  if (!tabla) continue;
  for (const [nivel, valor] of Object.entries(tabla)) {
    catalogo.curves[nivel] ??= {};
    catalogo.curves[nivel][curva] = valor;
  }
}

writeFileSync(zenithPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const armas = catalogo.entries.filter((e) => e.type === 'weapon').length;
console.log(`armas actualizadas: ${aplicadas}/${armas}`);
console.log(`curvas publicadas: ${usadas.size} (${Object.keys(catalogo.curves).length} niveles)`);
console.log(`sin datos: ${faltan.length}`);
if (faltan.length) console.log(`  ${faltan.slice(0, 8).join(', ')}`);
console.log(`desvios > 2 % frente al valor anterior: ${discrepancias.length}`);
for (const d of discrepancias.slice(0, 12)) console.log(`  ${d}`);
