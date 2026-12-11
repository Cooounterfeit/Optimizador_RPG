# Escalado de armas y artefactos: revisión

Fecha: 2026-12-04. Revisión pedida tras cerrar la curva de personajes.

Pregunta: ¿las armas y los artefactos tenían el mismo defecto que los personajes
(una aproximación lineal donde el juego usa una tabla)?

Respuesta corta: **no**, salvo un defecto distinto que sí encontré en las armas.

---

## Lo que estaba bien

### Armas: el ATK sí usa tabla real

`libs/inventory/src/lib/entries.ts:101`:

```
multiplicador = curves[nivel][nombreCurva]      // tabla real, niveles 1..90
valor = base * multiplicador + ascension[escalon]
```

Medido con el motor, contra el juego:

| Arma | Nivel 1 | Nivel 90 | El juego |
|---|---|---|---|
| Mistsplitter Reforged (5★) | 47,5 | **674,3** | 48 / 674 |

El nivel 90 coincide al decimal. Fue un arreglo anterior (la tabla estaba
transpuesta, `docs/errores-cometidos.md:419-420`).

Comprobado además que **ninguna de las 243 armas retrocede** de nivel 1 a 90
(3★: 0/24, 4★: 0/143, 5★: 0/76). La sospecha de que las 1★/2★ perdían la
ascensión por encima del nivel 70 **era falsa**: el índice se recorta al último
escalón y el ataque sigue subiendo (Dull Blade 185,4 → 217,5).

### Armas: el refinamiento usa tabla real

`entries.ts:132-149` toma `values[refinement-1]` de un array R1..R5. Sin fórmula.

### Artefactos: usan tablas de 21 puntos, no interpolación de 2

`libs/inventory/src/lib/rules.ts:113-139` interpola entre puntos de una tabla
`[nivel, valor]` por (stat, rareza). Hay **21 puntos** para 5★ (niveles 0..20),
así que la interpolación es exacta.

Techos de 5★ medidos contra el juego:

| Stat | Plantilla | Juego |
|---|---|---|
| HP plano | 4780 | 4780 |
| ATK plano | 311 | 311 |
| %ATK | 46,6 | 46,6 |
| %DEF | 58,3 | 58,3 |
| CRIT Rate | 31,1 | 31,1 |
| CRIT DMG | 62,2 | 62,2 |
| EM | 186,5 | 186,5 |
| ER | 51,8 | 51,8 |

Los 18 stats tienen las 5 rarezas completas (3 planos + 15 porcentuales).

Comprobado que la plantilla **no** declara DEF plano, y es correcto: Genshin no
tiene DEF plano como main stat de artefacto, solo %DEF.

### Artefactos: los niveles fuera de rango se recortan

Un artefacto de 1★ a nivel 20 no da un valor inventado: `mainStatValue` devuelve
el valor del nivel 4, que es su tope real. El importador no lo impide, pero el
resultado no es absurdo.

---

## El defecto que sí había: EM multiplicado por 100

**Síntoma medido:** Dark Iron Sword daba **3060 de EM** en vez de **30,6**. El
juego dice 30,6 a nivel 1.

**Causa:** `tools/extract-game-data.mjs:580` escribía `percent: true` para
**todas** las stats secundarias de arma:

```js
stats[clave] = { base: ms.value, curve: ms.curve, percent: true };
```

`percent` hace que `entries.ts:106` multiplique por 100. Vale para `atk_`,
`critRate_`, etc. (los ids que acaban en `_`), pero el EM es **plano** y no
debe multiplicarse.

**Alcance:** **30 armas** con EM como stat secundaria. Todas las que tienen %ATK,
%HP, %DEF, %ER, %CR, %CD o daño físico estaban bien, porque esas sí son
porcentuales.

**Arreglo:** derivar `percent` del id de destino, que es la convención que
`libs/inventory/src/lib/transform/weapon-curves.ts:135` ya usaba bien:

```js
const pct = clave.endsWith('_');
stats[clave] = { base: ms.value, curve: ms.curve, ...(pct ? { percent: true } : {}) };
```

Los dos caminos de extracción discrepaban; ahora coinciden.

**Verificación del arreglo**, regenerando el catálogo con el extractor:

- Exactamente **30 stats** cambian (`percent: true` → ausente). Nada más cambia:
  el catálogo es idéntico ignorando ese campo, y las 90 curvas de nivel siguen.
- Dark Iron Sword: 3060 → **30,6** a nivel 1, **140,6** a nivel 90.
- Comprobado contra ambr que 140,6 es correcto: Dark Iron Sword no tiene
  ascensión de EM (`[0,0,0,0,0,0,0]`), así que a 90 solo aplica la curva
  (30,6 × 4,594 = 140,58).
- Comprobado que **ninguna de las 30 armas con EM** tiene ascensión de EM, así
  que el catálogo no pierde ningún bono.

---

## Deuda declarada, no arreglada

### `artifactMaxLevel` se publica pero no se aplica

`rules.artifactMaxLevel = {"1":4,"2":8,"3":12,"4":16,"5":20}` existe en la
plantilla y **nadie lo lee** (`grep` solo lo encuentra en el escritor y en los
fixtures). `importGood` valida contra el rango único `{min:0,max:20}`, así que
acepta un artefacto de 1★ a nivel 20. El valor se recorta al calcular (ver
arriba), así que el efecto es benigno, pero un GOOD con ese dato entra sin aviso
cuando el juego no lo permite.

No lo arreglo aquí: validar por rareza toca el importador y merece su propio
cambio con su prueba.

### El catálogo corregido aún no está publicado

El arreglo del EM está en el extractor, y regenerar el catálogo produce el
archivo correcto. Pero el catálogo vive en el repo `Zenith_Optimizer_Datasets`,
que la plantilla enlaza por URL con un sha256. Hasta que ese repo no se actualice
y la plantilla apunte al nuevo hash, **la app sigue sirviendo el catálogo viejo
con el EM multiplicado**.

Es el siguiente paso, y no es opcional: sin él, el arreglo no llega al usuario.

---

## Pruebas

- Medición con el motor real (`entryStatsByKey`), no con una reimplementación.
- Monotonía de las 243 armas de nivel 1 a 90.
- Techos de artefacto contra 8 valores conocidos del juego.
- Comparación byte a byte del catálogo antes/después del arreglo.
