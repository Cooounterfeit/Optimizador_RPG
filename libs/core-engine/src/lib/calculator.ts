/**
 * Evaluador generico de calculadoras de juego.
 *
 * La definicion viene de `template.damageCalculator`: campos, limites y
 * formulas. El motor no conoce ataque, critico ni defensa; solo compila las
 * expresiones declaradas y las evalua en orden.
 */

import type { DamageCalculator } from '@zenith/shared-types'

import { compileFormula, FormulaError } from './formula.js'

export interface CalculatorValue {
  id: string
  label: string
  value: number
  unit?: string
  decimals?: number
}

export interface CalculatorResult {
  outputs: CalculatorValue[]
}

const checkNumber = (value: number, id: string): number => {
  if (!Number.isFinite(value)) {
    throw new FormulaError(`El campo "${id}" no es un numero valido.`, id)
  }
  return value
}

/** Ajusta un valor a los limites declarados por el campo. */
export function clampCalculatorValue(
  value: number,
  min: number | undefined,
  max: number | undefined,
): number {
  let result = value
  if (min !== undefined) result = Math.max(min, result)
  if (max !== undefined) result = Math.min(max, result)
  return result
}

/**
 * Evalua una calculadora con los valores del usuario.
 *
 * Los campos ausentes usan su `default` o cero. Las salidas se compilan una a
 * una contra los campos y las salidas anteriores, asi una referencia hacia
 * adelante falla en vez de leer un valor viejo.
 *
 * `context` expone el contexto como `ctx_<id>` y `cond_<id>`, igual que el
 * motor. **Las claves llegan ya con su prefijo**, tal como las produce
 * `contextDefaults` o `SolveStats.context`: quien llama sabe si una clave es un
 * valor o un condicional, y adivinarlo aqui convertiria una formula correcta en
 * "variable desconocida". Una clave sin prefijo se toma como `ctx_`, que es el
 * caso mayoritario, pero pasar el prefijo es lo que no deja dudas.
 *
 * Sin esto el autor tendria que escribir la defensa del enemigo dos veces —una
 * en el formulario y otra en el contexto— y la calculadora y el optimizador
 * podrian dar numeros distintos para la misma build sin que nadie lo notara.
 *
 * Lo que NO expone son las variables del motor (`atk`, `base_atk`): esas
 * describen UNA build concreta y este evaluador no conoce ninguna. Una
 * calculadora de dano es una formula suelta, y mezclar los dos espacios haria
 * que el mismo nombre significara cosas distintas en cada sitio.
 */
export function evaluateCalculator(
  definition: DamageCalculator,
  input: Readonly<Record<string, number>> = {},
  context: Readonly<Record<string, number>> = {},
): CalculatorResult {
  const contextEntries = Object.entries(context)
  const variables = new Float64Array(
    definition.fields.length + definition.outputs.length + contextEntries.length,
  )
  const indexes = new Map<string, number>()

  definition.fields.forEach((field, index) => {
    if (indexes.has(field.id)) {
      throw new FormulaError(`El campo "${field.id}" esta repetido.`, field.id)
    }

    const raw = input[field.id] ?? field.default ?? 0
    const value = clampCalculatorValue(checkNumber(raw, field.id), field.min, field.max)
    variables[index] = value
    indexes.set(field.id, index)
  })

  /**
   * El contexto entra DESPUES de los campos y antes de las salidas. Un campo y
   * una clave de contexto con el mismo nombre no colisionan: uno es `enemyDef`
   * y el otro `ctx_enemyDef`.
   */
  const contextBase = definition.fields.length + definition.outputs.length
  contextEntries.forEach(([key, value], offset) => {
    const name = key.startsWith('ctx_') || key.startsWith('cond_') ? key : `ctx_${key}`
    variables[contextBase + offset] = value
    indexes.set(name, contextBase + offset)
  })

  const outputs = definition.outputs.map((output, offset) => {
    if (indexes.has(output.id)) {
      throw new FormulaError(`El id "${output.id}" esta repetido en la calculadora.`, output.id)
    }

    const formula = compileFormula(output.formula, indexes)
    const value = formula(variables)
    if (!Number.isFinite(value)) {
      throw new FormulaError(`La salida "${output.id}" no produjo un numero valido.`, output.formula)
    }

    const index = definition.fields.length + offset
    variables[index] = value
    indexes.set(output.id, index)

    return {
      id: output.id,
      label: output.label,
      value,
      unit: output.unit,
      decimals: output.decimals,
    }
  })

  return { outputs }
}
