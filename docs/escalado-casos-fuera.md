# Casos de escalado que quedan fuera

Fecha: 2026-12-08. Complemento de `docs/escalado-doble-bloqueo.md`.

El arreglo de doble escalado cubre los golpes cuyo `template` suma **dos estadísticas de
escalado** (ATK, DEF, Max HP, Elemental Mastery). Quedan fuera tres casos que no son eso.

## Medido sobre el dataset

Nombres que siguen a un `{param}` en los 138 personajes:

| Nombre | Veces | Qué es |
|---|---|---|
| `Max HP` | 140 | estadística de escalado |
| `ATK` | 85 | estadística de escalado |
| `DEF` | 67 | estadística de escalado |
| `Elemental Mastery` | 51 | estadística de escalado |
| **`Cryo` / `Physical`** | **12** | **tipo de daño**, no escalado |
| `Normal Attack DMG`, `Charged Attack DMG` | 6 | nombre de golpe, no escalado |
| `Healing`, `Bond of Life`, `Current HP` | 9 | magnitudes no dañinas |
| `ATK per Fighting Spirit`, `Per Stack`, … | 12 | textos de acumulación |

Los cuatro primeros son los que trata `terminosDeTemplate`. Los demás **no son escalado** y el
parser los descarta a propósito: tratarlos como stat daría un golpe con una base inventada.

## 1. Dos TIPOS de daño en el mismo golpe (Freminet)

```
{param5:F1P} Cryo + {param6:F1P} Physical
```

El golpe reparte su daño entre dos tipos: una parte criogénica y otra física. No es un problema
de escalado (las dos escalan con ATK), sino de **qué bono de elemento aplica a cada parte**:
la criogénica recibe `cryo_dmg_`, la física recibe `physical_dmg_`.

Modelarlo bien exige partir el golpe en dos sumandos antes del bono:

```
(param5 * totalAtk) * (1 + cryo_dmg_/100) + (param6 * totalAtk) * (1 + physical_dmg_/100)
```

**Afectados:** 6 parámetros, **Freminet** (sus tres niveles de Shattering Pressure).
**Hoy:** se calcula con un solo tipo, así que uno de los dos bonos se aplica mal.

Es un cambio en `hit-objectives.ts` (partir la base por tipo) y **no toca el motor**. Pero es
una forma nueva en la fórmula del golpe, no una extensión del escalado, y merece su propia
decisión.

## 2. Curas y escudos con `+ {param:I}`

```
{param2:F1P} DEF+{param3:I}
```

El segundo término es un **valor plano** (formato `I`, entero), no un porcentaje de una
estadística. Son curas y escudos: no son daño y no se ofrecen como objetivo. **122 parámetros.**
Correctamente descartados.

## 3. Textos de acumulación

`"{param1:F1P} ATK per Fighting Spirit"` describe cuánto sube el ATK por carga. No es el
escalado del golpe: es una pasiva (clase B). Fuera por ahora.

## Resumen

| Caso | Parámetros | Estado |
|---|---|---|
| Doble escalado (ATK/DEF/HP/EM sumados) | 52 | **hecho** |
| Dos tipos de daño (Freminet) | 6 | **pendiente**, decisión aparte |
| Curas y escudos | 122 | fuera a propósito |
| Acumulaciones | 12 | clase B, fuera |
