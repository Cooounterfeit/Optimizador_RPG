# Las pasivas de arma sobre `dmg_*` se pierden en `finalStats`

Fecha: 2026-12-08 (rev. 2 — la rev. 1 mezclaba dos cosas y una era falsa).

## Lo que SÍ está bien (corregido respecto a la rev. 1)

La rev. 1 decía que el bono elemental del personaje no entraba en las fórmulas. **Era falso**, o
al menos no era el motor: la plantilla usaba solo `dendro_dmg_` y omitía `base_dendro_dmg_`. El
motor separa a propósito:

| Variable | Contenido |
|---|---|
| `dendro_dmg_` | lo que da el **equipo** (46,6) |
| `base_dendro_dmg_` | lo que da el **personaje** (28,8) |
| `finalStats.dendro_dmg_` | la **suma** (75,4) |

**Corregido en la plantilla** (6 fórmulas): ahora `(dendro_dmg_ + base_dendro_dmg_) * base_sel_dendro`.
Medido después del cambio: `dmgBonusSkill` pasó de 46,6 a **75,4**. Y el dato es real: **18 de 138**
personajes traen bono elemental en el dataset (Klee, Zhongli, Albedo, Alhaitham…).

## El defecto que queda, y está en el motor

`solve` devuelve `finalStats.dmg_skill_ = 0` **con Wolf-Fang equipada**, aunque la pieza trae:

```json
{ "statId": "dmg_skill_", "value": 16 }
```

Medido así, en la fuente (no a través de `evaluar`):

```
builds: 1
finalStats.dmg_skill_  = 0        <- la pasiva de 16 no esta
finalStats.dendro_dmg_ = 75.4     <- esto sí
piezas de la build: weapon_177@weapon, ...
```

Y sin embargo, cuando el objetivo **es solo** `dmg_skill_`, sí vale 16. O sea: el valor existe en
algun camino y no en el que construye `finalStats`. Dos caminos para el mismo dato.

### Por qué importa

GO: `Total DMG Bonus 91.4 % = Skill 16 (Wolf-Fang) + Dendro 75.4`. Sin el 16, ZO da 75,4: **15,6
puntos de bono de daño**, que multiplican todo el golpe. Medido en Alhaitham: Rush −2,4 %,
proyección −12,7 % (la proyección lleva además la A2).

**Alcance:** cualquier arma con pasiva sobre `dmg_skill_`, `dmg_burst_`, `dmg_normal_` o un
`*_dmg_`. Son 145 de 253 armas con pasiva en el catálogo.

## Dónde está

`libs/core-engine/src/lib/optimizer.ts`, entre el vector de cada candidato (`:1588`, donde la
pasiva se suma) y la construcción de `finalStats` (`:2024`, que usa `totals`).

## Lo que NO hago

- **No lo compenso** en la plantilla ni en `hit-objectives.ts`: sería duplicar el cálculo para
  tapar la pérdida y volvería a divergir.
- **No sigo cambiando `optimizer.ts`** sin aprobación: la regla del plan lo exige, y este es
  justo el caso que contempla.

## Nota del auditor

Tras la corrección, el auditor avisa (`AUD-VAR-03`): los 8 `*_dmg_` están en solo 1-5 de 138
perfiles. No es un defecto nuevo: **solo 18 personajes del dataset traen bono elemental**
(Razor 30 físico, Klee 28,8 pyro, Zhongli 28,8 geo, Alhaitham 28,8 dendro…). Los otros 120 no lo
traen, así que `base_*_dmg_` vale 0 para ellos.

La fórmula es correcta para los 18. Para los otros 120 el término no cambia nada, que es lo
esperado: no tienen ese bono.

## Corrección de método

En esta sesión di **tres diagnósticos distintos** para este mismo número, y dos eran falsos:
primero "el bono elemental no entra", después "la pasiva del arma no llega", después "el bono
está bien y falta el arma". La causa de los tres bandazos: medía a través de `evaluar`, que
recalcula las variables, en vez de mirar `solve` directamente. El dato bueno salió al bajar un
nivel.
