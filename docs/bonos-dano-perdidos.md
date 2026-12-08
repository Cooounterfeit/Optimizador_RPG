# Los bonos de daño se pierden entre `finalStats` y las fórmulas

Fecha: 2026-12-08. Encontrado al comparar Alhaitham contra el panel de GO.

## El caso medido

Con Alhaitham (nivel 80, asc 6, talentos 9/9/9, Wolf-Fang R1, Gladiator 4pc), GO dice:

> **Total DMG Bonus 91.4 % = Total Ele. Skill DMG Bonus 16 % + Total Dendro DMG Bonus 75.4 %**

y `75.4 = Char. Dendro 28.8 + Art. Dendro 46.6`.

El motor de ZO, para esa misma build:

| Dato | Valor | ¿Bien? |
|---|---|---|
| `finalStats.dendro_dmg_` | **75,4** | **sí** (28,8 + 46,6) |
| variable `dendro_dmg_` que lee la fórmula | **46,6** | **no**: pierde el 28,8 del personaje |
| `finalStats.dmg_skill_` | **0** | **no**: la pasiva de Wolf-Fang no está |
| variable `dmg_skill_` | **0** | **no** |
| derivado `dmgBonusSkill` | **46,6** | **no**: le faltan 44,8 puntos de 91,4 |

## Los dos defectos

### 1. La pasiva del arma no llega a `finalStats`

Wolf-Fang R1 da `dmg_skill_: 16` y `dmg_burst_: 16`. La pieza **sí** trae la pasiva:

```json
{ "statId": "dmg_skill_", "value": 16 }
```

Pero `finalStats.dmg_skill_` sale **0**. El bono de daño de la habilidad desaparece, y eso
son 16 puntos de 91,4 en TODOS los golpes de habilidad.

**Afectados:** cualquier arma con pasiva sobre un stat `dmg_*` o `*_dmg_`. No solo Wolf-Fang.

### 2. El bono elemental del PERSONAJE no entra en la fórmula

El perfil trae `base.dendro_dmg_ = 28.8` (la ascensión del personaje). `finalStats` lo cuenta,
pero la **variable** que lee `dmgBonusSkill` vale 46,6: solo el goblet.

La fórmula es:

```
dmgBonusSkill = allDmg_ + ... + dendro_dmg_ * base_sel_dendro + dmg_skill_
```

Y `dendro_dmg_` ahí vale 46,6, no 75,4. O sea: **`finalStats` y la variable no son el mismo
número**. Dos fuentes para el mismo dato, que es el patrón que este proyecto ya pagó con
`finalStats.hp` (error 79).

## Por qué importa

El `dmgBonus` es un factor multiplicativo de **todo** el daño. Un error de 44,8 puntos sobre 91,4
es un **23 % de daño de menos** en cada golpe. Medido: Alhaitham Rush −26 %, proyección −32 %.

Y no es cosa de Alhaitham: cualquier personaje con bono elemental de ascensión (casi todos) o con
un arma de pasiva `dmg_*` está afectado. Eso es prácticamente el catálogo entero.

## Dónde está el arreglo, y por qué no lo hago ahora

Los dos viven en `libs/core-engine` (`optimizer.ts`): es donde se construyen el vector de stats
por candidato y las variables que leen las fórmulas.

**La regla del plan dice que `libs/core-engine` no se toca sin justificación y aprobación.** Este
es exactamente el caso que la regla contempla: no es un defecto de la plantilla, es el motor
perdiendo datos entre dos de sus propias salidas.

## Lo que hace falta decidir

1. **¿Se autoriza tocar `optimizer.ts`** para que las variables de bono de daño y `finalStats`
   lean la misma fuente? Es el arreglo de fondo.
2. O bien: **¿se documenta como deuda** y se sigue con lo que sí se puede hacer sin el motor?

Lo que **no** se hace: compensar el número en la plantilla o en `hit-objectives.ts`. Sería
duplicar el cálculo para tapar la pérdida, y volvería a divergir.
