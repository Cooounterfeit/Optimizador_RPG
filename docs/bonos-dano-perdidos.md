# `materializar` no suma las pasivas de la pieza a `finalStats`

Fecha: 2026-12-08 (rev. 3 — las dos anteriores daban una causa equivocada).

## Verificado leyendo el código, no midiendo

La rev. 1 decía "el bono elemental del personaje no entra". La rev. 2 decía "la pasiva del arma se
pierde y hace falta una línea". **Las dos apuntaban a sitios distintos.**

Lo que hay, con las líneas delante:

**`materializar` (`optimizer.ts:1974-2007`)** reconstruye `totals` desde cero para cada build:

```ts
for (const id of b.ids) {
  const it = idToItem.get(id)
  for (const [k, v] of Object.entries(it.stats)) { ... totals[i] += v }   // stats de la pieza
  if (it.setId) counts.set(...)                                          // conjuntos
}
```

Después suma los efectos de conjunto (1998) y los **del personaje** (2020):

```ts
for (const [pos, valor] of L.efectosDeclarados) totals[pos] += valor
```

Y `efectosDeclarados` se construye así (`:603`):

```ts
const efectosDeclarados = efectosStatDe(template, profileId, contextValues)
```

**`profileId`**: son las pasivas del PERSONAJE. Nunca se recorre `it.passives` en `materializar`.

## El resultado

| Pieza del bono | Dónde se suma |
|---|---|
| Stats de la pieza (goblet 46,6) | `materializar:1982` ✓ |
| Efectos de conjunto | `materializar:1998` ✓ |
| Pasivas del PERSONAJE | `materializar:2020` ✓ |
| **Pasivas de la PIEZA (Wolf-Fang 16)** | **en ningún sitio** ✗ |

Por eso `finalStats.dmg_skill_` sale **0** con Wolf-Fang equipada, aunque la pieza declare
`{ statId: 'dmg_skill_', value: 16 }`.

## Lo que SÍ está descartado, y conviene decirlo

Para no volver a acusar a lo que no toca, comprobado una por una:

- **`dmg_skill_` es relevante** para el objetivo: `analyzeDirections` lo marca. No se descarta en
  `:1622`.
- **La pasiva llega al candidato**: `optimizer.ts:1588` la suma al vector del candidato, y con eso
  el **score** sí la lleva. El daño del golpe es correcto; lo que falta es la estadística que se
  muestra.
- **El importador la trae bien**: `arma.passives = [{statId: 'dmg_skill_', value: 16}]`.
- **La fórmula la nombra**: `(1 + (allDmg_ + dendro_dmg_ + dmg_skill_)/100)`.

El fallo es solo en la reconstrucción que produce `finalStats`.

## Consecuencia

- El **número del golpe** ya es correcto: el score usa el vector con la pasiva. Medido: Alhaitham
  Rush da 10315,14 frente a 10570 de GO (−2,4 %), y esa diferencia es por otra cosa (la
  proyección lleva la A2).
- Lo que está mal es **`finalStats`**: la pantalla que muestra las estadísticas del personaje
  enseña `dmg_skill_ = 0` cuando debería enseñar 16.

Es el error 79 con otra cara: **`finalStats` y el vector que se usa para calcular no son el mismo
número**.

## Arreglo

En `materializar`, sumar `it.passives` igual que se suman `it.stats`, respetando `cond` y
`porCarga` como hace `:1588`. Es una línea en un bucle que ya existe.

**Vive en `libs/core-engine`.** No lo hago sin aprobación, y no lo compenso en la plantilla.
