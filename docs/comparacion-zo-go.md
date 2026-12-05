# Fase 8: ZO contra GO, medido

**Fecha:** 2026-12-05 · **Referencia:** `genshin-optimizer/libs/gi/pando-parity/out/nahida-parity-latest.json`

---

## De dónde sale el número de GO

El runner de tests de ese repo funciona. Lo que no se aplica es el filtro de CLI a
través del executor de NX: corre los 137 archivos y tarda ~40 min. Pero deja algo
mejor, **el archivo que un spec ya escribe**:

```
libs/gi/pando-parity/out/nahida-parity-latest.json
```

Lo produce el propio repo de GO y contiene, para un fixture concreto, cada stat
final **calculada por sus dos motores** (WR y Pando) con `rel: 0`. Es una
referencia doblemente confirmada, no una reimplementación.

Al ejecutar la suite: **1068 tests de paridad pasan**, 137 archivos, 2 fallan por
timeout de 5 s (`valeriy.spec.ts`).

---

## El fixture y los números

```
Nahida, nivel 12, ascensión 0, talentos 1/1/1, constelación 2
Tulaytullah's Remembrance, nivel 42, ascensión 2, R2
enemigo nivel 12, RES 10 %
```

| Stat | GO (WR = Pando) | ZO | Diferencia |
|---|---|---|---|
| HP | **1.547,6901953** | 1.987,2758 | 28,4 % |
| DEF | 94,1472914 | 120,887654 | 28,4 % |
| CRIT Rate | 0,05 | 0,05 | **0 %** |

Los que no dependen del arma coinciden. Los que fallan lo hacen **en el mismo
28,4 %**, que descarta una stat concreta.

---

## El modelo real del juego

Leído de GO, `libs/gi/formula/src/data/char/util.ts:197-205`:

```ts
ownBuff.base[key].add(prod(base, allStatics('static')[curve]))   // base × curva[nivel]
// y aparte:
ownBuff.base[key].add(subscript(ascension, values))               // + ascensión[fase]
```

Es decir:

```
stat(nivel) = base × curva[nivel] + ascensión[fase]
```

`curva` está en `libs/gi/stats/src/allStat_gen.json → char.expCurve`, con **101
valores y un centinela en la posición 0**, así que `curva[n]` es el factor del
nivel `n`:

```
nivel:   1      12     20     90
curva:   1,000  1,919  2,594  8,739
```

### Verificado en los dos extremos

| Caso | Cálculo | Referencia |
|---|---|---|
| Nahida nivel 12 | `806,5087 × 1,919 = 1547,6902` | GO: **1547,6902** ✓ |
| Furina nivel 90 | `1191,65 × 8,739 + 4893,559 = 15307,39` | real: **15307** ✓ |

---

## El defecto de ZO

La plantilla reparte la curva **en línea recta**:

```
growth.hp = base_hp * base_curve_hp / 89
```

con `base_curve_hp = 12,845476107` (el incremento total hasta 90). A nivel `n`
aplica `base × (1 + 12,8455 × (n−1)/89)`.

**Eso solo es correcto en n = 90**, donde por construcción da el total. A nivel 12
la recta lleva el 12,36 % del incremento y la curva real el 14,94 %, y de ahí el
28,4 % de desvío.

### Por qué no se había visto

Todas las comprobaciones anteriores se hacían **a nivel máximo**. Ahí la recta y la
tabla coinciden exactamente, así que el error era invisible. Furina 15307, Eula
13226, Ganyu 9797: todos correctos, todos a 90.

---

## Lo que hace falta para arreglarlo

1. **La tabla**, no el ratio: 101 valores por tipo de curva
   (`GROW_CURVE_HP_S4/S5`, `GROW_CURVE_ATTACK_S4/S5`). Ambr **no la publica**:
   solo da `initValue` y `addProps` por fase de ascensión.
2. **La ascensión por fase**, que ambr sí da (`promote[].addProps`), aunque como
   acumulado y GO la guarda por fase.
3. **Una forma de indexar por nivel en el motor.** Hoy `growth` es un incremento
   por paso y `formula.ts` no indexa arrays.

### Decisión pendiente, dicha como tal

El origen de la tabla es el problema: **no se puede copiar de GO** (el proyecto no
toma datos de otro optimizador, regla ya fijada). Ambr no la publica. Las salidas:

- **A.** Derivar la tabla del datamine directamente (otra fuente primaria).
- **B.** Aproximar con más puntos que una recta: interpolación entre las 7 fases
  de ascensión (nivel 1, 20, 40, 50, 60, 70, 80, 90) que ambr **sí** da.
- **C.** Dejarlo como está y documentar que solo es exacto a nivel máximo.

La B es la única que no necesita una fuente nueva, y su error se puede medir contra
los dos casos que ya tenemos. **No se implementó aquí**: es un cambio de modelo de
datos con una decisión de procedencia detrás, y esa decisión no es mía.
