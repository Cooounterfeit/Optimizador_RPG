# Revisión independiente: qué se confirmó y qué se refutó

Fecha: 2026-12-08. Cinco diagnósticos sobre el mismo bug, cuatro equivocados. Este documento
recoge lo que un agente independiente verificó leyendo el código, y lo que medí después.

## Lo REFUTADO (mis afirmaciones falsas)

| Decía | Realidad |
|---|---|
| "El score del golpe no lleva la pasiva del arma" | **Falso.** `passives.spec.ts:68-75` ya lo fija: arma con `atk:10` da score 10 sin pasiva y **15** con `dmg:50`. El score **sí** la lleva. |
| "Hace falta una línea para que el golpe cuadre" | **Falso.** El golpe ya cuadraba. |
| "El bono elemental del personaje no entra" | **Falso** como defecto del motor. Era la plantilla omitiendo `base_*_dmg_`, ya corregido. |

El motor tiene **7 tests** de pasivas de pieza, incluido uno de dominancia (`:96-111`) que existe
precisamente para que un arma con pasiva no se descarte. No estaba sin cubrir, como supuse.

## Lo CONFIRMADO

1. **`materializar` no suma `it.passives`.** `optimizer.ts:1974-2020` acumula `it.stats`, los
   escalones de conjunto y `L.efectosDeclarados` (solo el personaje). Ninguna referencia a
   `it.passives`. Afecta a **`finalStats` y `derivedStats`**, no al score.
2. **La hoja de la fuerza bruta tampoco** (`:2457-2479`). Solo afecta a `solveBruteForce`, el juez
   de los tests, no a `solve()`.
3. **`contributionOf` (`:1164`) solo lee `it.stats`**, así que `rangeLo/rangeHi` (`:1198`, `:1298`)
   se calculan sin pasivas.
4. **`efectosDeclarados` (línea 2020) es solo el personaje** (`:603`, `efectosStatDe`).

## Lo que medí después del informe

**El punto 3 no se materializa.** Comparado el mismo goblet dando `dendro_dmg_` por stat y por
pasiva, con el objetivo `dps`:

```
por STAT     score = 64.1758782
por PASIVA   score = 64.1758782
```

Idénticos. La cota ignora la pasiva, pero no llega a recortar de forma que descarte el óptimo en
este caso. Queda como fragilidad latente, no como defecto activo.

## Conclusión

El único defecto **real y comprobado** es el 1: `finalStats` no incluye las pasivas de la pieza.
El score está bien.

Eso significa que la pantalla de estadísticas miente (muestra `dmg_skill_: 0` con Wolf-Fang), pero
**el daño calculado y el ranking de builds son correctos**.

## Y entonces, ¿de dónde sale el −2,41 % de Alhaitham?

**No lo he explicado, y ya no lo atribuyo a la pasiva.** Los candidatos que quedan:

- `emTotal` = `base_eleMas + eleMas`, y `base_eleMas` no existe (0 de 131 perfiles). Con EM 226 el
  error es pequeño, pero está.
- El redondeo de amuletos de 3 decimales.
- Un término del bono de daño que aún no he identificado.

**No lo sé.** Y dado el historial, no voy a inventar una sexta causa. Se mide aparte, comparando
término a término contra el desglose de GO.

## Corrección de método, la que importa

Los cuatro diagnósticos fallidos comparten una forma: **medí a través de `evaluar` y saqué
conclusiones sobre el motor**, cuando `evaluar` recalcula cosas por su cuenta. El agente
independiente encontró mi error en minutos porque leyó `passives.spec.ts`, un archivo que existía
y que yo no abrí.

Regla: **antes de acusar al motor, buscar si ya hay un test que cubra ese comportamiento.** Si lo
hay y pasa, el defecto no es el que crees.
