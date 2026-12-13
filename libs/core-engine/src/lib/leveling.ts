/**
 * Proyeccion por nivel (TEC-12)
 * =============================
 * Funciones puras: sin UI, sin red, sin estado. Dado un perfil y un nivel
 * objetivo, devuelve como quedarian sus valores base segun las curvas de
 * crecimiento que declaro el autor del juego.
 *
 * El nombre del Jira (`proyectarEstadisticas`) se exporta tal cual.
 */

import { compileFormula, FormulaError, formulaVariables } from './formula.js'
import { phaseFactorsOf, phaseKeyOf, phaseLevelsOf, type BaseProfile, type GameTemplate, type LevelingDef } from '@zenith/shared-types'
import { baseOf } from './base.js'

export const levelKeyOf = (l: LevelingDef) => l.levelKey

/** Nivel actual del perfil, o null si el juego no tiene niveles o el perfil no lo declara. */
export function currentLevel(t: Pick<GameTemplate, 'leveling'>, p: BaseProfile): number | null {
  if (!t.leveling) return null
  const v = baseOf(p)[levelKeyOf(t.leveling)]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** Claves que crecen con el nivel y que el perfil tiene: son las "estadisticas" de la evolucion. */
export function growingKeys(t: Pick<GameTemplate, 'leveling'>, p: BaseProfile): string[] {
  if (!t.leveling) return []
  const keys = [...pointAttributes(t), ...Object.keys(t.leveling.growth ?? {})]
  const base = baseOf(p)
  return [...new Set(keys)].filter((k) => typeof base[k] === 'number')
}

/** Atributos en los que se reparten puntos (vacio si el juego no sube por puntos). */
export function pointAttributes(t: Pick<GameTemplate, 'leveling'>): string[] {
  const l = t.leveling
  return l?.mode === 'points' ? (l.points?.attributes ?? []) : []
}

export const isPointsMode = (t: Pick<GameTemplate, 'leveling'>) => t.leveling?.mode === 'points'

/** Puntos que da subir de `from` a `to`. */
export function pointsBetween(t: Pick<GameTemplate, 'leveling'>, from: number, to: number): number {
  if (!isPointsMode(t)) return 0
  return Math.max(0, to - from) * (t.leveling!.points?.perLevel ?? 1)
}

/** Reparto de puntos: atributo -> puntos anadidos. */
export type Allocation = Record<string, number>
export const allocated = (a: Allocation = {}) => Object.values(a).reduce((x, y) => x + (y > 0 ? y : 0), 0)

/**
 * Compila las curvas para un perfil. Variables disponibles: la clave de nivel
 * declarada por la plantilla y `base_<clave>` de todas las claves del perfil
 * (con su valor ACTUAL).
 */
function compileGrowth(l: LevelingDef, p: BaseProfile) {
  const base = baseOf(p)
  const keys = Object.keys(base)
  const varIndex = new Map<string, number>([[levelKeyOf(l), 0]])
  keys.forEach((k, i) => varIndex.set(`base_${k}`, i + 1))
  const vars = new Float64Array(keys.length + 1)
  keys.forEach((k, i) => { vars[i + 1] = base[k] })
  const fns = Object.entries(l.growth ?? {}).map(([k, f]) => ({ k, fn: compileFormula(String(f), varIndex) }))
  return { vars, fns }
}

export type Projection =
  | { ok: true; level: number; base: Record<string, number> }
  | { ok: false; error: string }

/**
 * Que tabla de curva usar para un stat de un perfil.
 *
 * EL PROBLEMA
 * -----------
 * El dataset guarda `base.curve_hp` como NUMERO (`ratio - 1`: 11.845 para un 5*),
 * no como el nombre de la tabla. Y el nombre no se puede deducir del nombre del
 * stat: hay dos curvas de HP (S4 y S5) y elegir mal da un error del 4 % a nivel 90.
 *
 * COMO SE RESUELVE
 * ----------------
 * 1. Si el perfil declara el nombre (`curveType_hp`), se usa. Es el camino bueno.
 * 2. Si no, se busca la tabla cuyo factor en el nivel maximo coincide con el ratio
 *    del perfil. Es exacto porque el ratio ES el factor final de la curva, y no
 *    depende de la rareza: el Viajero es 5* y usa S4.
 *
 * Cuando ninguna coincide (plantilla sin tablas, o un ratio que no esta en ninguna),
 * se devuelve `null` y el llamante sigue con `growth`.
 */
function curveNameOf(l: LevelingDef, clave: string, perfil: BaseProfile): string | null {
  const base = baseOf(perfil)

  /** 1. El nombre, si el perfil lo declara. */
  const declarado = base[`curveType_${clave}`]
  if (typeof declarado === 'string' && l.curves?.[declarado]) return declarado

  /**
   * 2. Deducirlo del ratio. `curve_<stat>` guarda `ratio - 1`, y ese ratio ES el
   *    factor total del NIVEL MAXIMO: la curva MAS la ascension.
   *
   *    Dos trampas que costaron un fallo cada una:
   *    - La tabla puede tener mas niveles que el personaje (ambr publica 100 y el
   *      personaje llega a 90). Se compara en `l.max`, no en el ultimo valor.
   *    - El ultimo valor de la tabla es solo la curva (8.739 en S5); hay que sumarle
   *      la ascension de la fase final (4.1065) para llegar a 12.845.
   *
   *    No vale mirar la rareza: el Viajero es 5* y usa la curva S4.
   */
  const ratio = base[`curve_${clave}`]
  if (typeof ratio !== 'number' || !l.curves) return null
  const objetivo = ratio + 1

  /**
   * La familia de la tabla sale de `curveOf` (`stat -> familia`), y si no esta, del
   * nombre del stat.
   *
   * POR QUE NO VALE BUSCAR EL NOMBRE DEL STAT DENTRO DEL DE LA CURVA
   * ---------------------------------------------------------------
   * "ATK" NO es subcadena de "ATTACK" (falta la C). Se probo asi y el ATK caia a
   * `growth`: daba 57,35 en vez de 44,66, un 28 % alto, sin ningun error. HP
   * funcionaba por casualidad y eso ocultaba el fallo.
   */
  const familia = l.curveOf?.[clave] ?? clave

  let mejor: string | null = null
  let mejorError = Infinity
  for (const [nombre, tabla] of Object.entries(l.curves)) {
    if (!nombre.toUpperCase().includes(familia.toUpperCase())) continue

    const min = tabla.minLevel ?? 1
    const i = Math.min(tabla.values.length - 1, Math.max(0, l.max - min))
    const curvaFinal = tabla.values[i]
    if (!Number.isFinite(curvaFinal)) continue

    /** Los factores de la fase final, si la tabla los declara. */
    const fases = phaseFactorsOf(l)?.[nombre]
    const ascFinal = fases?.length ? (fases[fases.length - 1] ?? 0) : 0
    if (!Number.isFinite(ascFinal)) continue

    const error = Math.abs(curvaFinal + ascFinal - objetivo)
    if (error < mejorError) {
      mejorError = error
      mejor = nombre
    }
  }

  /** Margen: el ratio trae 9 decimales y el factor publicado 3. */
  return mejorError < 0.01 ? mejor : null
}

/**
 * El factor de fase de un tipo de curva en una fase.
 *
 * LA FASE NO SE DERIVA DEL NIVEL. Medido contra el panel de referencia, a nivel
 * 80 de un juego con seis fases:
 *
 *   la ficha usa fase 6 (su fase real) -> Char. ATK 317.98
 *   derivar del nivel daba fase 5      -> 301.76
 *
 * 16,22 de ATK base, que con los multiplicadores de equipo acaba siendo un 48 % de
 * error en el ATK total. Un personaje puede estar a nivel 80 y ya ascendido a 90
 * (fase 6); el nivel NO dice en que fase esta.
 *
 * Orden:
 *   1. la clave de fase que declara la plantilla (`leveling.phaseKey`), que es el
 *      dato real y lo trae el guardado; sin declararla, `ascension`.
 *   2. Derivar del nivel, SOLO si el perfil no lo declara. Es una aproximacion
 *      razonable ("ascendido al maximo que permite el nivel") y mejor que nada.
 *
 * SIN CORTES DECLARADOS, LA FASE ES 0.
 * -----------------------------------
 * Antes habia aqui `[20, 40, 50, 60, 70, 80, 90]` por defecto: los cortes de UN
 * juego dentro del motor, aplicados en silencio a cualquier plantilla que
 * declarara su tabla de fases y no sus cortes. Ahora los cortes los declara
 * `phaseLevels` y, si no estan, no se inventa ninguno (la validacion avisa).
 */
function faseDeNivel(l: LevelingDef, nivel: number, perfil?: BaseProfile): number {
  const delPerfil = perfil ? baseOf(perfil)[phaseKeyOf(l)] : undefined
  if (typeof delPerfil === 'number' && Number.isFinite(delPerfil)) {
    /** Se recorta a las fases que la tabla realmente tiene. */
    return Math.max(0, Math.round(delPerfil))
  }

  const cortes = phaseLevelsOf(l) ?? []
  for (let i = 0; i < cortes.length; i++) {
    if (nivel <= cortes[i]) return i
  }
  return cortes.length
}

/**
 * El factor total de un stat en un nivel: `curva + fase`, o `null` sin tablas.
 *
 * Los dos sumandos salen del MISMO nombre de curva, porque en el juego van juntos:
 * un mismo personaje usa la misma familia tanto en la curva como en la fase.
 */
function factorDeTabla(
  l: LevelingDef,
  clave: string,
  perfil: BaseProfile,
  nivel: number,
): number | null {
  const nombreCurva = curveNameOf(l, clave, perfil)
  if (!nombreCurva || !l.curves) return null
  const tabla = l.curves[nombreCurva]
  if (!tabla?.values.length) return null

  /** `values[nivel - minLevel]`, recortado: un nivel fuera de rango usa el borde. */
  const min = tabla.minLevel ?? 1
  const i = Math.min(tabla.values.length - 1, Math.max(0, nivel - min))
  const curva = tabla.values[i]
  if (!Number.isFinite(curva)) return null

  /**
   * La fase es opcional: una plantilla puede declarar solo curvas (un juego sin
   * fases). Sin ella, el valor es `base * curva`, que es correcto para ese juego.
   */
  const fases = phaseFactorsOf(l)?.[nombreCurva]
  const factorFase = fases?.length ? (fases[faseDeNivel(l, nivel, perfil)] ?? 0) : 0
  if (!Number.isFinite(factorFase)) return null

  return curva + factorFase
}

/**
 * Valor de un stat en un nivel usando las tablas, si las hay.
 *
 * Devuelve `null` cuando no hay tabla para ese stat, y entonces el llamante usa
 * `growth` como siempre.
 */
export function statFromTable(
  l: LevelingDef | undefined,
  clave: string,
  perfil: BaseProfile,
  nivel: number,
): number | null {
  if (!l?.curves) return null
  const factor = factorDeTabla(l, clave, perfil, nivel)
  if (factor === null) return null
  const base1 = baseOf(perfil)[clave]
  if (typeof base1 !== 'number') return null
  return base1 * factor
}

/**
 * Valores base del perfil al nivel `target`, partiendo de su nivel actual.
 * Solo hacia adelante: el pasado no se estima, se consulta en el historial
 * (SIM-03 pide registros reales, no una reconstruccion).
 */
export function projectProfile(t: Pick<GameTemplate, 'leveling'>, p: BaseProfile, target: number, alloc: Allocation = {}): Projection {
  const l = t.leveling
  if (!l) return { ok: false, error: 'Simulación futura no disponible' }
  const actual = currentLevel(t, p)
  if (actual === null || growingKeys(t, p).length === 0) {
    return { ok: false, error: 'No tienes estadísticas base para simular. Sube de nivel primero.' }
  }
  if (!Number.isInteger(target)) return { ok: false, error: 'El nivel debe ser un número entero.' }
  if (target === actual) return { ok: false, error: 'Elige un nivel superior al actual' }
  if (target < actual) return { ok: false, error: 'El nivel elegido debe ser mayor al actual' }
  if (target > l.max) return { ok: false, error: `El nivel máximo de este juego es ${l.max}.` }

  /**
   * LAS TABLAS MANDAN CUANDO EXISTEN.
   *
   * `growth` reparte el incremento en pasos iguales y solo acierta en el nivel
   * maximo. Si la plantilla declara `curves`, cada stat con tabla se calcula como
   * `base * tabla[nivel]`, que es lo que hace el juego. Los stats SIN tabla
   * siguen por `growth`, para que una plantilla a medio migrar no se rompa.
   */
  const porTabla: Record<string, number> = {}
  for (const k of Object.keys(baseOf(p))) {
    const v = statFromTable(l, k, p, target)
    if (v !== null) porTabla[k] = v
  }

  const { vars, fns } = compileGrowth(l, p)
  const baseInicial = baseOf(p)
  const keys = Object.keys(baseInicial)
  const base: Record<string, number> = { ...baseInicial }
  /**
   * El valor de partida de cada clave, CONGELADO.
   *
   * `vars` se refresca con el valor actual de cada nivel, porque la curva puede
   * depender de estadisticas (un crecimiento que escala con la vida maxima). Y
   * ese refresco introduce un problema real: `base_hp * factor` con `base_hp`
   * actual crece de forma COMPUESTA (13 % de si mismo, 89 veces = millon y
   * medio). La curva tipica es un porcentaje de la base INICIAL, no del nivel
   * anterior.
   *
   * Se refresca `vars` con el valor inicial de `base_<clave>`, y se deja
   * `level` actualizado por nivel: cubre los dos casos y no compone.
   */
  const inicial: Record<string, number> = { ...p.base }
  for (let n = actual + 1; n <= target; n++) {
    keys.forEach((k, i) => { vars[i + 1] = inicial[k] })
    vars[0] = n
    for (const { k, fn } of fns) {
      /**
       * Un stat con tabla NO pasa por `growth`: su valor ya lo da la tabla, y
       * sumarle ademas el incremento de la formula lo contaria dos veces.
       */
      if (k in porTabla) continue
      if (typeof base[k] !== 'number') continue
      const d = fn(vars)
      if (!Number.isFinite(d)) return { ok: false, error: `La curva de "${k}" no da un número válido en el nivel ${n}.` }
      base[k] += d
    }
  }
  /**
   * La tabla da el valor ABSOLUTO en el nivel destino, asi que se escribe encima
   * de lo que haya. Es el paso que corrige el 28,4 %: `growth` reparte en linea
   * recta y la tabla sigue la curva real.
   */
  Object.assign(base, porTabla)
  // Puntos repartidos por el jugador (modo por puntos).
  const disponibles = pointsBetween(t, actual, target)
  const permitidos = new Set(pointAttributes(t))
  const usados = allocated(alloc)
  for (const [k, n] of Object.entries(alloc)) {
    if (!n) continue
    if (!Number.isInteger(n) || n < 0) return { ok: false, error: 'Los puntos se reparten en números enteros positivos.' }
    if (!permitidos.has(k)) return { ok: false, error: `"${k}" no recibe puntos al subir de nivel.` }
  }
  if (usados > disponibles) {
    return { ok: false, error: `Repartiste ${usados} puntos, pero subir al nivel ${target} da ${disponibles}.` }
  }
  const tope = l.points?.maxValue
  for (const [k, n] of Object.entries(alloc)) {
    if (!n) continue
    base[k] = (base[k] ?? 0) + n
    if (tope !== undefined && base[k] > tope) return { ok: false, error: `${k} no puede pasar de ${tope}.` }
  }
  // Quita el ruido de coma flotante (20 + 5 * 1.6 = 28.000000000000007).
  for (const k of growingKeys(t, p)) if (typeof base[k] === 'number') base[k] = Math.round(base[k] * 1e9) / 1e9
  base[levelKeyOf(l)] = target
  return { ok: true, level: target, base }
}

/**
 * Nombre del Jira (TEC-12): `proyectarEstadisticas(personaje, nivelObjetivo)`.
 * `personaje` es la plantilla mas el perfil elegido.
 */
export function proyectarEstadisticas(
  personaje: { template: Pick<GameTemplate, 'leveling'>; profile: BaseProfile },
  nivelObjetivo: number,
): Projection {
  return projectProfile(personaje.template, personaje.profile, nivelObjetivo)
}

/** Niveles futuros elegibles (estrictamente mayores al actual, hasta el maximo). */
export function futureLevels(t: Pick<GameTemplate, 'leveling'>, p: BaseProfile): number[] {
  const a = currentLevel(t, p)
  if (a === null || !t.leveling) return []
  const out: number[] = []
  for (let n = a + 1; n <= t.leveling.max; n++) out.push(n)
  return out
}

/** Errores de configuracion de los niveles, para el validador de plantillas. */
export function checkLeveling(t: Pick<GameTemplate, 'leveling' | 'baseProfiles'>): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const l = t.leveling
  if (!l) return { errors, warnings }
  if (!Number.isInteger(l.min) || !Number.isInteger(l.max) || l.min < 0 || l.max <= l.min) {
    errors.push(`Los niveles deben ir de un mínimo a un máximo mayor (hoy: ${l.min} a ${l.max}).`)
  }
  /**
   * UNA TABLA DE FASES SIN CORTES ES UN ERROR, NO UN SILENCIO.
   *
   * El motor no tiene cortes por defecto (serian los de un juego concreto): sin
   * `phaseLevels` la fase es 0, asi que `phaseFactors` no se aplicaria NUNCA y el
   * numero saldria bajo sin ningun aviso. Declararlo es barato; descubrirlo no.
   */
  const factoresDeFase = phaseFactorsOf(l)
  if (factoresDeFase && Object.keys(factoresDeFase).length > 0) {
    const cortes = phaseLevelsOf(l) ?? []
    if (cortes.length === 0) {
      errors.push(
        'Hay `phaseFactors` (tabla de fases) pero ningun corte en `phaseLevels`: sin cortes la fase es 0 y el bono no se aplica nunca.',
      )
    }
  }
  if (l.mode === 'points') {
    const at = l.points?.attributes ?? []
    if (at.length === 0) errors.push('Subir de nivel da puntos, pero no hay atributos donde repartirlos.')
    if (l.points?.perLevel !== undefined && (!Number.isInteger(l.points.perLevel) || l.points.perLevel < 1)) {
      errors.push('Los puntos por nivel deben ser un entero mayor que 0.')
    }
    for (const p of t.baseProfiles) {
      const base = p.base ?? {}
      for (const k of at) if (typeof base[k] !== 'number') warnings.push(`El perfil "${p.name}" no tiene "${k}": no podrá subirlo.`)
    }
    if (at.includes(levelKeyOf(l))) errors.push(`"${levelKeyOf(l)}" es el nivel: no puede recibir puntos.`)
  }
  const growth: Record<string, string> = l.growth && typeof l.growth === 'object' ? l.growth : {}
  if (Object.keys(growth).length === 0 && l.mode !== 'points') {
    errors.push('Los niveles no definen ninguna curva de crecimiento.')
    return { errors, warnings }
  }
  const key = levelKeyOf(l)
  /**
   * Un perfil sin `base` no es un error de la plantilla: los numeros pueden
   * venir de un dataset (`characters.json`) que la app hidrata al cargar. Se
   * avisa en vez de romper, porque validar la plantilla no debe exigir red.
   */
  const sinBase = t.baseProfiles.filter((p) => !p.base)
  if (sinBase.length) {
    warnings.push(
      `${sinBase.length} perfil(es) sin stats base: se rellenan desde el dataset al cargar.`,
    )
  }
  for (const p of t.baseProfiles) {
    const base = p.base ?? {}
    const nv = base[key]
    if (typeof nv !== 'number') {
      /** Sin `base` ya se aviso arriba; repetirlo por perfil seria ruido. */
      if (p.base) errors.push(`El perfil "${p.name}" no tiene su nivel actual ("${key}").`)
      continue
    }
    if (nv < l.min || nv > l.max) errors.push(`El perfil "${p.name}" está en el nivel ${nv}, fuera de ${l.min}–${l.max}.`)
  }
  // Un juego con personajes distintos tiene claves que solo algunos traen (p. ej.
  // cada personaje asciende en una estadistica distinta). Solo es sospechoso que
  // ninguna la tenga: ahi la curva no hace nada.
  for (const k of Object.keys(growth)) {
    if (t.baseProfiles.every((p) => typeof (p.base ?? {})[k] !== 'number')) {
      warnings.push(`Ningún perfil tiene "${k}": esa curva no se usará.`)
    }
  }
  if (Object.prototype.hasOwnProperty.call(growth, key)) errors.push(`"${key}" es el nivel: no puede tener curva propia.`)
  // Cada curva tiene que compilar con la clave de nivel y las claves del primer perfil.
  const p0 = t.baseProfiles[0]
  if (p0) {
    const disponibles = new Set([key, ...Object.keys(p0.base ?? {}).map((k) => `base_${k}`)])
    for (const [k, f] of Object.entries(growth)) {
      try {
        for (const v of formulaVariables(String(f))) {
          if (!disponibles.has(v)) errors.push(`La curva de "${k}" usa "${v}", que no existe (usa "${key}" o base_<clave>).`)
        }
      } catch (e) {
        errors.push(`La curva de "${k}" no es válida: ${e instanceof FormulaError ? e.message : String(e)}`)
      }
    }
  }
  return { errors, warnings }
}

// ------------------------------------------------------------ reparto automatico

export interface AllocationResult {
  alloc: Allocation
  /** Puntos que no mejoran nada: quedan para que el jugador decida. */
  leftover: number
  /** Minimos (requisitos del equipo) que no se alcanzan con los puntos disponibles. */
  unmet: string[]
}

/**
 * Reparte los puntos de subir del nivel actual a `target` para maximizar
 * `score` (por ejemplo, el dano con el equipo puesto).
 *
 *  1. Primero cubre los `minimums` (requisitos de las piezas puestas).
 *  2. Despues, paso a paso: compara subir un punto en cada atributo con
 *     saltos de hasta 15 puntos (umbrales: un efecto que aparece a los 4
 *     puntos) y elige lo que mas rinde por punto.
 *  3. Al final, busqueda local: mueve un punto de un atributo a otro mientras
 *     mejore. Corrige los errores tipicos del paso voraz con topes blandos.
 *
 * Es una heuristica (el problema general es NP-dificil), pero en curvas con
 * rendimientos decrecientes —el caso de los Souls— el paso voraz ya es
 * optimo, y las pruebas lo comparan con fuerza bruta.
 */
export function allocatePoints(
  t: Pick<GameTemplate, 'leveling'>,
  p: BaseProfile,
  target: number,
  score: (base: Record<string, number>) => number,
  minimums: Record<string, number> = {},
): AllocationResult {
  const actual = currentLevel(t, p) ?? 0
  const total = pointsBetween(t, actual, target)
  const attrs = pointAttributes(t).filter((k) => typeof baseOf(p)[k] === 'number')
  const tope = t.leveling?.points?.maxValue ?? Infinity
  // Base ya proyectada sin puntos (lo que sube solo).
  const sin = projectProfile(t, p, target)
  const base0 = sin.ok ? sin.base : { ...baseOf(p) }
  const alloc: Allocation = Object.fromEntries(attrs.map((k) => [k, 0]))
  let restantes = total
  const unmet: string[] = []

  for (const [k, need] of Object.entries(minimums)) {
    if (!attrs.includes(k)) continue
    const falta = Math.max(0, Math.ceil(need - base0[k]))
    const pone = Math.min(falta, restantes, tope - base0[k])
    alloc[k] += Math.max(0, pone)
    restantes -= Math.max(0, pone)
    if (pone < falta) unmet.push(k)
  }

  const conAlloc = (a: Allocation) => {
    const b = { ...base0 }
    for (const k of attrs) b[k] += a[k]
    return b
  }
  const cabe = (k: string, n: number) => base0[k] + alloc[k] + n <= tope
  let actualScore = score(conAlloc(alloc))
  const EPS = 1e-9

  while (restantes > 0) {
    let mejor: { k: string; n: number; rate: number; s: number } | null = null
    for (const k of attrs) {
      if (!cabe(k, 1)) continue
      alloc[k]++
      const s1 = score(conAlloc(alloc))
      alloc[k]--
      const rate = s1 - actualScore
      if (rate > EPS && (!mejor || rate > mejor.rate)) mejor = { k, n: 1, rate, s: s1 }
    }
    {
      // Saltos: a veces un punto suelto no da nada (un umbral a 4 puntos) y
      // varios juntos rinden mas por punto que cualquier paso de a uno.
      for (const k of attrs) {
        for (let n = 2; n <= Math.min(restantes, 15); n++) {
          if (!cabe(k, n)) break
          alloc[k] += n
          const sn = score(conAlloc(alloc))
          alloc[k] -= n
          const rate = (sn - actualScore) / n
          if (rate > EPS && (!mejor || rate > mejor.rate)) mejor = { k, n, rate, s: sn }
        }
      }
    }
    if (!mejor) break
    alloc[mejor.k] += mejor.n
    restantes -= mejor.n
    actualScore = mejor.s
  }

  // Busqueda local: mover un punto de a hacia b mientras mejore.
  const piso = (k: string) => Math.max(0, Math.ceil((minimums[k] ?? -Infinity) - base0[k]))
  for (let iter = 0; iter < 400; iter++) {
    let movido = false
    for (const a of attrs) {
      if (alloc[a] <= piso(a)) continue
      for (const b of attrs) {
        if (a === b || !cabe(b, 1)) continue
        alloc[a]--; alloc[b]++
        const s = score(conAlloc(alloc))
        if (s > actualScore + EPS) { actualScore = s; movido = true; break }
        alloc[a]++; alloc[b]--
      }
      if (movido) break
    }
    if (!movido) break
  }

  for (const k of attrs) if (alloc[k] === 0) delete alloc[k]
  return { alloc, leftover: restantes, unmet }
}

/**
 * Lo maximo que puede llegar a valer cada clave del perfil subiendo de nivel:
 * todos los puntos a esa clave (hasta su tope) o la proyeccion al nivel maximo.
 * Sirve para no avisar de "requisito imposible" cuando basta con subir.
 */
export function maxReachable(t: Pick<GameTemplate, 'leveling'>, p: BaseProfile): Record<string, number> {
  const out: Record<string, number> = {}
  const l = t.leveling
  const actual = l ? currentLevel(t, p) : null
  if (!l || actual === null || actual >= l.max) return out
  const sin = projectProfile(t, p, l.max)
  if (sin.ok) for (const k of growingKeys(t, p)) out[k] = sin.base[k]
  const pts = pointsBetween(t, actual, l.max)
  const baseAhora = baseOf(p)
  for (const k of pointAttributes(t)) {
    if (typeof baseAhora[k] !== 'number') continue
    out[k] = Math.min((sin.ok ? sin.base[k] : baseAhora[k]) + pts, l.points?.maxValue ?? Infinity)
  }
  return out
}
