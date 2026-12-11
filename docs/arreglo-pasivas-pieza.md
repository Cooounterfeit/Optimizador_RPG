# Arreglo propuesto: las pasivas de la pieza no entran en la hoja de la búsqueda

Fecha: 2026-12-08. Revisado leyendo el código, cuarta vez.

## Lo que está comprobado

Hay **dos** bucles que acumulan `totals` desde las piezas, y **los dos** suman `stats` y
conjuntos pero **ninguno** recorre `passives`:

| Sitio | Qué suma | ¿Passives? |
|---|---|---|
| `optimizer.ts:2461` (hoja de la búsqueda) | `it.stats` + sets | **no** |
| `optimizer.ts:1982` (`materializar`) | `it.stats` + sets | **no** |

En la hoja de la búsqueda (`:2457-2479`) tampoco se suman las pasivas del personaje
(`efectosDeclarados`); esas las mete `evaluateFull` (`:612`) al calcular, y las deshace al final
(`:617`).

**Medido**, con Alhaitham y Wolf-Fang:

```
CON pasiva de Wolf-Fang   score = 10315,14
SIN pasiva de Wolf-Fang   score =  9300,12
ratio = 1,109
correcto seria 91,4/75,4 = 1,212
```

La pasiva **entra a medias**: 1,109 no es ni el 1,212 correcto ni el 1,0 de no entrar. Eso cuadra
con que el candidato **sí** la lleve (`:1588`, que alimenta los ejes y las cotas) pero la **hoja**
la pierda al reconstruir `totals`.

## El cambio

Un solo helper, usado en los dos bucles, para que no puedan volver a divergir:

```ts
/**
 * Suma una pieza a `totals`: sus stats y sus pasivas activas.
 *
 * Las pasivas van aqui y no aparte porque el motor solo conoce una forma de sumar. Se
 * respeta `cond` (interruptor) y `porCarga` (contador 0..N) igual que en el vector del
 * candidato, para que la hoja y el candidato no puedan dar numeros distintos.
 */
function addItem(it: Item, totals: Float64Array, ctx: Record<string, number>): void {
  for (const [k, v] of Object.entries(it.stats)) {
    const i = statIndex.get(k)
    if (i === undefined) continue
    if (mode[i] === MUL) totals[i] *= 1 + v / 100
    else totals[i] += v
  }
  for (const p of it.passives ?? []) {
    const declarado = p.cond ? (ctx[`cond_${p.cond}`] ?? ctx[`ctx_${p.cond}`]) : undefined
    let mult = 1
    if (p.cond) {
      if (declarado === undefined) mult = 1      // sin condicional declarado: cuenta una vez
      else if (p.porCarga) mult = Math.max(0, declarado)
      else if (declarado < 0.5) continue
    }
    if (mult === 0) continue
    const i = statIndex.get(p.statId)
    if (i === undefined) continue
    if (mode[i] === MUL) totals[i] *= 1 + (p.value * mult) / 100
    else totals[i] += p.value * mult
  }
}
```

Y en los dos sitios, sustituir el bucle de stats por `addItem(it, totals, contexto)`.

**Tamaño:** ~25 líneas de helper + 2 sustituciones. Sin tocar el contrato ni la plantilla.

## ¿Es genérico? Cómo afecta a otros juegos

La pregunta de fondo: ¿esto sirve para Minecraft, Terraria, WoW o Bloons TD 6?

**Sí, y el mecanismo ya existe.** Una "pasiva de pieza" es exactamente lo que en otros juegos es:

| Juego | Equivalente | ¿Encaja? |
|---|---|---|
| **Minecraft** | Encantamiento del objeto (Filo V = +dmg) | **Sí**: es un bono del ítem, condicionado al ítem |
| **Terraria** | Modificador del arma (Legendary, Unreal) | **Sí**: bono intrínseco del ítem |
| **WoW** | Proc de arma / efecto de trinket | **Sí** si es estático; los procs con tiempo son clase B |
| **BTD6** | No aplica igual: no hay "piezas" | Neutral: sin piezas, el bucle no se ejecuta |
| **Genshin** | Pasiva de arma (Wolf-Fang) | **Sí** |

Lo importante: **no se añade nada específico de Genshin**. `passives` ya es un campo genérico del
contrato (`Item.passives: {statId, value, cond?, porCarga?}[]`), y `statId` es texto libre que la
plantilla declara. Un juego sin piezas no entra al bucle; un juego con pasivas ya puede declararlas
y **hoy se calculan mal para todos**.

Es decir: **el defecto no es de Genshin, es del motor genérico.** Cualquier plantilla que use
`passives` está afectada. Arreglarlo beneficia a todos los juegos futuros, no a uno.

## Riesgo del cambio

- **Afecta a 145 de 253 armas** de la plantilla actual: builds con arma de pasiva cambiarán de
  número. Eso es el objetivo, pero hay que avisar.
- **Los rankings pueden cambiar**, porque el score cambia. Es la corrección, no un efecto
  colateral.
- Necesita **test de paridad con un personaje de arma de pasiva**, que hoy no existe. Sin él, el
  próximo refactor lo vuelve a romper.

## Por qué no lo hago sin aprobación

Es `libs/core-engine`. El plan lo exige. Y con este historial —cuatro diagnósticos, tres
equivocados— prefiero que el cambio lo revise alguien más antes de aplicarlo.
