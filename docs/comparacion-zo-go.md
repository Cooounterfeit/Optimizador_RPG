# Fase 8: ZO contra GO, medido

**Fecha:** 2026-12-05 · **Referencia:** `genshin-optimizer/libs/gi/pando-parity/out/nahida-parity-latest.json`

---

## De dónde sale el número de GO

El runner de tests de ese repo funciona, pero el filtro de CLI no se aplica a
través del executor de NX: corre los 137 specs (tarda ~40 min). Lo que sí deja es
**el archivo que un spec ya escribe**:

```
libs/gi/pando-parity/out/nahida-parity-latest.json
```

Ese fichero lo produce el propio repo de GO y contiene, para un fixture concreto,
cada stat final **calculada por sus dos motores** (WR y Pando) con `rel: 0` en
casi todos los probes. Es una referencia doblemente confirmada.

Al ejecutar la suite completa: **1068 tests de paridad pasan**, 137 archivos,
2 fallan por timeout de 5 s (`valeriy.spec.ts`). No se tocó nada de GO.

---

## El fixture

```
Nahida, nivel 12, ascensión 0, talentos 1/1/1, constelación 2
Tulaytullah's Remembrance, nivel 42, ascensión 2, R2
enemigo nivel 12, RES 10 %
```

## Los números

| Stat | GO (WR = Pando) | ZO (mismo nivel) | Diferencia |
|---|---|---|---|
| HP | **1.547,6901953** | 1.987,2758 | 28,4 % |
| ATK | 346,21352 | 57,349961 | — (GO incluye el arma) |
| DEF | 94,1472914 | 120,887654 | 28,4 % |
| CRIT Rate | 0,05 | 0,05 | **0 %** |
| CRIT DMG | 0,7472 | 0,50 | — (la del arma) |

Los dos stats que **no** dependen del arma (CRIT) coinciden. Los que fallan lo
hacen **ambos en el mismo 28,4 %**: eso descarta una stat concreta y apunta a la
conversión de nivel.

---

## La causa, encontrada y verificada

**ZO aproxima la curva de nivel con una recta; el juego usa una tabla.**

La plantilla declara:

```
growth.hp = base_hp * base_curve_hp / 89
```

Es decir: reparte la curva completa en 89 pasos **iguales**. A nivel 12 aplica
`11/89 = 12,36 %` del total.

El juego no reparte igual. La curva real está en
`libs/gi/stats/src/allStat_gen.json → char.expCurve.GROW_CURVE_HP_S5`, con **101
valores, uno por nivel**:

```
nivel:  11     12     13     14     15
curva:  1,835  1,919  2,003  2,088  2,172
```

Y la comprobación que lo cierra:

```
806,5087 (base de Nahida) × 1,919 = 1.547,6902
```

**Ese es exactamente el número de GO**, al decimal. El índice 12 de la tabla es
el nivel 13 por el mismo desfase 1-based que ya documentaba `talentValueAt`.

Con el reparto lineal de ZO, a nivel 12 sale 1.987,28 — un 28,4 % de más. La
curva real **acelera al principio**: a nivel 12 lleva el 14,9 % del incremento
total, no el 12,4 % que da la recta.

### Por qué no se había visto

En las mediciones anteriores se usaba **nivel 90**, donde la recta y la tabla
coinciden por construcción (la curva es el incremento total). El error solo
aparece en niveles intermedios, y hasta ahora todas las comprobaciones se hacían
a nivel máximo.

---

## Lo que esto implica

1. **El cálculo a nivel 90 es correcto.** Por eso las cifras de los documentos
   anteriores (Furina 15307, Eula 13226) cuadran.
2. **Cualquier build a nivel intermedio está mal**, y de más. Un personaje a
   nivel 80 recibe puntos de vida que no tiene.
3. **Arreglarlo no es tocar el motor**: es que la plantilla use la tabla en vez
   de la recta. El motor ya sabe evaluar fórmulas por nivel; lo que falta es el
   dato.

## Qué haría falta

- Emitir `curve_hp` / `curve_atk` / `curve_def` como **la tabla de 101 valores**
  de `expCurve`, no como el incremento total a 90.
- Cambiar `growth.<stat>` por una expresión que indexe por nivel. Hoy el motor no
  tiene indexación de arrays, así que sería un derivado por nivel o un
  `if` encadenado — decisión que merece medirse antes.

**No se hizo aquí:** es un cambio de modelo de datos, no un arreglo puntual, y
toca la plantilla y el extractor. Queda como el hallazgo principal de esta fase.
