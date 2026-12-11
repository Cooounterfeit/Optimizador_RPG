/**
 * Validador de plantillas
 * =======================
 * En cuanto las plantillas las escriba gente desconocida, el motor pasa a ser
 * un interprete de contenido ajeno. Una plantilla mal hecha no "falla": devuelve
 * builds equivocadas con toda confianza, que es peor que no tener herramienta.
 *
 * Este modulo revisa una plantilla ANTES de que llegue al optimizador y separa
 * tres cosas:
 *   - errores    → la plantilla no se puede usar
 *   - avisos     → se puede usar, pero algo huele mal
 *   - informacion→ datos utiles para quien la escribe
 *
 * Lo mas valioso que hace es comprobar la MONOTONIA numericamente. Es la
 * propiedad de la que depende que la poda del branch and bound sea exacta, y
 * ningun autor de plantillas deberia tener que entenderla: el validador la mide
 * y avisa.
 */

import {
  LIMITE_PARTICIONES,
  modifierPointer,
  particionesDe,
} from '@zenith/shared-types'
import { checkEffectSelection, effectPointer, withEffectContext } from '@zenith/shared-types'
import { hidratarPerfiles } from '@zenith/datasets'
import { statIdProblem } from './ids.js'
import { compileFormula, formulaVariables, FormulaError } from './formula.js'
import { findMonotonicViolation, SKILL_SLOT, solve, topoSortDerived } from './optimizer.js'
import { checkSelection, checkSkillTrees, skillVariables } from './skills.js'
import { checkLeveling, maxReachable } from './leveling.js'
import { checkCurves } from './curves.js'
import { compileSimple } from './team.js'
import { contextDefaults, contextVariables } from '@zenith/shared-types'
import type { EffectDef, GameTemplate, Item, ModifierDef, SelfTest } from '@zenith/shared-types'

export type Severity = 'error' | 'warning' | 'info'

export interface Issue {
  severity: Severity
  code: string
  message: string
  where?: string
}

export interface SelfTestResult {
  name: string
  passed: boolean
  detail: string
}

export interface ValidationReport {
  ok: boolean
  issues: Issue[]
  selfTests: SelfTestResult[]
  summary: {
    stats: number
    slots: number
    sets: number
    objectives: number
    monotonicOk: number
    profiles: number
    searchSpace?: number
  }
}

export function validateTemplate(raw: unknown, items?: Item[], characters?: unknown): ValidationReport {
  const issues: Issue[] = []
  const selfTests: SelfTestResult[] = []
  const err = (code: string, message: string, where?: string) => issues.push({ severity: 'error', code, message, where })
  const warn = (code: string, message: string, where?: string) => issues.push({ severity: 'warning', code, message, where })
  const info = (code: string, message: string, where?: string) => issues.push({ severity: 'info', code, message, where })

  const rawTemplate = raw as GameTemplate
  /**
   * Los `declares` de los efectos se fusionan en `context.values` ANTES de
   * compilar las formulas. Sin esto, una plantilla que declara
   * `contextValue: "resistanceLevel"` y lo usa en una formula fallaria con
   * `E_VAR`: la clave existe para el efecto, pero no para el compilador.
   *
   * Se fusiona sobre una copia; el `raw` original se conserva para saber que
   * declaro el autor de verdad (lo usa `W_EFECTO_DECLARA_DUP`).
   */
  const t = withEffectContext(rawTemplate)
  const empty: ValidationReport = {
    ok: false, issues, selfTests,
    summary: { stats: 0, slots: 0, sets: 0, objectives: 0, monotonicOk: 0, profiles: 0 },
  }

  // ---------------------------------------------------------- 1. estructura
  if (!t || typeof t !== 'object') { err('E_ROOT', 'La plantilla no es un objeto JSON.'); return empty }
  for (const f of ['gameId', 'name', 'stats', 'slots', 'objectives', 'baseProfiles'] as const) {
    if (t[f] === undefined) err('E_FALTA', `Falta el campo obligatorio "${f}".`)
  }
  if (issues.some((i) => i.severity === 'error')) return empty

  for (const f of ['stats', 'slots', 'sets', 'derived', 'objectives', 'baseProfiles'] as const) {
    if (t[f] !== undefined && !Array.isArray(t[f])) err('E_TIPO', `"${f}" deberia ser una lista.`)
  }
  if (issues.some((i) => i.severity === 'error')) return empty

  const sets = t.sets ?? []
  const derivedRaw = t.derived ?? []
  if (t.schemaVersion !== '0.1') {
    warn('W_VERSION', `schemaVersion es "${t.schemaVersion}"; este motor entiende "0.1".`)
  }

  /**
   * Los `base` de los perfiles pueden venir del dataset y no de la plantilla.
   *
   * La plantilla es configuracion: los numeros de cada personaje son datos. Si
   * no trae `base`, hay que hidratarla ANTES de las autopruebas, porque el motor
   * hace `Object.keys(profile.base)` y sin el revienta con un TypeError que no
   * dice nada.
   *
   * Sin dataset no se puede hidratar: se avisa en vez de dejar que las
   * autopruebas fallen con un mensaje incomprensible.
   */
  const sinBase = t.baseProfiles.some((p) => !p.base || Object.keys(p.base).length === 0)
  let hidratada = t
  if (sinBase) {
    if (characters === undefined) {
      warn(
        'W_SIN_DATOS',
        'Los perfiles no traen sus estadisticas base y no se paso el dataset de personajes: las autopruebas no pueden ejecutarse. Pasa el dataset como tercer argumento.',
      )
    } else {
      hidratada = hidratarPerfiles(t, characters).template
      const faltan = hidratada.baseProfiles.filter((p) => !p.base || Object.keys(p.base).length === 0)
      if (faltan.length) {
        warn(
          'W_SIN_DATOS',
          `${faltan.length} perfiles no encontraron sus estadisticas en el dataset y las autopruebas no pueden ejecutarse: ${faltan.slice(0, 5).map((p) => p.id).join(', ')}.`,
        )
      }
    }
  }
  const listosParaProbar = !sinBase || hidratada.baseProfiles.every((p) => p.base && Object.keys(p.base).length > 0)
  /**
   * A partir de aqui se trabaja con la plantilla HIDRATADA. El indice de
   * variables, las curvas de nivel y los techos de las habilidades se derivan de
   * `baseProfiles[0]`; leer los `base` originales daria "la variable base_hp no
   * existe" en todas las plantillas que tengan los numeros en el dataset.
   */
  const tv = hidratada

  const dup = (list: { id: string }[], label: string) => {
    const seen = new Set<string>()
    for (const x of list) {
      if (!x?.id) { err('E_SIN_ID', `Hay un ${label} sin id.`); continue }
      if (seen.has(x.id)) err('E_ID_DUP', `El id "${x.id}" esta repetido en ${label}.`, x.id)
      seen.add(x.id)
    }
  }
  // Los ids repetidos son un error, pero NO se corta aqui: a quien escribe una
  // plantilla le sirve mucho mas recibir la lista completa de problemas de una
  // vez que ir descubriendolos de a uno.
  dup(t.stats, 'stats'); dup(t.slots, 'slots'); dup(sets, 'sets')
  dup(derivedRaw, 'derived'); dup(t.objectives, 'objectives'); dup(t.baseProfiles, 'baseProfiles')

  // Un id que no sirve como variable rompe las formulas LEJOS de aqui: el
  // tokenizador lee "ataque-critico" como una resta. Mejor delatarlo aqui, que
  // es donde se puede explicar, y para cualquier origen: formulario, paquete
  // importado o plantilla escrita a mano.
  const checkId = (id: string) => {
    switch (statIdProblem(id)) {
      case 'shape':
        err('E_ID_FORMA', `El id "${id}" no sirve como variable en una formula: solo letras, numeros y guion bajo, y no puede empezar por un numero.`, id)
        break
      case 'reserved':
        err('E_ID_RESERVADO', `"${id}" es el nombre de una funcion del lenguaje de formulas.`, id)
        break
      case 'prefix':
        err('E_ID_RESERVADO', `"${id}" empieza por un prefijo reservado del motor (base_ o skill_).`, id)
        break
      default:
        break
    }
  }
  for (const s of t.stats) if (s?.id) checkId(s.id)
  for (const d of derivedRaw) if (d?.id) checkId(d.id)

  const statIds = new Set(t.stats.map((s) => s.id))
  const derivedIds = new Set(derivedRaw.map((d) => d.id))
  for (const id of derivedIds) {
    if (statIds.has(id)) err('E_COLISION', `"${id}" es a la vez estadistica y valor derivado.`, id)
  }
  if (t.slots.some((s) => s?.id === SKILL_SLOT)) err('E_RANURA_RESERVADA', `"${SKILL_SLOT}" es un id reservado para las habilidades.`, SKILL_SLOT)
  if (t.slots.length === 0) err('E_SIN_RANURAS', 'La plantilla no declara ninguna ranura.')
  if (t.objectives.length === 0) err('E_SIN_OBJETIVOS', 'La plantilla no declara ningun objetivo.')
  if (t.baseProfiles.length === 0) err('E_SIN_PERFILES', 'La plantilla no declara ningun perfil base.')
  // Sin ranuras, objetivos o perfiles no queda nada que analizar.
  if (t.slots.length === 0 || t.objectives.length === 0 || t.baseProfiles.length === 0) {
    return { ...empty, issues, selfTests }
  }

  // ------------------------------------------------- 2. orden y ciclos
  let derived = derivedRaw
  try {
    derived = topoSortDerived(derivedRaw)
    const declared = derivedRaw.map((d) => d.id).join(',')
    const sorted = derived.map((d) => d.id).join(',')
    if (declared !== sorted) {
      info('I_ORDEN', 'Hay derivados que usan otros declarados mas abajo. El motor los reordena solo, pero se lee mejor en orden de dependencia.')
    }
  } catch (e) {
    err('E_CICLO', (e as Error).message)
    // Sin un orden valido no se pueden evaluar formulas; se informa lo demas
    // que si se puede revisar sin evaluar.
    derived = []
  }

  // ------------------------------------------------- 3. indice de variables
  const profile = tv.baseProfiles[0]
  /**
   * El indice se construye con las claves EXTRA del PRIMER perfil (las que no son
   * un stat declarado). Si otro perfil trae una clave extra de mas, `base_<esa
   * clave>` no existe para el y su formula falla con un "variable desconocida"
   * que parece un error de la plantilla y es del dato.
   *
   * Las estadisticas de ascension (`atk_`, `geo_dmg_`...) SI son stats y por eso
   * no cuentan: son datos legitimos que no todos los personajes tienen.
   */
  const statIdsParaExtra = new Set(t.stats.map((s) => s.id))
  const extraDe = (p: { base?: Record<string, number> }) =>
    Object.keys(p.base ?? {}).filter((k) => !statIdsParaExtra.has(k)).sort((a, b) => a.localeCompare(b)).join('\u0000')
  const firma = extraDe(profile ?? {})
  const desiguales = tv.baseProfiles.filter((p) => extraDe(p) !== firma)
  if (desiguales.length) {
    warn(
      'W_BASE_DESIGUAL',
      `${desiguales.length} perfiles no tienen las mismas claves base que "${profile?.id}": ${desiguales.slice(0, 5).map((p) => p.id).join(', ')}. Las curvas y los techos se calculan con las del primero.`,
    )
  }
  const S = t.stats.length
  const varIndex = new Map<string, number>()
  t.stats.forEach((s, i) => varIndex.set(s.id, i))
  t.stats.forEach((s, i) => varIndex.set(`base_${s.id}`, S + i))
  derived.forEach((d, i) => varIndex.set(d.id, 2 * S + i))
  const extraKeys = Object.keys(profile.base ?? {}).filter((k) => !statIds.has(k))
  extraKeys.forEach((k, i) => varIndex.set(`base_${k}`, 2 * S + derived.length + i))

  /**
   * Sin estadisticas base no hay nada que analizar: cada curva de nivel y cada
   * formula que use `base_*` daria un "variable desconocida" que es mentira —la
   * variable existe, lo que falta es el dato—. Se avisa UNA vez y se callan las
   * comprobaciones que dependen de ese dato, en vez de escupir 60 errores que
   * ocultan el unico que importa.
   */
  if (!listosParaProbar) {
    info('I_SIN_ANALISIS', 'No se analizan curvas ni formulas: dependen de las estadisticas base, que no estan disponibles.')
    return {
      ok: issues.every((i) => i.severity !== 'error'),
      issues,
      selfTests,
      summary: {
        stats: t.stats.length, slots: t.slots.length, sets: sets.length,
        objectives: t.objectives.length, monotonicOk: 0, profiles: t.baseProfiles.length,
      },
    }
  }
  // Niveles y curvas de crecimiento.
  const niveles = checkLeveling(tv)
  for (const m of niveles.errors) err('E_NIVELES', m)
  for (const m of niveles.warnings) warn('W_NIVELES', m)
  const curvas = checkCurves(tv)
  for (const m of curvas.errors) err('E_CURVA', m)
  for (const m of curvas.warnings) warn('W_CURVA', m)

  // Habilidades: `skill_<id>` vale el rango elegido (0 en la validacion).
  const arboles = checkSkillTrees(t)
  for (const p of arboles.errors) err('E_HABILIDAD', p.message, p.nodeId ?? p.treeId)
  for (const p of arboles.warnings) warn('W_HABILIDAD', p.message, p.nodeId ?? p.treeId)
  const skillVars = arboles.errors.length ? [] : skillVariables(t)
  skillVars.forEach(([name], j) => varIndex.set(name, 2 * S + derived.length + extraKeys.length + j))

  // Contexto: `ctx_<id>` y `cond_<id>`. Se registran TODAS las claves declaradas
  // para que una formula que las use compile; sin esto, una plantilla que
  // declara contexto fallaria al validar en vez de al escribir.
  const contextNames = contextVariables(t.context)
  const contextStart = 2 * S + derived.length + extraKeys.length + skillVars.length
  contextNames.forEach((name, j) => varIndex.set(name, contextStart + j))

  const total = contextStart + contextNames.length

  // ------------------------------------------------- contexto y enemigos
  /*
   * Tres cosas que el motor no puede comprobar por si solo:
   *
   *  1. Un `default` fuera de su propio `[min, max]` no es un error del motor
   *     (lo recorta), pero es un dato que miente: el autor creyo declarar un
   *     valor que nunca se va a usar.
   *  2. Un enemigo que apunta a un id que el contexto no declara. Al aplicarlo
   *     se ignora, asi que la build se calcularia con otro valor del que el
   *     jugador cree. Eso si es un aviso de verdad.
   *  3. Un condicional cuyo `default` no es 0 ni 1: el motor lo redondea, pero
   *     el autor probablemente quiso otra cosa.
   */
  const ctxValues = t.context?.values ?? {}
  const ctxConds = t.context?.conditionals ?? {}
  for (const [id, value] of Object.entries(ctxValues)) {
    if (value.min !== undefined && value.default < value.min) {
      err('E_CONTEXTO', `El contexto "${id}" tiene un valor por defecto (${value.default}) menor que su minimo (${value.min}).`, id)
    }
    if (value.max !== undefined && value.default > value.max) {
      err('E_CONTEXTO', `El contexto "${id}" tiene un valor por defecto (${value.default}) mayor que su maximo (${value.max}).`, id)
    }
    if (value.min !== undefined && value.max !== undefined && value.min > value.max) {
      err('E_CONTEXTO', `El contexto "${id}" tiene un minimo mayor que su maximo.`, id)
    }
  }
  for (const [id, cond] of Object.entries(ctxConds)) {
    if (cond.default !== 0 && cond.default !== 1) {
      warn('W_CONDICIONAL', `El condicional "${id}" tiene un valor por defecto que no es 0 ni 1; se redondeara.`, id)
    }
  }
  for (const enemy of t.enemies?.presets ?? []) {
    for (const id of Object.keys(enemy.stats ?? {})) {
      if (!(id in ctxValues)) {
        warn('W_ENEMIGO', `El enemigo "${enemy.id}" usa "${id}", que el contexto no declara. Se ignorara al aplicarlo.`, enemy.id)
      }
    }
  }

  /**
   * Conjuntos que encienden interruptores del contexto.
   *
   * Un condicional que la plantilla no declara no se puede encender: la formula
   * lo leera como 0 y el conjunto no hara nada, en silencio. Es el fallo mas
   * facil de cometer al crear un conjunto que cambia la formula, asi que se
   * avisa con el id exacto.
   */
  for (const set of t.sets ?? []) {
    for (const tier of set.tiers) {
      for (const id of Object.keys(tier.context ?? {})) {
        if (!(id in ctxConds)) {
          err(
            'E_SET_CONTEXTO',
            `El conjunto "${set.name}" enciende "${id}" al llegar a ${tier.pieces} piezas, pero el contexto no declara ese condicional.`,
            set.id,
          )
        }
      }
    }
  }

  /**
   * Coste de la particion por conjuntos.
   *
   * Cada conjunto que cambia la formula multiplica las busquedas por sus
   * escalones con contexto mas uno. Se avisa al guardar y NO al optimizar:
   * descubrirlo con una busqueda de tres minutos no es aceptable, y publicar una
   * plantilla que no se puede optimizar tampoco.
   */
  const coste = particionesDe(t)
  if (coste > LIMITE_PARTICIONES) {
    warn(
      'W_PARTICIONES',
      `Los conjuntos que cambian la formula obligan a ${coste} busquedas (maximo ${LIMITE_PARTICIONES}). ` +
        'Optimizar tardara mucho: plantea agrupar escalones o repartir el efecto.',
    )
  }

  /**
   * Equipo y buffs de aliado.
   *
   * Tres cosas que rompen en silencio si no se avisan al guardar:
   *
   *  - un aliado que no es un perfil de la plantilla -> su build no se puede
   *    evaluar y el buff vale 0 sin decir nada;
   *  - mas aliados de los que caben -> los de sobra se ignoran sin avisar;
   *  - una formula de buff que menciona algo inexistente -> el buff se cae y el
   *    optimizador calcula sin el.
   *
   * Todas son avisos y no errores: el optimizador sigue funcionando sin ese
   * buff. Pero el Maestro tiene que saberlo antes de publicar.
   */
  const team = t.team
  const allies = t.allies ?? []
  if (team && allies.length > team.maxSize) {
    warn(
      'W_EQUIPO_GRANDE',
      `Hay ${allies.length} aliados declarados y solo caben ${team.maxSize}: los de mas no se usan.`,
    )
  }
  const perfiles = new Set(t.baseProfiles.map((p) => p.id))
  for (const ally of allies) {
    if (!perfiles.has(ally.profileId)) {
      err(
        'E_ALIADO_PERFIL',
        `El aliado "${ally.profileId}" no es un perfil de la plantilla, asi que su build no se puede evaluar.`,
        ally.profileId,
      )
      continue
    }
    for (const buff of ally.buffs ?? []) {
      /**
       * La formula se comprueba con el compilador de verdad, sobre un mapa de
       * ceros: si menciona una variable que la plantilla no declara, falla aqui
       * y no en mitad de una busqueda.
       */
      const vars = new Map<string, number>()
      for (const s of t.stats) vars.set(s.id, 0)
      for (const s of t.stats) vars.set(`base_${s.id}`, 0)
      for (const d of t.derived) vars.set(d.id, 0)
      try {
        compileSimple(buff.formula, vars)
      } catch (e) {
        warn(
          'W_ALIADO_FORMULA',
          `El buff "${buff.id}" de ${ally.profileId} no se puede evaluar: ${(e as Error).message}`,
          `${ally.profileId}/${buff.id}`,
        )
      }
    }
  }

  // Perfiles con claves distintas entre si -> formulas que fallan solo para algunos.
  for (const p of tv.baseProfiles.slice(1)) {
    for (const k of Object.keys(p.base ?? {})) {
      if (!varIndex.has(`base_${k}`)) {
        warn('W_PERFIL', `El perfil "${p.id}" declara "${k}", que el primer perfil no tiene. Las formulas que lo usen se romperan en los demas perfiles.`, p.id)
      }
    }
    for (const k of extraKeys) {
      if (p.base?.[k] === undefined) {
        warn('W_PERFIL_FALTA', `El perfil "${p.id}" no declara "${k}"; se usara 0.`, p.id)
      }
    }
  }

  // ------------------------------------------------------- 4. compilacion
  const compiled = new Map<string, (v: Float64Array) => number>()
  const tryCompile = (id: string, formula: string, kind: string) => {
    try {
      compiled.set(id, compileFormula(formula, varIndex))
      return true
    } catch (e) {
      err('E_FORMULA', e instanceof FormulaError ? e.message : String(e), `${kind} "${id}"`)
      return false
    }
  }
  for (const d of derived) tryCompile(d.id, d.formula, 'derivado')
  for (const o of t.objectives) tryCompile(o.id, o.formula, 'objetivo')

  // La calculadora tiene su propio espacio de variables: campos y salidas
  // anteriores. Comprobar el orden evita que una salida lea un valor que aun
  // no existe.
  if (t.damageCalculator) {
    const calculatorIndex = new Map<string, number>()
    for (const field of t.damageCalculator.fields) {
      if (calculatorIndex.has(field.id)) err('E_CALC_ID', `El id "${field.id}" esta repetido en la calculadora.`, field.id)
      calculatorIndex.set(field.id, calculatorIndex.size)
    }
    t.damageCalculator.outputs.forEach((output, index) => {
      if (calculatorIndex.has(output.id)) {
        err('E_CALC_ID', `El id "${output.id}" esta repetido en la calculadora.`, output.id)
        return
      }
      try {
        compileFormula(output.formula, calculatorIndex)
      } catch (e) {
        err('E_CALC_FORMULA', e instanceof FormulaError ? e.message : String(e), `salida "${output.id}"`)
      }
      calculatorIndex.set(output.id, t.damageCalculator!.fields.length + index)
    })
  }

  // Identificadores que no son variables conocidas. Las formulas que no se
  // pudieron analizar ya tienen su E_FORMULA; no se repite el error.
  for (const { id, formula, kind } of [
    ...derived.map((d) => ({ id: d.id, formula: d.formula, kind: 'derivado' })),
    ...t.objectives.map((o) => ({ id: o.id, formula: o.formula, kind: 'objetivo' })),
  ]) {
    let vars: string[] = []
    try { vars = formulaVariables(formula) } catch { continue }
    for (const v of vars) {
      if (!varIndex.has(v)) {
        err('E_VAR', v.startsWith('skill_')
          ? `Usa "${v}", pero no hay ninguna habilidad con id "${v.slice(6)}".`
          : `Usa "${v}", que no es una estadistica, ni base_*, ni un derivado, ni una habilidad (skill_*), ni una funcion.`, `${kind} "${id}"`)
      }
    }
  }

  // Un nodo sin efectos que ninguna formula menciona no hace nada.
  if (!arboles.errors.length && t.skillTrees?.length) {
    const usadas = new Set<string>()
    for (const f of [...derived.map((d) => d.formula), ...t.objectives.map((o) => o.formula)]) {
      try { for (const v of formulaVariables(f)) usadas.add(v) } catch { /* ya informado */ }
    }
    // Es normal en juegos reales (un hechizo de control no cambia estadisticas),
    // asi que va como informacion agrupada, no como un aviso por nodo.
    const sinEfecto = t.skillTrees.flatMap((tree) => tree.nodes)
      .filter((n) => Object.keys(n.effects ?? {}).length === 0 && !usadas.has(`skill_${n.id}`))
    if (sinEfecto.length > 0) {
      info('I_HABILIDAD_SIN_EFECTO', `${sinEfecto.length} habilidad(es) no cambian estadisticas ni las usa ninguna formula, asi que no afectan al calculo: ${sinEfecto.slice(0, 5).map((n) => n.name).join(', ')}${sinEfecto.length > 5 ? '…' : ''}.`)
    }
  }

  // ------------------------------- 4b. modos, presupuestos y requisitos
  for (const st of t.stats) {
    if (st.aggregate !== undefined && st.aggregate !== 'sum' && st.aggregate !== 'multiply') {
      err('E_AGREGADO', `aggregate debe ser "sum" o "multiply", no "${st.aggregate}".`, st.id)
    }
  }
  const mulStats = new Set(t.stats.filter((x) => x.aggregate === 'multiply').map((x) => x.id))
  if (t.requirementsFrom !== undefined && t.requirementsFrom !== 'base' && t.requirementsFrom !== 'final') {
    err('E_REQUISITOS_MODO', `requirementsFrom debe ser "base" o "final", no "${t.requirementsFrom}".`)
  }
  for (const s of sets) {
    for (const tier of s.tiers ?? []) {
      for (const [k, v] of Object.entries(tier.effects ?? {})) {
        if (mulStats.has(k) && v <= -100) {
          warn('W_MULTIPLICA_NEGATIVO', `Otorga ${v}% a "${k}", que acumula multiplicando: el factor queda en cero o negativo y el motor no puede acotarlo bien.`, s.id)
        }
      }
    }
  }
  if (mulStats.size > 0) {
    info('I_MULTIPLICA', `Acumulan multiplicando: ${[...mulStats].join(', ')}. En las formulas llegan ya como multiplicador (1,69), no como porcentaje.`)
  }
  for (const b of t.budgets ?? []) {
    if (!statIds.has(b.statId)) {
      err('E_PRESUPUESTO', `El presupuesto apunta a "${b.statId}", que no es una estadistica declarada.`)
    } else if (mulStats.has(b.statId)) {
      warn('W_PRESUPUESTO_MUL', `"${b.statId}" acumula multiplicando; un presupuesto sobre ella se compara contra el multiplicador, no contra una suma.`, b.statId)
    }
    if (!(b.max > 0)) warn('W_PRESUPUESTO_CERO', `El presupuesto de "${b.statId}" es ${b.max}.`, b.statId)
    if (!t.constrainableStats.includes(b.statId)) {
      info('I_PRESUPUESTO_UI', `"${b.statId}" tiene presupuesto pero no esta en constrainableStats, asi que la interfaz no deja ajustarlo.`, b.statId)
    }
  }

  // ------------------------------------------------------ 5. conjuntos
  for (const s of sets) {
    if (!Array.isArray(s.tiers) || s.tiers.length === 0) {
      warn('W_SET_VACIO', `El conjunto "${s.name ?? s.id}" no otorga ningun bono.`, s.id)
      continue
    }
    let prev = 0
    for (const tier of s.tiers) {
      if (tier.pieces > t.slots.length) {
        err('E_SET_PIEZAS', `Pide ${tier.pieces} piezas pero el juego solo tiene ${t.slots.length} ranuras.`, s.id)
      }
      if (tier.pieces <= prev) {
        warn('W_SET_ORDEN', `Los escalones de "${s.name ?? s.id}" no van de menos a mas piezas.`, s.id)
      }
      prev = tier.pieces
      for (const k of Object.keys(tier.effects ?? {})) {
        if (!statIds.has(k)) err('E_SET_STAT', `Otorga "${k}", que no es una estadistica declarada.`, s.id)
      }
    }
  }

  // ------------------------------------------- 5b. modificadores de item
  /*
   * Modificadores (encantamientos, prefijos, runas, gemas).
   *
   * Es una extensión opcional: si la plantilla no la declara, no se revisa nada
   * y el resultado es el de siempre. Los chequeos cubren lo que rompe en
   * silencio: una estadística inexistente, un pool que apunta a un modificador
   * que no existe, un ítem con un modificador desconocido, un rango fuera de
   * límite o dos modificadores del mismo grupo exclusivo en la misma pieza.
   */
  type RawCatalogEntry = { key?: string; modifierSlots?: number; modifierPools?: string[] }
  const rawExtensions = (t.extensions ?? {}) as Record<string, unknown>
  const rawInventory = rawExtensions.inventory as
    | { catalog?: { entries?: unknown } }
    | undefined
  const catalogEntries: RawCatalogEntry[] = Array.isArray(rawInventory?.catalog?.entries)
    ? (rawInventory?.catalog?.entries as RawCatalogEntry[])
    : []

  const modifiers = modifierPointer(t)
  if (!modifiers && rawExtensions.modifiers !== undefined) {
    err(
      'E_MODIFICADOR_FORMA',
      'extensions.modifiers esta declarado pero no cumple el contrato: revisa definitions, maxRank, pools y slots.',
    )
  }
  if (modifiers) {
    const defs = modifiers.definitions
    const defById = new Map<string, ModifierDef>()
    for (const def of defs) {
      if (defById.has(def.id)) {
        err('E_MODIFICADOR_ID', `El modificador "${def.id}" esta repetido.`, def.id)
        continue
      }
      defById.set(def.id, def)
    }

    for (const def of defs) {
      if (!Number.isInteger(def.maxRank) || def.maxRank < 1) {
        err('E_MODIFICADOR_RANGO', `El modificador "${def.id}" debe tener maxRank entero y >= 1.`, def.id)
      }

      const effects = Object.entries(def.effectsPerRank ?? {})
      if (effects.length === 0) {
        info('I_MODIFICADOR_VACIO', `El modificador "${def.name}" no mueve ninguna estadistica; solo sirve como etiqueta.`, def.id)
      }
      for (const [stat, value] of effects) {
        if (!statIds.has(stat)) {
          err('E_MODIFICADOR_STAT', `El modificador "${def.id}" aporta a "${stat}", que no es una estadistica declarada.`, def.id)
        } else if (mulStats.has(stat) && value <= -100) {
          warn('W_MULTIPLICA_NEGATIVO', `El modificador "${def.id}" da ${value}% a "${stat}", que acumula multiplicando: el factor queda en cero o negativo.`, def.id)
        }
      }

      if (def.cost !== undefined && !statIds.has(def.cost)) {
        err('E_MODIFICADOR_COSTO', `El coste de "${def.id}" apunta a "${def.cost}", que no es una estadistica declarada.`, def.id)
      }
      for (const key of Object.keys(def.requires ?? {})) {
        if (!statIds.has(key) && !(key in (profile.base ?? {}))) {
          err('E_MODIFICADOR_REQUISITO', `El modificador "${def.id}" exige "${key}", que no es una estadistica ni una clave del perfil base.`, def.id)
        }
      }
    }

    const poolIds = new Set(Object.keys(modifiers.pools))
    for (const [pool, ids] of Object.entries(modifiers.pools)) {
      if (ids.length === 0) warn('W_MODIFICADOR_POOL_VACIO', `El pool "${pool}" esta vacio.`, pool)
      const seen = new Set<string>()
      for (const id of ids) {
        if (!defById.has(id)) err('E_MODIFICADOR_POOL', `El pool "${pool}" referencia "${id}", que no existe.`, pool)
        else if (seen.has(id)) warn('W_MODIFICADOR_POOL_DUP', `El pool "${pool}" repite "${id}".`, pool)
        seen.add(id)
      }
    }

    const groupCount = new Map<string, number>()
    for (const def of defs) {
      if (def.exclusiveGroup) groupCount.set(def.exclusiveGroup, (groupCount.get(def.exclusiveGroup) ?? 0) + 1)
    }
    for (const [group, count] of groupCount) {
      if (count < 2) {
        info('I_MODIFICADOR_GRUPO_SOLO', `El grupo exclusivo "${group}" tiene un solo modificador, asi que no excluye nada.`, group)
      }
    }

    for (const [slotId, defaults] of Object.entries(modifiers.slots)) {
      for (const pool of defaults.pools) {
        if (!poolIds.has(pool)) {
          err('E_MODIFICADOR_ENTRADA_POOL', `La ranura "${slotId}" usa el pool "${pool}", que no existe.`, slotId)
        }
      }
    }

    for (const entry of catalogEntries) {
      const slots = entry.modifierSlots
      if (slots !== undefined && (!Number.isInteger(slots) || slots < 0)) {
        err('E_MODIFICADOR_SLOTS', `La entrada "${entry.key ?? '?'}" tiene modifierSlots invalido (${slots}).`, entry.key)
      }
      for (const pool of entry.modifierPools ?? []) {
        if (!poolIds.has(pool)) {
          err('E_MODIFICADOR_ENTRADA_POOL', `La entrada "${entry.key ?? '?'}" usa el pool "${pool}", que no existe.`, entry.key)
        }
      }
      if (slots && slots > 0) {
        const allowed = new Set<string>()
        for (const pool of entry.modifierPools ?? []) {
          for (const id of modifiers.pools[pool] ?? []) allowed.add(id)
        }
        if (allowed.size === 0) {
          warn('W_MODIFICADOR_ENTRADA_VACIA', `La entrada "${entry.key ?? '?'}" acepta modificadores pero no declara un pool con modificadores.`, entry.key)
        }
      }
    }

    const entryByKey = new Map<string, RawCatalogEntry>()
    for (const entry of catalogEntries) {
      if (typeof entry.key === 'string') entryByKey.set(entry.key, entry)
    }

    for (const item of items ?? []) {
      const applied = item.modifiers ?? []
      if (applied.length === 0) continue

      const groups = new Map<string, string>()
      for (const modifier of applied) {
        const def = defById.get(modifier.id)
        if (!def) {
          err('E_MODIFICADOR_DESCONOCIDO', `La pieza "${item.name}" lleva el modificador "${modifier.id}", que la plantilla no define.`, item.id)
          continue
        }
        if (!Number.isInteger(modifier.rank) || modifier.rank < 1 || modifier.rank > def.maxRank) {
          err('E_MODIFICADOR_RANGO_ITEM', `La pieza "${item.name}" lleva "${modifier.id}" en rango ${modifier.rank}; el maximo es ${def.maxRank}.`, item.id)
        }
        if (def.exclusiveGroup) {
          const other = groups.get(def.exclusiveGroup)
          if (other) {
            err('E_MODIFICADOR_EXCLUSIVO', `La pieza "${item.name}" lleva "${other}" y "${modifier.id}", del mismo grupo exclusivo "${def.exclusiveGroup}".`, item.id)
          } else {
            groups.set(def.exclusiveGroup, modifier.id)
          }
        }
      }

      const entry = item.key ? entryByKey.get(item.key) : undefined
      if (entry?.modifierSlots !== undefined && applied.length > entry.modifierSlots) {
        err('E_MODIFICADOR_SLOTS_ITEM', `La pieza "${item.name}" lleva ${applied.length} modificadores; su entrada admite ${entry.modifierSlots}.`, item.id)
      }
    }
  } else if ((items ?? []).some((item) => (item.modifiers ?? []).length > 0)) {
    warn('W_MODIFICADOR_SIN_DECLARACION', 'Hay piezas con modificadores, pero la plantilla no declara extensions.modifiers: se ignoran.')
  }

  // ------------------------------------------------ 5c. efectos temporales
  /*
   * Efectos (pociones, buffs, auras).
   *
   * Misma forma que los modificadores: extension opcional, validacion perezosa
   * y nada se revisa si la plantilla no la declara. Lo que se cubre aqui es lo
   * que rompe en silencio: una estadistica inexistente, un `contextValue` que
   * ninguna formula puede leer, un grupo exclusivo que no excluye y una
   * inmunidad que apunta a la nada.
   *
   * El `contextValue` es el caso grave: las formulas compilan contra las claves
   * declaradas en `template.context`, asi que un efecto que escriba una clave
   * nueva no cambia un numero, rompe TODAS las formulas que la mencionen. Se
   * acepta si la clave esta en `template.context` o si el propio mecanismo la
   * declara en `declares`, que FG5 fusiona antes de calcular los derivados.
   */
  const effects = effectPointer(t)
  if (!effects && rawExtensions.effects !== undefined) {
    err(
      'E_EFECTO_FORMA',
      'extensions.effects esta declarado pero no cumple el contrato: revisa definitions, maxLevel y perLevel.',
    )
  }
  if (effects) {
    const defById = new Map<string, EffectDef>()
    for (const def of effects.definitions) {
      if (defById.has(def.id)) {
        err('E_EFECTO_ID', `El efecto "${def.id}" esta repetido.`, def.id)
        continue
      }
      defById.set(def.id, def)
    }

    /** Claves que las formulas pueden leer: contexto declarado + `declares`. */
    const readableContext = new Set([
      ...Object.keys(t.context?.values ?? {}),
      ...Object.keys(t.context?.conditionals ?? {}),
    ])
    const condNames = new Set(Object.keys(t.context?.conditionals ?? {}))
    for (const def of effects.definitions) {
      for (const declared of def.declares ?? []) readableContext.add(declared.id)
    }

    for (const def of effects.definitions) {
      if (def.perLevel.length === 0) {
        info('I_EFECTO_VACIO', `El efecto "${def.name}" no mueve ninguna estadistica ni valor; solo sirve como etiqueta.`, def.id)
      }

      for (const row of def.perLevel) {
        const writesStat = row.stat !== undefined
        const writesContext = row.contextValue !== undefined
        if (writesStat === writesContext) {
          err('E_EFECTO_DESTINO', `El efecto "${def.id}" tiene una fila perLevel sin destino o con dos (stat y contextValue): pon exactamente uno.`, def.id)
          continue
        }
        if (writesStat) {
          if (!statIds.has(row.stat!)) {
            err('E_EFECTO_STAT', `El efecto "${def.id}" aporta a "${row.stat}", que no es una estadistica declarada.`, def.id)
          } else if (mulStats.has(row.stat!) && row.perLevel < 0) {
            warn('W_MULTIPLICA_NEGATIVO', `El efecto "${def.id}" baja "${row.stat}" con perLevel negativo, y esa estadistica acumula multiplicando: el factor puede quedar en cero o negativo.`, def.id)
          }
        } else if (!readableContext.has(row.contextValue!)) {
          err('E_EFECTO_CONTEXTO', `El efecto "${def.id}" escribe el contexto "${row.contextValue}", que ni template.context ni ningun declares exponen. Las formulas no podrian leerlo.`, def.id)
        } else if (condNames.has(row.contextValue!)) {
          warn('W_EFECTO_CONDICIONAL', `El efecto "${def.id}" escribe "${row.contextValue}", que es un condicional (0/1). Un valor distinto de 0 o 1 no tiene sentido para un interruptor.`, def.id)
        }
      }

      for (const declared of def.declares ?? []) {
        const inTemplate = Object.keys(rawTemplate.context?.values ?? {}).includes(declared.id)
        if (inTemplate) {
          warn('W_EFECTO_DECLARA_DUP', `El efecto "${def.id}" declara "${declared.id}", que template.context ya declara. El valor del efecto lo sobreescribiria.`, def.id)
        }
      }

      for (const immunity of def.immunityFrom ?? []) {
        if (!defById.has(immunity) && !effects.definitions.some((d) => d.id === immunity)) {
          err('E_EFECTO_INMUNIDAD', `El efecto "${def.id}" anula "${immunity}", que no esta declarado.`, def.id)
        }
      }
    }

    const groups = new Map<string, number>()
    for (const def of effects.definitions) {
      if (def.exclusiveGroup) groups.set(def.exclusiveGroup, (groups.get(def.exclusiveGroup) ?? 0) + 1)
    }
    for (const [group, count] of groups) {
      if (count < 2) {
        info('I_EFECTO_GRUPO_SOLO', `El grupo exclusivo "${group}" tiene un solo efecto, asi que no excluye nada.`, group)
      }
    }

    /**
     * La unica seleccion que el validador conoce es la de las autopruebas: son
     * parte de la plantilla. La de un guardado del jugador se tolera en el
     * motor, pero aqui se rechaza porque una autoprueba con una eleccion
     * invalida es una prueba mal escrita, no un dato viejo.
     */
    for (const test of t.selfTests ?? []) {
      for (const issue of checkEffectSelection(effects, test.effects)) {
        const code = issue.code === 'E_EFECTO_SIN_DECLARACION' ? 'E_EFECTO_SIN_DECLARACION' : issue.code
        err(code, `Autoprueba "${test.name}": ${issue.message}`, test.name)
      }
    }
  } else if ((t.selfTests ?? []).some((test) => (test.effects ?? []).length > 0)) {
    err('E_EFECTO_SIN_DECLARACION', 'Hay autopruebas con efectos, pero la plantilla no declara extensions.effects.')
  }

  // ------------------------------------- 6. sanidad numerica y monotonia
  const objectiveFns = t.objectives.filter((o) => compiled.has(o.id))
  const derivedOk = derived.every((d) => compiled.has(d.id))
  let monotonicOk = 0

  if (derivedOk && objectiveFns.length > 0) {
    const vars = new Float64Array(total)
    for (let i = 0; i < S; i++) vars[S + i] = profile.base?.[t.stats[i].id] ?? 0
    extraKeys.forEach((k, i) => { vars[2 * S + derived.length + i] = profile.base?.[k] ?? 0 })
    /**
     * El contexto se valida con sus valores POR DEFECTO: es la unica opcion
     * reproducible, porque la plantilla se valida sin saber que enemigo elegira
     * el jugador. Los demas valores los cubre `selfTests`, que si declara el
     * contexto con el que se ejecutan.
     */
    const defaults = contextDefaults(t.context)
    contextNames.forEach((name, j) => { vars[contextStart + j] = defaults[name] ?? 0 })

    const evalObj = (o: string, x: Float64Array): number => {
      for (let i = 0; i < S; i++) vars[i] = x[i]
      for (let i = 0; i < derived.length; i++) vars[2 * S + i] = compiled.get(derived[i].id)!(vars)
      return compiled.get(o)!(vars)
    }

    // Misma prueba que corre el optimizador, aqui sobre una caja generica
    // (0..200 por estadistica) porque la plantilla se valida sin inventario.
    const lo = new Float64Array(S)
    const hi = new Float64Array(S).fill(200)

    for (const o of objectiveFns) {
      const bad = findMonotonicViolation((x) => evalObj(o.id, x), lo, hi, 1500)
      if (bad === 'nan') {
        err('E_NAN', 'Produce NaN o infinito con valores normales. Suele ser una division por cero.', `objetivo "${o.id}"`)
      } else if (bad !== null) {
        const stat = t.stats[bad].id
        if (o.monotonic === true) {
          warn('W_MONOTONIA', `Esta declarado como monotonic: true pero BAJA cuando sube "${stat}". El optimizador no se fia de la declaracion (analiza la formula) y el resultado sigue siendo exacto, pero conviene declararlo monotonic: false.`, `objetivo "${o.id}"`)
        } else {
          info('I_NO_MONOTONO', `No es monotono (baja con "${stat}"). El optimizador lo tiene en cuenta: si cada estadistica tiene una direccion fija (sube o baja) usa la cota rapida, y si alguna "depende" acota por intervalos. En los dos casos el optimo se demuestra.`, `objetivo "${o.id}"`)
        }
      } else {
        monotonicOk++
        if (o.monotonic === false) {
          info('I_MONOTONO', 'Parece monotono. Si lo declaras monotonic: true, el optimizador podra usar la cota rapida.', `objetivo "${o.id}"`)
        }
      }
    }
  }

  // ------------------------------------------------ 7. cobertura de items
  let searchSpace: number | undefined
  if (items && items.length > 0) {
    searchSpace = 1
    const fits = (i: Item, slotId: string) => i.slot === slotId || (i.slots ?? []).includes(slotId)
    for (const slot of t.slots) {
      const n = items.filter((i) => fits(i, slot.id)).length + (slot.optional ? 1 : 0)
      if (n === 0) err('E_RANURA_VACIA', `Ninguna pieza del inventario ocupa la ranura "${slot.name}" y no es opcional.`, slot.id)
      searchSpace *= Math.max(n, 1)
    }
    const slotIdSet = new Set(t.slots.map((s) => s.id))
    const badSlots = new Set<string>()
    for (const it of items) for (const sl of [it.slot, ...(it.slots ?? [])]) if (!slotIdSet.has(sl)) badSlots.add(sl)
    if (badSlots.size > 0) {
      warn('W_RANURA_DESCONOCIDA', `Hay piezas que apuntan a ranuras que la plantilla no declara (se ignoran esas ranuras): ${[...badSlots].slice(0, 6).join(', ')}`)
    }
    const negMul = items.filter((it) => Object.entries(it.stats).some(([k, v]) => mulStats.has(k) && v <= -100)).length
    if (negMul > 0) {
      warn('W_MULTIPLICA_NEGATIVO', `${negMul} pieza(s) dan -100% o menos a una estadistica que acumula multiplicando: el factor queda en cero o negativo y el motor no puede acotarlo bien.`)
    }
    const unknownStats = new Set<string>()
    const unknownSets = new Set<string>()
    const unknownReqs = new Set<string>()
    const groupSlots = new Map<string, Set<string>>()
    let unmeetable = 0
    const techos = new Map(tv.baseProfiles.map((p) => [p.id, maxReachable(t, p)]))
    const techo = (p: { id: string }, k: string) => techos.get(p.id)?.[k] ?? -Infinity
    const baseKeys = new Set([...Object.keys(profile.base ?? {}), ...statIds])
    for (const it of items) {
      for (const k of Object.keys(it.stats)) if (!statIds.has(k)) unknownStats.add(k)
      if (it.setId && !sets.some((s) => s.id === it.setId)) unknownSets.add(it.setId)
      for (const [k, need] of Object.entries(it.requires ?? {})) {
        if (!baseKeys.has(k)) unknownReqs.add(k)
        // Contra la build final, el equipo puede cubrir lo que la base no alcanza.
        else if (t.requirementsFrom === 'final' && statIds.has(k)) continue
        // Con niveles cuenta lo que el perfil puede alcanzar subiendo, no solo lo que tiene hoy.
        else if (tv.baseProfiles.every((p) => Math.max(p.base?.[k] ?? 0, techo(p, k)) < need)) unmeetable++
      }
      if (it.exclusiveGroup) {
        const g = groupSlots.get(it.exclusiveGroup) ?? new Set<string>()
        g.add(it.slot); groupSlots.set(it.exclusiveGroup, g)
      }
    }
    if (unknownReqs.size > 0) {
      err('E_REQUISITO', `Hay piezas que exigen "${[...unknownReqs].slice(0, 5).join(', ')}", que ningun perfil declara. Esas piezas nunca se podran equipar.`)
    }
    if (unmeetable > 0) {
      warn('W_REQUISITO_IMPOSIBLE', `${unmeetable} requisito(s) que NINGUN perfil de la plantilla alcanza${t.leveling ? ' ni subiendo al nivel máximo' : ''}. Esas piezas son inalcanzables para todos.`)
    }
    const solitarios = [...groupSlots.entries()].filter(([, sl]) => sl.size < 2).length
    if (solitarios > 0) {
      info('I_GRUPO_SOLO', `${solitarios} grupo(s) de exclusion solo aparecen en una ranura, asi que no impiden nada. La exclusion sirve cuando varias ranuras comparten inventario.`)
    }
    if (unknownStats.size > 0) {
      warn('W_STAT_DESCONOCIDA', `El inventario trae estadisticas que la plantilla no declara y que se ignoran: ${[...unknownStats].slice(0, 8).join(', ')}${unknownStats.size > 8 ? '…' : ''}`)
    }
    if (unknownSets.size > 0) {
      warn('W_SET_DESCONOCIDO', `Hay conjuntos en el inventario sin definir en la plantilla (no daran bono): ${[...unknownSets].slice(0, 6).join(', ')}${unknownSets.size > 6 ? '…' : ''}`)
    }
    if (searchSpace > 1e14) {
      warn('W_ESPACIO', `El espacio de busqueda es de ~${searchSpace.toExponential(1)} combinaciones. Puede que no de tiempo a demostrar el optimo.`)
    }
  }

  // ---------------------------------------------------- 8. autopruebas
  const tests: SelfTest[] = t.selfTests ?? []
  if (tests.length === 0 && !issues.some((i) => i.severity === 'error')) {
    warn('W_SIN_PRUEBAS', 'La plantilla no trae autopruebas. En un catalogo comunitario, una plantilla sin pruebas no deberia poder publicarse: es la unica forma automatica de distinguir una plantilla correcta de una que devuelve numeros equivocados con total confianza.')
  }
  for (const test of tests) {
    if (!listosParaProbar) {
      selfTests.push({
        name: test.name,
        passed: false,
        detail: 'No se ejecuto: faltan las estadisticas base de los perfiles (ver W_SIN_DATOS).',
      })
      continue
    }
    try {
      if (test.skills) {
        const malas = checkSelection(t, test.skills)
        if (malas.length) { selfTests.push({ name: test.name, passed: false, detail: `Habilidades invalidas: ${malas[0].message}` }); continue }
      }
      const r = solve({
        template: { ...hidratada, derived },
        items: test.items,
        profileId: test.profileId,
        objectiveId: test.objectiveId,
        constraints: [],
        topN: 1,
        skills: test.skills,
        ...(test.context ? { context: test.context } : {}),
        ...(test.effects ? { effects: test.effects } : {}),
      }, { deadlineMs: 4000 })
      if (r.builds.length === 0) {
        selfTests.push({ name: test.name, passed: false, detail: 'No devolvio ninguna build.' })
        continue
      }
      const b = r.builds[0]
      const tol = test.tolerance ?? 0.01
      const fails: string[] = []
      if (test.expectScore !== undefined && Math.abs(b.score - test.expectScore) > tol) {
        fails.push(`puntaje ${b.score.toFixed(4)} ≠ ${test.expectScore}`)
      }
      for (const [k, v] of Object.entries(test.expectStats ?? {})) {
        const got = b.finalStats[k]
        if (got === undefined || Math.abs(got - v) > tol) fails.push(`${k} ${got?.toFixed(2) ?? 'n/a'} ≠ ${v}`)
      }
      selfTests.push({
        name: test.name,
        passed: fails.length === 0,
        detail: fails.length === 0 ? 'correcto' : fails.join(' · '),
      })
    } catch (e) {
      selfTests.push({ name: test.name, passed: false, detail: (e as Error).message })
    }
  }
  const failed = selfTests.filter((s) => !s.passed).length
  if (failed > 0) err('E_PRUEBAS', `${failed} de ${selfTests.length} autopruebas fallan.`)

  return {
    ok: !issues.some((i) => i.severity === 'error'),
    issues,
    selfTests,
    summary: {
      stats: t.stats.length, slots: t.slots.length, sets: sets.length,
      objectives: t.objectives.length, monotonicOk, profiles: t.baseProfiles.length,
      searchSpace,
    },
  }
}
