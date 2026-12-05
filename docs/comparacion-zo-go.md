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
28,4 %**, que descarta una stat concreta y apunta a la conversión de nivel.

---

## El modelo real del juego

Leído de GO, `libs/gi/formula/src/data/char/util.ts:197-205`:

```ts
ownBuff.base[key].add(prod(base, allStatics('static')[curve]))   // base × curva[nivel]
// y aparte:
ownBuff.base[key].add(subscript(ascension, values))               // + ascensión[fase]
```

```
stat(nivel) = base × curva[nivel] + ascensión[fase]
```

`curva` está en `libs/gi/stats/src/allStat_gen.json → char.expCurve`: **101
valores, con un centinela en la posición 0**, así que `curva[n]` es el factor del
nivel `n`.

```
nivel:   1      12     20     90
curva:   1,000  1,919  2,594  8,739
```

### Las dos convenciones coinciden a nivel 90

Es el punto que costó encontrar, porque hay **dos números que se confunden**:

```
characters.json → curve_hp = 11.845476107   (el INCREMENTO)
profile.json    → ratio    = 12.845476107   (el MULTIPLICADOR)
```

Y la identidad que lo cierra:

```
curva[90] + ascensión[6]/base = 12,845540511
ratio de ambr                 = 12,845476107
```

**Son el mismo número.** Por eso las dos fórmulas dan lo mismo a nivel 90:

| Personaje | ambr `base × 12,8455` | GO `base × 8,739 + asc` | dif |
|---|---|---|---|
| Furina | 15307,31 | 15307,39 | −0,08 |
| Ayaka | 12858,14 | 12858,21 | −0,06 |
| Nahida | 10359,99 | 10360,04 | −0,05 |

Y **discrepan a nivel 12**, que es donde ZO falla.

---

## El defecto de ZO

La plantilla reparte la curva **en línea recta**:

```
growth.hp = base_hp * base_curve_hp / 89
```

A nivel `n` aplica `base × (1 + 11,8455 × (n−1)/89)`. **Eso solo es correcto en
n = 90**, donde por construcción da el total. A nivel 12 lleva el 12,36 % del
incremento cuando la curva real lleva el 14,94 %.

### Por qué no se había visto

Todas las comprobaciones anteriores se hacían **a nivel máximo**. Ahí la recta y la
tabla coinciden exactamente. Furina 15307, Eula 13226, Ganyu 9797: todos correctos,
todos a 90.

---

## Las alternativas, medidas

No son opiniones: se midió el error de cada una sobre **2.700 combinaciones**
(30 personajes × 90 niveles) contra la curva real.

### A. La tabla del juego (101 valores por tipo de curva)

| | |
|---|---|
| Error | **0 %** |
| Dato necesario | **4 tablas × 101 números = 2,4 KB** |
| Contiene personajes | **No.** Es la forma de la curva, no contenido |
| Fuente | El datamine primario |

**El dato no es de GO ni de un personaje**: son cuatro formas de curva
(`HP_S4`, `HP_S5`, `ATTACK_S4`, `ATTACK_S5`), iguales para los 138 personajes.
Es mecánica del juego, como las constantes de reacción (`2.78`, `1400`) que la
plantilla **ya lleva escritas**.

**Coste:** elegir de dónde salen esas cuatro tablas. Están en el datamine del
juego; ambr publica el `type` de curva de cada personaje pero no la tabla.

### B. Interpolar entre las 8 fases que ambr sí da

Los puntos conocidos son nivel 1, 20, 40, 50, 60, 70, 80 y 90 (los bordes de
ascensión). Entre ellos, una recta.

| | |
|---|---|
| Error mediano | **4,19 %** |
| Error máximo | **32,37 %** |
| En el tramo 1–20 | **20,31 % de mediana** |

**Descartada como solución.** Mejora la mediana pero deja un 20 % de error justo
en los niveles bajos, que es donde más se juega una build a medio subir.

Motivo: la curva **acelera al principio**. Entre nivel 1 y 20 no hay una recta,
hay una curva, y con dos puntos no se puede reconstruir.

### C. Dejarlo y documentar que solo es exacto a nivel 90

| | |
|---|---|
| Error | 0 % a 90, 11,96 % de mediana en el resto |
| Coste | **cero** |

Válido si el optimizador se usa solo con personajes al máximo. Hoy es el caso: los
tres personajes que el proyecto verifica están todos a 90.

### D. Recta por tramos de ascensión (variante de B)

Una recta dentro de cada tramo, en vez de una sola de 1 a 90.

| | |
|---|---|
| Error estimado | mismo orden que B en el tramo 1–20 |

No se midió aparte porque el tramo 1–20 no tiene puntos intermedios de ambr: da
igual cómo se trocee, faltan datos dentro de ese tramo.

---

## Lo que recomiendo, y por qué

**A**, pero con la procedencia resuelta antes de escribir código: las cuatro
tablas son mecánica, no contenido, y 2,4 KB no es "datos de personaje en la
plantilla". La objeción no es de tamaño ni de pureza; es de **dónde se obtienen**.

Si el datamine primario no está disponible en el repo, **C** es defendible y
honesto: cero riesgo, y el error aparece solo por debajo de nivel 90, donde hoy no
se usa.

**B no**: cambia un error grande y predecible (la recta) por otro más pequeño de
mediana pero igual de grande en el peor caso, y añade complejidad.

---

## Lo que falta técnicamente, en cualquier caso

`formula.ts` **no indexa arrays**. Para usar una tabla hace falta una de estas:

1. **Un derivado de nivel por tramo**: `if(level == 12, v12, if(level == 13, ...))`
   — 90 ramas por stat, inviable a mano pero generable.
2. **Un contexto por nivel** como los de talento: `ctx_curve_hp` que se resuelve
   desde el dataset. Es el patrón que ya existe y funciona (`talentVars`).
3. **Que `leveling` acepte una tabla** en vez de una fórmula: `growth: { hp: { table: [...] } }`.
   Es el cambio de esquema más limpio y el que menos toca el motor de fórmulas.

La 3 es la correcta: el nivel ya es un eje del motor (`currentLevel`,
`projectProfile`), y una tabla es la representación natural de "esto sube por
niveles". No se implementó porque depende de la decisión A/B/C.
