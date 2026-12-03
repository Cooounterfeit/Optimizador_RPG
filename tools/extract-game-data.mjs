#!/usr/bin/env node
/**
 * Extrae los datos de juego de una fuente y los escribe en el formato del
 * dataset de Zenith.
 *
 * POR QUE EXISTE
 * --------------
 * Un maestro que publica un optimizador necesita datos: stats base, talentos,
 * armas y artefactos. Sin ellos el optimizador calcula stats pero no puede
 * decir cuanto dano hace nada.
 *
 * QUE NO HACE, Y ES LO IMPORTANTE
 * -------------------------------
 * NO nombra ningun juego. Toda la traduccion de la fuente al formato de Zenith
 * entra por un ARCHIVO DE PERFIL. Este script solo sabe recorrer y normalizar.
 * Eso significa que un juego nuevo es un perfil nuevo, no una herramienta nueva.
 *
 * DOS FORMAS DE FUENTE
 * --------------------
 *   lista      la URL devuelve un array con todo
 *   detalle    la URL devuelve `{data:{items:{<id>:{...}}}}` y cada entrada
 *              necesita una peticion a su propio detalle
 *
 * La segunda es la de la fuente actual. Se soportan las dos para que un juego
 * cuya fuente sea una lista no obligue a escribir otro extractor.
 *
 * Uso:
 *   node tools/extract-game-data.mjs <perfil.json> <carpeta-salida>
 *
 * DONDE VIVE EL PERFIL
 * --------------------
 * Junto al dato que describe, NO en este repositorio:
 *   Zenith_Optimizer_Datasets/<juego>/profile.json
 * Asi quien mantiene un juego corrige su extraccion en el mismo PR que el dato.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , perfilPath, salidaDir] = process.argv;
if (!perfilPath || !salidaDir) {
  console.error('Uso: node tools/extract-game-data.mjs <perfil.json> <carpeta-salida>');
  process.exit(1);
}

const perfil = JSON.parse(readFileSync(perfilPath, 'utf8'));
mkdirSync(salidaDir, { recursive: true });

/** `F1P` -> porcentaje; el resto es numero plano. La `P` final es lo que decide. */
const esPorcentaje = (formato) => /P$/.test(formato ?? '');

/**
 * Las etiquetas vienen como `"Charged Attack DMG|{param5:F1P}"`.
 *
 * Se separan en nombre y referencias. El formato importa: `P` es porcentaje y
 * `F1`/`I` no, y confundirlo multiplica o divide por 100 el dano.
 */
const parsearEtiqueta = (etiqueta) => {
  const [texto, plantilla = ''] = String(etiqueta ?? '').split('|');
  const nombre = texto.trim();
  const refs = [...plantilla.matchAll(/\{(param\d+):([A-Za-z0-9]+)\}/g)].map((m) => ({
    param: m[1],
    formato: m[2],
  }));
  return { nombre, refs, plantilla };
};

/**
 * Traduce `description[]` + `params[]` a parametros con nombre.
 *
 * El nivel 1 trae las etiquetas en `description` y los valores de TODOS los
 * parametros en `params`, en orden. El nombre de cada uno sale de la etiqueta:
 * `{param5:F1P}` es el quinto valor del array de `params`.
 */
const parametrosDeNivel = (nivel) => {
  const descripcion = nivel?.description ?? [];
  return descripcion.flatMap((etiqueta) => {
    const { nombre, refs, plantilla } = parsearEtiqueta(etiqueta);
    if (!nombre || refs.length === 0) return [];

    return refs.map((ref, i) => {
      const indice = Number(ref.param.replace(/\D/g, '')) - 1;
      return {
        id: refs.length === 1 ? nombre : `${nombre} (${i + 1}/${refs.length})`,
        param: ref.param,
        unit: esPorcentaje(ref.formato) ? 'percent' : 'flat',
        format: ref.formato,
        template: plantilla,
        index: indice,
      };
    });
  });
};

/** Serie de niveles de un parametro, a partir de los `promote` ordenados. */
const serieDe = (niveles, indice) =>
  niveles.map((n) => {
    const v = n?.params?.[indice];
    return typeof v === 'number' ? v : null;
  });

// ---------------------------------------------------------------- lectura
const pedir = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

/** Devuelve la lista de entradas, con la forma que tenga la fuente. */
async function leerFuente(def) {
  if (Array.isArray(def)) return def;

  if (typeof def === 'string') {
    const j = await pedir(def);
    return Array.isArray(j) ? j : Object.values(j?.data?.items ?? {});
  }

  const j = await pedir(def.list);
  const items = j?.data?.items ?? {};
  const entradas = [];

  /**
   * Los detalles se piden EN SERIE. Son mas de 130 peticiones, y abrirlas todas
   * a la vez es la forma mas rapida de que la fuente devuelva 429 y la
   * extraccion se quede a medias.
   */
  let n = 0;
  for (const [id, resumen] of Object.entries(items)) {
    const d = await pedir(def.detail.replace('{id}', id));
    entradas.push({ id, ...resumen, ...(d?.data ?? {}) });
    n++;
    if (n % 25 === 0) process.stdout.write('.');
  }
  if (n >= 25) process.stdout.write(' ');
  return entradas;
}

// ------------------------------------------------------------- normalizar
function normalizar(carpeta, entradas, mapa) {
  if (!mapa) {
    console.warn(`  AVISO: "${carpeta}" no tiene mapa; se copia la fuente tal cual.`);
    return entradas;
  }

  if (carpeta === 'characters') {
    return entradas.map((c) => {
      const props = c.upgrade?.prop ?? [];
      const buscar = (tipo) => props.find((p) => p.propType === tipo);

      const base = {};
      for (const [destino, tipo] of Object.entries(mapa.base ?? {})) {
        base[destino] = buscar(tipo)?.initValue ?? 0;
      }
      /** Las curvas de crecimiento, con el nombre que da la fuente. */
      base.curve_hp = buscar('FIGHT_PROP_BASE_HP')?.type ?? null;
      base.curve_atk = buscar('FIGHT_PROP_BASE_ATTACK')?.type ?? null;
      base.curve_def = buscar('FIGHT_PROP_BASE_DEFENSE')?.type ?? null;

      const talentos = c.talent ?? {};
      const abilities = {};
      for (const [idInterno, clave] of Object.entries(mapa.talents ?? {})) {
        const t = talentos[clave];
        if (!t) continue;
        const niveles = Object.keys(t.promote ?? {})
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => t.promote[k]);
        if (niveles.length === 0) continue;

        const params = parametrosDeNivel(niveles[0]).map((d) => ({
          ...d,
          values: serieDe(niveles, d.index),
        }));
        abilities[idInterno] = { name: t.name ?? '', params };
      }

      let constellations = null;
      if (mapa.constellations) {
        constellations = {};
        for (const [k, v] of Object.entries(c.constellation ?? {})) {
          constellations[`c${Number(k) + 1}`] = {
            name: v.name ?? '',
            description: v.description ?? '',
          };
        }
      }

      return {
        id: c.id,
        name: c.name,
        element: c.element ?? null,
        weaponType: c.weaponType ?? null,
        rarity: c.rank ?? null,
        base,
        abilities,
        ...(constellations && Object.keys(constellations).length ? { constellations } : {}),
      };
    });
  }

  if (carpeta === 'weapons') {
    return entradas.map((w) => {
      const props = w.upgrade?.prop ?? [];
      const atk = props.find((p) => p.propType === mapa.baseAtk);
      const otro = props.find((p) => p.propType !== mapa.mainStatFrom);

      /**
       * `affix` trae {name, upgrade: {0..4}}. Cada valor es el texto del
       * refinamiento con sus numeros YA dentro, asi que no hay que separarlos.
       */
      const affix = Object.values(w.affix ?? {})[0] ?? {};
      const refinements = {};
      for (const [k, desc] of Object.entries(affix.upgrade ?? {})) {
        refinements[`r${Number(k) + 1}`] = { description: String(desc) };
      }

      return {
        id: w.id,
        name: w.name,
        rarity: w.rank ?? null,
        type: w.type ?? null,
        baseAtk: atk?.initValue ?? null,
        curveAtk: atk?.type ?? null,
        mainStat: {
          type: otro?.propType ?? null,
          value: otro?.initValue ?? null,
          curve: otro?.type ?? null,
        },
        effectName: affix.name ?? '',
        refinements,
      };
    });
  }

  if (carpeta === 'artifacts') {
    return entradas.map((a) => {
      /**
       * `affixList` trae los bonos con clave propia, y el orden es el de las
       * piezas (2 y 4). SIN LORE: solo nombre, efectos y rareza, que es lo
       * unico que el optimizador usa. La historia de cada pieza no aporta.
       */
      const bonos = Object.values(a.affixList ?? {});
      return {
        id: a.id,
        name: a.name,
        rarity: a.levelList ?? [],
        bonuses: { two: bonos[0] ?? '', four: bonos[1] ?? '' },
      };
    });
  }

  return entradas;
}

// ------------------------------------------------------------------ main
const resultados = {};
let fallos = 0;

for (const [carpeta, def] of Object.entries(perfil.fetch ?? {})) {
  process.stdout.write(`  ${carpeta.padEnd(14)} `);
  try {
    const entradas = await leerFuente(def);
    const datos = normalizar(carpeta, entradas, perfil.map?.[carpeta]);
    resultados[carpeta] = datos;
    console.log(`${String(datos.length).padStart(4)} entradas`);
  } catch (cause) {
    console.log(`FALLO (${cause.message})`);
    fallos++;
  }
}

const resumen = {};
const escribir = (nombre, entries) => {
  const cuerpo = {
    source: perfil.source ?? null,
    generatedAt: new Date().toISOString().slice(0, 10),
    count: entries.length,
    entries,
  };
  const texto = `${JSON.stringify(cuerpo, null, 2)}\n`;
  writeFileSync(join(salidaDir, `${nombre}.json`), texto, 'utf8');
  resumen[nombre] = Math.round(Buffer.byteLength(texto) / 1024);
};

for (const [carpeta, datos] of Object.entries(resultados)) {
  /**
   * Los personajes se parten en tres archivos para que la app baje solo lo que
   * abre: abrir el optimizador no necesita las constelaciones de nadie.
   */
  if (carpeta === 'characters') {
    escribir('characters', datos.map(({ abilities, constellations, ...resto }) => resto));

    /**
     * `talents` y `constellations` llevan el `id` ADEMAS del nombre.
     *
     * Por que: hay 14 personajes que se llaman "Traveler" (uno por elemento, y
     * el otro gemelo). Emparejar por nombre los confunde a todos; el id es lo
     * unico que distingue uno de otro. Sin el, la app no puede elegir el talento
     * del Viajero que el jugador tiene delante.
     */
    escribir(
      'talents',
      datos.map((c) => ({ id: c.id, name: c.name, abilities: c.abilities })),
    );
    escribir(
      'constellations',
      datos
        .filter((c) => c.constellations)
        .map((c) => ({ id: c.id, name: c.name, levels: c.constellations })),
    );
    continue;
  }
  escribir(carpeta, datos);
}

console.log('\n=== escrito ===');
for (const [carpeta, kb] of Object.entries(resumen)) console.log(`  ${carpeta.padEnd(16)} ${String(kb).padStart(5)} KB`);

if (fallos > 0) {
  console.error(`\n${fallos} carpeta(s) fallaron. El dataset esta incompleto.`);
  process.exit(1);
}
