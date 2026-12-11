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
import { createHash } from 'node:crypto';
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

      /** 1. Los stats del nivel 1 y sus curvas de crecimiento. */
      for (const [destino, tipo] of Object.entries(mapa.base ?? {})) {
        base[destino] = buscar(tipo)?.initValue ?? 0;
      }
      /**
       * La curva como NUMERO, no como nombre.
       *
       * El motor calcula `base_hp * base_curve_hp / 89`, asi que `curve_hp` tiene
       * que ser un numero. ambr da el nombre del tipo (`GROW_CURVE_HP_S5`), que no
       * basta: 44 valores distintos de curva caen dentro de ese mismo nombre.
       *
       * El valor sale de `growthRatio`, medido contra los 123 perfiles: stat90 es
       * `round(stat1 * ratio)`, y la curva que pide el motor es `ratio - 1`. Los
       * tres que no dan el entero exacto se desvian 1 unidad, que es redondeo.
       */
      const ratio = mapa.growthRatio ?? {};
      for (const stat of Object.keys(mapa.base ?? {})) {
        const fuente = mapa.curveOf?.[stat] ?? stat;
        const tipoCurva = buscar((mapa.base ?? {})[fuente])?.type;
        const r = tipoCurva ? ratio[tipoCurva] : undefined;
        /**
         * El numero viejo (`ratio - 1`) queda como respaldo: una plantilla sin
         * tablas sigue funcionando con el. El nombre del tipo de curva se guarda
         * aparte para que el motor pueda elegir la TABLA correcta cuando exista.
         */
        base[`curve_${stat}`] = typeof r === 'number' ? r - 1 : null;
        if (tipoCurva) base[`curveType_${stat}`] = tipoCurva;
      }

      /** 2. El elemento, como bandera. `sel_<elemento>`. */
      const banderas = {};
      for (const flag of Object.values(mapa.element ?? {})) banderas[flag] = 0;
      for (const flag of Object.values(mapa.weaponType ?? {})) banderas[flag] = 0;

      const selElemento = mapa.element?.[c.element];
      if (selElemento) banderas[selElemento] = 1;
      const selArma = mapa.weaponType?.[c.weaponType];
      if (selArma) banderas[selArma] = 1;

      /**
       * El dano fisico no se deduce del elemento: Eula es Cryo y pega fisico.
       * Se declara personaje a personaje en `map.characters.physical` del perfil,
       * que es la lista que el autor del dataset mantiene a mano.
       */
      const flagFisico = mapa.noElement;
      if (flagFisico) {
        banderas[flagFisico] = (mapa.physical ?? []).includes(c.name) ? 1 : 0;
      }

      /**
       * 3. Los valores que la plantilla trae aunque no vengan de la fuente:
       *    el base del juego (critico 5%, dano critico 50%...) y las constantes
       *    de nivel, constelacion y talentos.
       */
      Object.assign(base, mapa.baseStats ?? {}, mapa.constants ?? {});

      /**
       * 4. La estadistica de ascension.
       *
       * El valor final es el ACUMULADO de `promote[ultima].addProps`, no la suma
       * de las fases: cada fase ya trae el total hasta ella. Se comprobo con
       * Furina: fase 6 = 0.192, y la plantilla tiene 24.2 = 5 + 19.2.
       *
       * Unos props vienen en tanto por uno (0.192) y otros en plano (96 de
       * maestria). `percentProps` dice cuales hay que multiplicar por 100; sin
       * eso el critico saldria 0.192 en vez de 19.2.
       */
      const propAsc = c.specialProp;
      const destino = mapa.ascension?.[propAsc];
      if (destino) {
        const promote = c.upgrade?.promote ?? [];
        const ultima = [...promote].sort((a, b) => (b.promoteLevel ?? 0) - (a.promoteLevel ?? 0))[0];
        const bruto = ultima?.addProps?.[propAsc];
        if (typeof bruto === 'number' && bruto !== 0) {
          const esPorcentajeProp = (mapa.percentProps ?? []).includes(propAsc);
          const valor = esPorcentajeProp ? bruto * 100 : bruto;
          base[destino] = (base[destino] ?? 0) + valor;
        }
      }

      Object.assign(base, banderas);

      const talentos = c.talent ?? {};

      /**
       * Que entrada del talento es cual.
       *
       * `mapa.talents` da el indice esperado (`normal: 0`, `skill: 1`, `burst: 3`),
       * pero ese indice NO es universal: la fuente solo asigna un numero a las
       * entradas que cuentan para el nivel de talento, y hay personajes con una
       * entrada extra antes del burst (Mona lo tiene en el 4, Vesna en el 5,
       * Ayaka/Ororon/Citlali tambien desplazados).
       *
       * Por eso, cuando el indice no trae la habilidad esperada, se busca por
       * `type`, que es lo que la fuente SI usa para clasificar: 0 = normal o
       * skill, 1 = burst, 2 = pasiva. Asi los cinco personajes que se quedaban
       * sin burst lo recuperan sin tocar el resto.
       */
      const tipoDe = { normal: '0', skill: '0', burst: '1' };
      const entradaDe = (clave, indice) => {
        const directa = talentos[indice];
        const tipoEsperado = tipoDe[clave];
        if (!tipoEsperado) return directa;
        if (directa?.type !== undefined && String(directa.type) === tipoEsperado) return directa;
        /** Se queda con la primera del tipo que no este ya reclamada por `normal`. */
        const usadas = new Set(
          Object.entries(mapa.talents ?? {})
            .filter(([k]) => k !== clave)
            .map(([, i]) => talentos[i])
            .filter(Boolean),
        );
        return Object.values(talentos).find(
          (t) => String(t.type) === tipoEsperado && !usadas.has(t),
        ) ?? directa;
      };

      const abilities = {};
      for (const [idInterno, indice] of Object.entries(mapa.talents ?? {})) {
        const t = entradaDe(idInterno, indice);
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
    const armas = entradas.map((w) => {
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

      /**
       * La ascension del arma: cuanto sube el ATK base en cada fase.
       *
       * El catalogo la necesita para calcular el arma a nivel 90 y no solo a
       * nivel 1. La fuente la trae en `promote[].addProps`, igual que en los
       * personajes: el valor de cada fase ya es el ACUMULADO.
       */
      const ascension = (w.upgrade?.promote ?? [])
        .sort((a, b) => (a.promoteLevel ?? 0) - (b.promoteLevel ?? 0))
        .map((p) => p.addProps?.[mapa.baseAtk] ?? 0);

      return {
        id: w.id,
        name: w.name,
        rarity: w.rank ?? null,
        type: w.type ?? null,
        baseAtk: atk?.initValue ?? null,
        curveAtk: atk?.type ?? null,
        baseAtkAscension: ascension,
        mainStat: {
          type: otro?.propType ?? null,
          value: otro?.initValue ?? null,
          curve: otro?.type ?? null,
        },
        effectName: affix.name ?? '',
        refinements,
      };
    });

    /**
     * Fuera las armas sin NINGUN dato de combate.
     *
     * Son 26 objetos de evento y prototipos (`Serpent Devourer - Sublimation`,
     * `Exaiphanes Blade` x2...) que la fuente lista pero no trae ni ATK base ni
     * stat principal. Dejarlas hace tres cosas malas: no se pueden calcular, el
     * jugador puede elegir una que suma 0, y rompen el emparejamiento con
     * `weapon-passives.json` (147 entradas frente a 145 pasivas reales).
     *
     * El criterio es el dato, no el nombre: si algun dia la fuente las completa,
     * vuelven solas.
     */
    const utiles = armas.filter((a) => typeof a.baseAtk === 'number' && a.baseAtk > 0);
    const fuera = armas.length - utiles.length;
    if (fuera > 0) console.log(`  (${fuera} armas sin stats, excluidas)`);
    return utiles;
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

// ---------------------------------------------------------------- codex
/**
 * Compone el `codex` (el texto largo) desde las MISMAS entradas de los otros
 * datasets. No es una septima peticion: es una vista de lo que ya se descargo.
 *
 * POR QUE ESTA AQUI Y NO EN SU PROPIO SCRIPT
 * ------------------------------------------
 * Porque antes lo generaba `gen-codex.mjs` leyendo 122 archivos locales del
 * optimizador ajeno (GO), que era la unica dependencia de otra fuente de datos
 * que quedaba. Ambr trae los mismos textos, asi que sale de la misma extraccion.
 */
function componerCodex(crudos, mapa) {
  const codex = { version: '', profiles: {}, items: {}, sets: {} };

  const limpiar = (v) => {
    if (v === undefined || v === null) return undefined;
    const t = String(v)
      .replace(/\\n/g, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return t.length > 0 ? t : undefined;
  };

  const campo = (obj, ruta) => ruta.split('.').reduce((o, k) => o?.[k], obj);

  // ---------- personajes: constelaciones y pasivas ----------
  for (const c of crudos.characters ?? []) {
    const clave = c.name;
    if (!clave) continue;

    const entries = [];

    const cfgC = mapa.constellations;
    if (cfgC) {
      const fuente = c[cfgC.source] ?? {};
      const claves = Object.keys(fuente).sort((a, b) => Number(a) - Number(b));
      for (const k of claves) {
        const e = fuente[k];
        const name = limpiar(e?.name);
        if (!name) continue;
        const description = limpiar(e?.description);
        entries.push({
          id: `${cfgC.idPrefix}${Number(k) + 1}`,
          name,
          ...(description ? { description } : {}),
          ...(cfgC.rankFromKey ? { rank: Number(k) + 1 } : {}),
          kind: cfgC.kind,
        });
      }
    }

    const cfgP = mapa.passives;
    if (cfgP) {
      const fuente = c[cfgP.source] ?? {};
      const claves = cfgP.keys ?? Object.keys(fuente);
      let n = 0;
      for (const k of claves) {
        const e = fuente[k];
        const name = limpiar(e?.name);
        if (!name) continue;
        n++;
        const description = limpiar(e?.description);
        entries.push({
          id: `${cfgP.idPrefix}${n}`,
          name,
          ...(description ? { description } : {}),
          kind: cfgP.kind,
        });
      }
    }

    if (entries.length === 0) continue;

    const title = limpiar(campo(c, mapa.title ?? ''));
    const description = limpiar(campo(c, mapa.description ?? ''));
    codex.profiles[clave] = {
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      entries,
    };
  }

  // ---------- armas ----------
  const cfgW = mapa.weapon;
  if (cfgW) {
    for (const w of crudos.weapons ?? []) {
      const name = limpiar(w[cfgW.name]);
      if (!name) continue;

      const affix = Object.values(w.affix ?? {})[0] ?? {};
      const passive = {};
      for (const [k, texto] of Object.entries(affix[cfgW.passiveFromAffix] ?? {})) {
        const limpio = limpiar(texto);
        if (limpio) passive[String(Number(k) + 1)] = limpio;
      }
      const passiveName = limpiar(affix[cfgW.passiveNameFromAffix]);
      const description = limpiar(w[cfgW.description]);

      codex.items[name] = {
        name,
        ...(description ? { description } : {}),
        ...(passiveName ? { passiveName } : {}),
        ...(Object.keys(passive).length ? { passive } : {}),
      };
    }
  }

  // ---------- sets ----------
  const cfgS = mapa.set;
  if (cfgS) {
    for (const a of crudos.artifacts ?? []) {
      const name = limpiar(a[cfgS.name]);
      if (!name) continue;

      const bonuses = {};
      if (cfgS.bonusesFromAffixList) {
        const lista = Object.values(a.affixList ?? {});
        if (lista[0]) bonuses['2'] = limpiar(lista[0]);
        if (lista[1]) bonuses['4'] = limpiar(lista[1]);
        for (const k of Object.keys(bonuses)) if (!bonuses[k]) delete bonuses[k];
      }

      const pieces = {};
      const slots = cfgS.slots ?? {};
      for (const [equip, figura] of Object.entries(a[cfgS.piecesFrom] ?? {})) {
        const ranura = slots[equip];
        if (!ranura) continue;
        const n = limpiar(figura?.name);
        if (!n) continue;
        const d = limpiar(figura?.description);
        pieces[ranura] = { name: n, ...(d ? { description: d } : {}) };
      }

      codex.sets[name] = {
        name,
        ...(Object.keys(bonuses).length ? { bonuses } : {}),
        ...(Object.keys(pieces).length ? { pieces } : {}),
      };
    }
  }

  return codex;
}

/**
 * El catalogo de inventario, compuesto de las armas y los sets ya extraidos.
 *
 * Sustituye a `extract-catalog.mjs`, que solo COPIABA el catalogo que la
 * plantilla traia embebido: tras la migracion, eso seguia siendo la fuente
 * vieja con otra fecha. Aqui sale de los datasets de ambr.
 *
 * Las `curves` NO se pueden generar de la fuente (la API no publica la tabla de
 * multiplicadores por nivel). Se conserva la que el catalogo ya trae: es una
 * tabla fija del juego que no cambia entre versiones, y esta verificada contra
 * las 142 armas que comparten base y curva con ambr.
 */
function componerCatalogo(normalizados, mapa, curvasPrevias, pasivas) {
  /**
   * Los bonos de pasiva vienen indexados por la clave de GO (`AmosBow`), y las
   * armas de ambr por nombre visible (`Amos' Bow`). Se emparejan NORMALIZANDO
   * los dos lados (sin espacios, apostrofes ni mayusculas): 145 de 145 coinciden.
   * Comparar los nombres tal cual solo casaba en 12.
   */
  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const bonoPorNombre = new Map();
  for (const [clave, reglas] of Object.entries(pasivas?.entries ?? {})) {
    bonoPorNombre.set(norm(clave), reglas);
  }

  /** Las armas ya normalizadas: `baseAtk`, `curveAtk`, `mainStat`, `baseAtkAscension`. */
  const porArma = (w) => {
    const stats = {};
    if (typeof w.baseAtk === 'number') {
      const entrada = { base: w.baseAtk, curve: w.curveAtk };
      /**
       * `baseAtkAscension` son los `addProps` de cada fase, y cada valor YA es el
       * total hasta esa fase (Dull Blade 11.7, 23.3, 35, 46.7). El motor lo lee
       * como `ascension[escalon]`, asi que se guarda la serie tal cual.
       */
      const fases = (w.baseAtkAscension ?? []).filter((v) => typeof v === 'number');
      if (fases.length > 1) entrada.ascension = fases;
      stats[mapa.baseAtk ?? 'weaponAtk'] = entrada;
    }
    const ms = w.mainStat;
    if (ms?.type && typeof ms.value === 'number') {
      const clave = mapa.mainStat?.[ms.type];
      if (clave) {
        /**
         * `percent` NO es una constante: lo decide el id de destino.
         *
         * POR QUE
         * -------
         * Se ponia `percent: true` para todo, y el motor multiplica por 100. Eso
         * vale para `atk_`, `critRate_`, etc. (los ids que acaban en `_`), pero el
         * stat secundario de un arma puede ser EM, que es PLANO.
         *
         * Medido: la Espada de Hierro Negro daba 3060 de EM donde el juego dice
         * 30,6, y el error afectaba a las 30 armas con EM. Mismo criterio que usa
         * `libs/inventory/src/lib/transform/weapon-curves.ts:135`, que ya lo hacia
         * bien: los dos caminos de extraccion tienen que coincidir.
         */
        const pct = clave.endsWith('_');
        stats[clave] = { base: ms.value, curve: ms.curve, ...(pct ? { percent: true } : {}) };
      }
    }
    const tipo = mapa.weaponType?.[w.type];

    /**
     * Los bonos de pasiva vienen de `weapon-passives.json`, el UNICO archivo que
     * no sale de ambr. Si falta —o esa arma no tiene bono modelado— el arma se
     * escribe igual: sus stats son correctos, solo no aplica el efecto.
     */
    const bono = bonoPorNombre.get(norm(w.name));

    return {
      key: w.name,
      name: w.name,
      rarity: w.rarity ?? null,
      type: mapa.weaponEntryType ?? 'weapon',
      slot: mapa.weaponSlot ?? 'weapon',
      maxLevel: mapa.maxLevel ?? 90,
      stats,
      ...(tipo ? { requires: { [tipo]: 1 } } : {}),
      ...(Array.isArray(bono) && bono.length ? { passives: bono } : {}),
    };
  };

  /**
   * Una entrada de set en el catalogo.
   *
   * `maxLevel` y `slot` son OBLIGATORIOS en el esquema del catalogo y las 63
   * entradas de artefacto no los traian: el validador rechazaba el archivo
   * entero (63 errores) y la app se quedaba sin catalogo de inventario.
   *
   * Un conjunto no tiene slot propio —se reparte en los cinco—, asi que se
   * declara el representante que diga el perfil. `maxLevel` es el tope del juego,
   * el mismo que usan las armas.
   */
  const porSet = (a) => ({
    key: a.name,
    name: a.name,
    rarity: Array.isArray(a.rarity) ? Math.max(...a.rarity, 0) : (a.rarity ?? null),
    type: mapa.artifactEntryType ?? 'artifact',
    slot: Object.values(mapa.setSlots ?? {})[0] ?? 'flower',
    maxLevel: mapa.maxLevel ?? 90,
    bonuses: { two: a.bonuses?.two ?? '', four: a.bonuses?.four ?? '' },
  });

  return {
    kind: 'inventory',
    entries: [
      ...(normalizados.weapons ?? []).map(porArma),
      ...(normalizados.artifacts ?? []).map(porSet),
    ],
    ...(curvasPrevias ? { curves: curvasPrevias } : {}),
  };
}

// ------------------------------------------------------------------ main
const resultados = {};
/** Las entradas CRUDAS, para el codex: se compone de lo ya descargado. */
const crudos = {};
let fallos = 0;

/** Resumen de tamanos, compartido por el bucle y por las curvas. */
const resumen = {};

/**
 * Escritor generico: serializa y anota el tamano.
 *
 * Se usa tal cual para las curvas, que no son una lista de entidades, y a traves de
 * `escribirLista` para todo lo demas.
 */
const escribirCuerpo = (nombre, cuerpo) => {
  const texto = `${JSON.stringify(cuerpo, null, 2)}\n`;
  writeFileSync(join(salidaDir, `${nombre}.json`), texto, 'utf8');
  resumen[nombre] = Math.round(Buffer.byteLength(texto) / 1024);
};

// ------------------------------------------------------------------ curvas
/**
 * La tabla de factores de crecimiento por nivel, aparte del bucle de carpetas.
 *
 * POR QUE APARTE
 * --------------
 * Las demas fuentes son listas de entidades (personajes, armas, sets). Esta es un
 * objeto indexado por nivel, que no se "normaliza" a una entidad: meterla en el
 * bucle obligaria a darle un `map` que no tiene sentido.
 *
 * POR QUE HACE FALTA
 * ------------------
 * `growthRatio` da el total a nivel 90 y el motor lo reparte en linea recta, que
 * solo acierta en el maximo. A nivel 12 el HP salia 28,4 % alto. Esta tabla es la
 * forma real de la curva.
 *
 * FORMA DEL ARCHIVO
 * -----------------
 *   { "minLevel": 1, "curves": { "GROW_CURVE_HP_S5": [v1, v2, ...] } }
 *
 * Se indexa `curves[tipo][nivel - minLevel]`. ambr publica los niveles 1..100 y NO
 * trae centinela en la posicion 0 (el datamine crudo si lo trae, y vale -1).
 */
const curvasDef = perfil.map?.characters?.curves;
if (curvasDef && perfil.fetch?.curves) {
  process.stdout.write(`  ${'curves'.padEnd(14)} `);
  try {
    const r = await fetch(curvasDef.source ?? perfil.fetch.curves.list);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const porNivel = (await r.json())?.data ?? {};

    const niveles = Object.keys(porNivel)
      .map(Number)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
    if (!niveles.length) throw new Error('la respuesta no trae niveles');

    const minLevel = niveles[0];
    const tipos = new Set();
    for (const n of niveles) for (const t of Object.keys(porNivel[n]?.curveInfos ?? {})) tipos.add(t);

    const curves = {};
    for (const tipo of tipos) {
      curves[tipo] = niveles.map((n) => porNivel[n]?.curveInfos?.[tipo] ?? null);
      if (curves[tipo].some((v) => v === null)) throw new Error(`la curva "${tipo}" tiene niveles sin valor`);
    }

    escribirCuerpo('curves', { minLevel, curves });
    console.log(`${tipos.size} curvas x ${niveles.length} niveles`);
  } catch (cause) {
    console.log(`FALLO (${cause.message})`);
    fallos++;
  }
}

for (const [carpeta, def] of Object.entries(perfil.fetch ?? {})) {
  /** `curves` ya se emitio arriba: no es una lista de entidades. */
  if (carpeta === 'curves') continue;
  process.stdout.write(`  ${carpeta.padEnd(14)} `);
  try {
    const entradas = await leerFuente(def);
    crudos[carpeta] = entradas;
    const datos = normalizar(carpeta, entradas, perfil.map?.[carpeta]);
    resultados[carpeta] = datos;
    console.log(`${String(datos.length).padStart(4)} entradas`);
  } catch (cause) {
    console.log(`FALLO (${cause.message})`);
    fallos++;
  }
}

/**
 * `escribir` para listas de entidades: envuelve en `{ source, count, entries }`.
 *
 * La cabecera no es decorativa: `audit.mjs` la lee para comprobar de donde salio
 * cada dato, y las curvas no la llevan porque no son entidades.
 */
const escribir = (nombre, entries) => escribirCuerpo(nombre, {
  source: perfil.source ?? null,
  generatedAt: new Date().toISOString().slice(0, 10),
  count: entries.length,
  entries,
});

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

/**
 * El codex, con la misma forma de siempre: `version` del contenido y `sha256`
 * de los bytes exactos que se escriben. El calculo del hash se hace DESPUES de
 * poner la version; al reves, el archivo nunca casaria con el suyo.
 */
if (perfil.map?.codex) {
  const codex = componerCodex(crudos, perfil.map.codex);
  codex.version = '';
  const sinVersion = `${JSON.stringify(codex, null, 2)}\n`;
  codex.version = createHash('sha256').update(sinVersion).digest('hex').slice(0, 12);
  const texto = `${JSON.stringify(codex, null, 2)}\n`;
  writeFileSync(join(salidaDir, 'codex.en.json'), texto, 'utf8');
  resumen['codex.en'] = Math.round(Buffer.byteLength(texto) / 1024);
}

/**
 * El catalogo. Las curvas se heredan del archivo anterior si existe: son una
 * tabla del juego que la API no publica, y regenerarlas a cero dejaria todas
 * las armas valiendo lo mismo a cualquier nivel.
 */
if (perfil.map?.catalog) {
  let curvas;
  try {
    const previo = JSON.parse(readFileSync(join(salidaDir, 'catalog.json'), 'utf8'));
    curvas = previo.curves;
  } catch {
    console.warn('  AVISO: no habia catalog.json previo; se escribe sin curvas.');
  }

  /**
   * Los bonos de pasiva son el UNICO dato que no sale de ambr: ambr da el texto,
   * no la traduccion a estadisticas. Viven en su propio archivo, generado una
   * sola vez, y aqui solo se LEEN. Si no esta, el catalogo sale sin pasivas y se
   * avisa: es mejor un arma sin efecto que un catalogo que no se genera.
   */
  let pasivas;
  try {
    pasivas = JSON.parse(readFileSync(join(salidaDir, 'weapon-passives.json'), 'utf8'));
  } catch {
    console.warn('  AVISO: falta weapon-passives.json; el catalogo sale SIN pasivas de arma.');
  }

  const catalogo = componerCatalogo(resultados, perfil.map.catalog, curvas, pasivas);
  writeFileSync(join(salidaDir, 'catalog.json'), `${JSON.stringify(catalogo)}\n`, 'utf8');
  resumen.catalog = Math.round(Buffer.byteLength(JSON.stringify(catalogo)) / 1024);
  if (!curvas) console.warn('  AVISO: el catalogo queda sin tabla de curvas.');
  if (pasivas) {
    const conBono = catalogo.entries.filter((e) => e.passives?.length).length;
    console.log(`  armas con pasiva: ${conBono}/${pasivas.count}`);
  }
}

console.log('\n=== escrito ===');
for (const [carpeta, kb] of Object.entries(resumen)) console.log(`  ${carpeta.padEnd(16)} ${String(kb).padStart(5)} KB`);

if (fallos > 0) {
  console.error(`\n${fallos} carpeta(s) fallaron. El dataset esta incompleto.`);
  process.exit(1);
}
