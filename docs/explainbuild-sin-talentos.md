# `explainBuild` no recibe `talentValues`: las variables de talento salen 0

Fecha: 2026-12-08. Sexto defecto de la cadena de Alhaitham, y **este sí es nuevo**.

## El hecho

Las variables de la fórmula del Rush Attack, leídas de `evaluar`:

```
ctx_t_skill_param1 = 0        <- deberia ser 3.2912 (el coeficiente de ATK)
ctx_t_skill_param2 = 0        <- deberia ser 2.63296 (el de EM)
totalAtk           = 1811.47  <- correcto
emTotal            = 226.50   <- correcto
dmgBonusSkill      = 91.4     <- correcto (ya arreglado)
```

Y sin embargo el objetivo devuelve **10315,14**, no 0. Es decir: **el score se calculó con los
coeficientes reales y las variables que se muestran dicen 0.** Dos verdades distintas otra vez.

## La causa

`evaluar` (`libs/core-engine/src/lib/evaluar.ts:84`) llama así:

```ts
const vars = explainBuild(tpl, profileId, t.objectives[0].id, primera.finalStats, skills, extra.context)
```

Y `explainBuild` (`optimizer.ts:700-711`) construye un layout nuevo:

```ts
const L = buildLayout({
  template, items: [], profileId, objectiveId,
  constraints: [], topN: 1, skills,
  ...(context ? { context } : {}),      // <- solo context
})
```

**No pasa `talentValues`.** Sin ellos, cada `ctx_<talento>` cae a su `default`, que es 0.

`solve` sí los recibe (`evaluar.ts:64`), por eso el score es correcto. El desglose no.

## Por qué importa

- **La ficha y el diagrama de fórmula** explican el daño con multiplicadores a 0. Un usuario que
  abra el desglose ve una fórmula que no produjo el número.
- Es el mismo patrón del error 73 (`enemyDefMult` declarado y sin consumir) y del 61 (`evaluar`
  sin talentos, que daba 0 en la hoja).
- **No afecta al score ni al ranking.** Afecta a la explicación.

## El arreglo

Añadir `talentValues` a la firma de `explainBuild` y pasarlo desde `evaluar`. Dos líneas.

**Pero es `libs/core-engine`, y no lo hago sin aprobación.** Además hay una decisión de diseño
detrás: `explainBuild` recibe `finalStats` y reconstruye los totales, así que también necesita el
mismo contexto con el que se resolvió. Ya recibe `context`; le falta la mitad de los datos.

## Lo que esto corrige de lo que dije

Dije que el −2,41 % de Alhaitham era "el bono mal, ya arreglado". **Falso.** El bono ya está bien
(91,4 = GO) y el golpe sigue en 10315,14 frente a 10570 de GO.

La diferencia real es del **2,47 %**, y con las variables a 0 no se puede descomponer término a
término. **Primero hay que arreglar esto**, o cualquier análisis posterior vuelve a ser a ciegas.

## Estado de Alhaitham

| Pieza | Estado |
|---|---|
| Escalado doble (ATK + EM) | **correcto** |
| A2 (0,1 % EM por punto, tope 100) | **correcto** (91,4 incluye el 22,6) |
| Pasiva del arma en `finalStats` | **arreglado hoy** |
| Estadísticas (ATK, EM, CR, CD) | **correctas** |
| Bono de daño total | **91,4 = GO** |
| **Multiplicadores de talento en el desglose** | **0 — este defecto** |
| Diferencia del golpe | **2,47 %**, sin explicar |
