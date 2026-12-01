import type { BuildResult, SolveRequest, SolveResponse, SolveStats } from '@zenith/shared-types';

import { solve, type SolveHooks } from './optimizer.js';

/**
 * Reparto del trabajo entre "hilos" (trozos disjuntos del espacio)
 * ===============================================================
 * No crea Web Workers: parte el problema y deja que quien llama decida donde
 * ejecuta cada trozo (un worker, un proceso, o el mismo hilo en serie). Eso
 * mantiene `solve()` puro y testeable, y el navegador solo tiene que envolver
 * las llamadas.
 *
 * Por que el reparto es EXACTO
 * ----------------------------
 * Se parte por las piezas de UNA ranura. Cada build lleva exactamente una
 * pieza en esa ranura, asi que pertenece a un unico trozo: ni se solapan ni
 * falta ninguna. El optimo global es el mejor de los optimos de cada trozo.
 *
 * Por que hace falta el umbral
 * ----------------------------
 * Medido: sin umbral compartido, 4 trozos evaluan 2,65x mas hojas que la
 * busqueda entera, porque cada uno arranca sin el corte de los demas. Cuando un
 * trozo encuentra algo bueno, el coordinador lo difunde y los demas podan mas.
 *
 * Opcion elegida: SOLO HACIA ADELANTE
 * -----------------------------------
 * Un trozo que recibe el umbral tarde ya recorrio parte de su espacio; no se
 * le hace empezar de nuevo. Medido: reiniciar cuesta 1,5x el trabajo, y el
 * beneficio que recupera es pequeño porque el corte deja de mejorar pronto.
 */

export interface ParallelOptions {
  /** Cuantos trozos. En el navegador, el numero de workers. */
  threads: number;
  /** Ranura por la que se parte. Por defecto, la primera. */
  slotId?: string;
  /**
   * Si se difunde el umbral entre trozos. Por defecto `true`: medido, ahorra
   * ~55 % del trabajo con 4 trozos. `false` sirve para reproducir la linea base.
   */
  shareThreshold?: boolean;
  /** Se llama cuando un trozo termina, con lo mejor que encontro. */
  onChunk?: (info: { index: number; total: number; builds: BuildResult[] }) => void;
  /** Se reenvia a cada trozo. `onProgress` se envuelve para acumular. */
  hooks?: SolveHooks;
  /**
   * Ejecuta un trozo. Por defecto lo hace en el hilo actual.
   *
   * Un coordinador en el navegador pasa aqui una funcion que manda el trozo a
   * un worker y devuelve una promesa; asi el motor no sabe de `postMessage`.
   */
  runChunk?: (req: SolveRequest, index: number) => Promise<SolveResponse>;
}

export interface ParallelResult extends SolveResponse {
  /** Cuantos trozos se ejecutaron. */
  chunks: number;
}

/**
 * Ranura por la que conviene partir.
 *
 * No sirve la primera de la plantilla, y esto se midio: en el inventario real
 * la dominancia deja **1 arma de 30** (97 % descartadas) pero **23 de 30** en
 * cada ranura de artefacto. Partir por el arma es partir un eje de tamaño 1:
 * los trozos no se dividen, y el trabajo se multiplica por el numero de hilos
 * sin ganar nada — medido, 3,8x mas hojas que la busqueda de un solo hilo.
 *
 * La ranura buena es la que tiene MAS candidatos despues de la dominancia. Se
 * pregunta al motor con `shouldCancel` en la primera iteracion: eso construye
 * los candidatos y las cotas y se detiene antes de buscar, asi que cuesta
 * milisegundos y no una busqueda.
 *
 * Si no se puede medir, se usa la de mas piezas: es la mejor aproximacion
 * barata y nunca es el arma en un juego de artefactos.
 */
export function elegirRanura(req: SolveRequest, base: SolveHooks = {}): string | undefined {
  const ranuras = req.template.slots.map((s) => s.id);
  if (ranuras.length === 0) return undefined;

  /**
   * Se construyen los candidatos y se corta antes de buscar. `shouldCancel`
   * devuelve `true` ya, asi que la busqueda no llega a empezar: lo que cuesta
   * esto son los milisegundos de armar el layout, no una corrida.
   */
  let candidatos: { slotId: string; before: number; after: number }[] = [];
  try {
    const r = solve({ ...req }, { ...base, shouldCancel: () => true });
    candidatos = r.stats.candidatesPerSlot;
  } catch {
    candidatos = [];
  }

  const porId = new Map(candidatos.map((c) => [c.slotId, c]));

  // La ranura con mas candidatos VIVOS. `after` y no `before`: lo que cuesta
  // son los supervivientes de la dominancia, y el arma pierde el 97 % de los
  // suyos aunque traiga cientos de entrada.
  let mejor: string | undefined;
  let mas = -1;
  for (const id of ranuras) {
    const vivo = porId.get(id)?.after;
    if (vivo !== undefined && vivo > mas) {
      mas = vivo;
      mejor = id;
    }
  }
  if (mejor) return mejor;

  // Sin medicion (el motor no devolvio candidatos): la de mas piezas es la
  // mejor aproximacion barata y nunca deja elegido un eje de tamaño 1.
  const contar = (slotId: string) =>
    req.items.filter((it) => it.slot === slotId || (it.slots ?? []).includes(slotId)).length;
  let masPiezas = ranuras[0];
  let n = -1;
  for (const id of ranuras) {
    const cuenta = contar(id);
    if (cuenta > n) {
      n = cuenta;
      masPiezas = id;
    }
  }
  return masPiezas;
}

/**
 * Reparte `solve` por ranura y une los resultados.
 *
 * Con `threads <= 1` se comporta como `solve` a secas: no hay reparto y no se
 * toca nada.
 */
export async function solveParallel(
  req: SolveRequest,
  options: ParallelOptions,
): Promise<ParallelResult> {
  const threads = Math.max(1, Math.floor(options.threads));
  const base = options.hooks ?? {};

  if (threads === 1) {
    const r = solve(req, base);
    return { ...r, chunks: 1 };
  }

  /**
   * El eje del reparto lo decide la RESTRICCION DEL JUGADOR cuando existe.
   *
   * Es la parte que faltaba: `slotRestriction` es un solo campo, asi que si se
   * parte por una ranura distinta, el trozo tiene que escribir su propia
   * restriccion y BORRA la del jugador. Con el arma marcada y el reparto por un
   * artefacto, la restriccion del arma desaparecia en cada trozo.
   *
   * Partiendo por la ranura restringida no hacen falta dos restricciones: el
   * trozo ya lleva las piezas permitidas y el resto del problema queda intacto.
   * Cuesta algo de reparto (una ranura restringida suele tener pocas piezas),
   * pero es la unica forma de respetar lo que el jugador eligio.
   */
  const slotId =
    req.slotRestriction?.slotId ?? options.slotId ?? elegirRanura(req, base);
  if (!slotId) {
    const r = solve(req, base);
    return { ...r, chunks: 1 };
  }

  /**
   * Si el jugador ya limito una ranura, el reparto solo puede partir DENTRO de
   * lo que el permitio.
   *
   * Antes se repartia siempre sobre TODAS las piezas de la ranura y se
   * sobrescribia `slotRestriction` con el trozo, borrando la eleccion del
   * jugador: marcaba tres armas y la busqueda devolvia una cuarta. El reparto
   * es un detalle de ejecucion; la restriccion es una decision suya.
   *
   * Si el eje del reparto es OTRA ranura, la restriccion del jugador se
   * conserva tal cual en cada trozo (viaja en el spread de `chunkReq`).
   */
  const restriccionUsuario =
    req.slotRestriction && req.slotRestriction.slotId === slotId
      ? new Set(req.slotRestriction.ids)
      : undefined;

  // Piezas que pueden ocupar esa ranura, sin repetir.
  const ids = [
    ...new Set(
      req.items
        .filter((it) => it.slot === slotId || (it.slots ?? []).includes(slotId))
        .map((it) => it.id),
    ),
  ].filter((id) => !restriccionUsuario || restriccionUsuario.has(id));
  if (ids.length === 0) {
    const r = solve(req, base);
    return { ...r, chunks: 1 };
  }

  /**
   * Trozos: uno por hilo, NO mas.
   *
   * Se probo a partir en manojos mas pequeños (4x trozos) para repartir mejor
   * el trabajo, porque medido un trozo puede hacer 3.58x las hojas de otro. Fue
   * un error: arrancar un worker cuesta ~257 ms (medido), asi que multiplicar
   * los trozos multiplica el coste de arranque y se come cualquier mejora.
   *
   * El desequilibrio hay que atacarlo de otra forma —reparto por trabajo
   * estimado, no por numero de piezas— y eso queda pendiente.
   */
  const trozos = Math.min(threads, ids.length)
  const partes: string[][] = Array.from({ length: trozos }, () => [])
  ids.forEach((id, i) => partes[i % trozos].push(id))

  /**
   * Espacio total del problema, medido UNA vez sobre la peticion entera.
   *
   * No se puede deducir de los trozos: cada uno ve solo su parte de la ranura
   * repartida, asi que su producto no es el del problema. Se pide al motor la
   * forma del problema y se corta ahi mismo (`shouldCancel`), sin buscar.
   */
  let espacioTotal = 0
  solve(req, {
    ...base,
    shouldCancel: () => true,
    onSetup: (s) => { espacioTotal = s.totalCombinations },
  })

  /**
   * NOTA sobre problemas pequeños, medida y no aplicada.
   *
   * Arrancar un worker cuesta ~257 ms (medido), asi que repartir un problema
   * que tarda 250 ms en un hilo lo vuelve 25x mas lento. Se probo a cortar por
   * trabajo estimado y se descarto: el corte depende de la velocidad del equipo
   * y del juego, y un umbral fijo acierta en una maquina y falla en otra.
   *
   * Lo honesto es decirlo en la interfaz —"repartir tarda mas en busquedas muy
   * cortas"— y dejar que el desplegable de hilos lo controle el jugador, que es
   * quien sabe si su busqueda es corta. El motor no adivina.
   */

  /**
   * Umbral compartido. Solo sube, y solo con puntuaciones REALES: cada valor
   * viene de una build que un trozo ya encontro y verifico.
   */
  let umbral = -Infinity;
  /**
   * Resultados por indice. Un `Map` y no un array: los trozos terminan en
   * cualquier orden, y dejar huecos en un array haria que `unir` recorriera
   * `undefined`. Al final se materializa ordenado por indice.
   */
  const corridas = new Map<number, SolveResponse>();

  const runChunk = options.runChunk ?? (async (r: SolveRequest) => solve(r, base));

  /**
   * Se lanzan hasta `threads` trozos A LA VEZ.
   *
   * Antes el bucle era secuencial (`for` con `await`): aunque cada trozo fuese
   * a un worker, solo habia uno trabajando y el resto de nucleos estaban
   * parados. Medido, 4 hilos daban 1.63x en vez de ~4x.
   *
   * Se conserva el umbral compartido, que solo puede MEJORAR: un trozo que
   * arranca cuando otro ya encontro algo poda mas. Lo unico que cambia es que
   * los trozos se pisan en el tiempo, y por eso el umbral se lee al arrancar
   * cada uno con el valor que haya en ese momento.
   */
  const pendientes = partes.map((_, i) => i);
  const enVuelo = new Set<Promise<void>>();
  let siguiente = 0;

  const lanzar = (i: number): Promise<void> => {
    const chunkReq: SolveRequest = {
      ...req,
      slotRestriction: { slotId, ids: partes[i] },
      ...(options.shareThreshold === false || umbral === -Infinity
        ? {}
        : { umbralInicial: umbral }),
    };

    return Promise.resolve(runChunk(chunkReq, i)).then((r) => {
      corridas.set(i, r);
      options.onChunk?.({ index: i, total: trozos, builds: r.builds });

      if (options.shareThreshold !== false) {
        const mejor = r.builds[0]?.score;
        // Solo difunde una puntuacion real y factible.
        if (mejor !== undefined && Number.isFinite(mejor) && mejor > umbral) umbral = mejor;
      }
    });
  };

  const arrancar = () => {
    while (enVuelo.size < threads && siguiente < pendientes.length) {
      const i = siguiente++;
      const p = lanzar(i).finally(() => {
        enVuelo.delete(p);
      });
      enVuelo.add(p);
    }
  };

  arrancar();
  while (enVuelo.size > 0) {
    await Promise.race(enVuelo);
    arrancar();
  }

  return {
    ...unir(
      req,
      [...corridas.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r),
      trozos,
      espacioTotal,
    ),
    chunks: trozos,
  };
}

/** Une los podios y las cifras: el usuario hizo UNA pregunta. */
function unir(
  req: SolveRequest,
  corridas: SolveResponse[],
  chunks: number,
  espacioTotal: number,
): SolveResponse {
  const topN = Math.max(1, Math.floor(req.topN || 1));
  const todas = corridas.flatMap((r) => r.builds);
  // Deduplicar por piezas: dos trozos no deberian solaparse, pero un empate
  // exacto puede repetirse si una pieza cabe en varias ranuras.
  const vistas = new Set<string>();
  const podio = todas
    .sort((a, b) => b.score - a.score)
    .filter((b) => {
      const k = b.itemIds.filter((x) => x !== '').sort().join('\u0001');
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    })
    .slice(0, topN);

  const primera = corridas[0].stats;
  const sum = (pick: (s: SolveStats) => number) => corridas.reduce((n, r) => n + pick(r.stats), 0);
  const conTiempo = corridas.filter((r) => r.stats.stoppedBy === 'tiempo').length;
  const conUsuario = corridas.filter((r) => r.stats.stoppedBy === 'usuario').length;

  return {
    builds: podio,
    stats: {
      ...primera,
      evaluated: sum((s) => s.evaluated),
      pruned: sum((s) => s.pruned),
      boundFiltered: sum((s) => s.boundFiltered),
      elapsedMs: sum((s) => s.elapsedMs),
      // Demostrado solo si TODOS los trozos lo demostraron y se ejecutaron todos.
      provenOptimal: corridas.length === chunks && corridas.every((r) => r.stats.provenOptimal),
      stoppedBy: conUsuario > 0 ? 'usuario' : conTiempo > 0 ? 'tiempo' : undefined,
      /**
       * `totalCombinations` se mide sobre la peticion ENTERA, no sobre los
       * trozos: cada uno ve solo su parte de la ranura repartida (4 piezas en
       * vez de 8) y su producto no es el del problema. Sumarlos daria un
       * multiplo; tomar el maximo daria el de un trozo. La unica cifra honesta
       * es la que se calcula antes de partir.
       */
      totalCombinations: espacioTotal,
      partition: (primera.partition ?? 1) * chunks,
    },
  };
}
