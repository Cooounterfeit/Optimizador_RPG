# Personajes: pasivas, y por qué no se pueden declarar a mano

Fecha: 2026-12-10 · Sesión 3 · Rama `feat/curva-nivel-real`

Documento de cierre del bloque de investigación del dominio **personajes**. Las cifras están
medidas sobre los archivos de `Zenith_Optimizer_Datasets` y sobre la plantilla publicada, no
estimadas. Cada una lleva el comando que la produce.

## Contraste plan ↔ realidad

| El plan decía | Lo medido |
|---|---|
| "pasivas A1-A4 **están descritas en el dataset**" | Cierto, pero **no en `characters.json`**: ese archivo no tiene el campo `passives` (0 de 138). Están como **texto** en `codex.en.json`. |
| "`declaradas` cubre **solo Zhongli**" | **Falso: cubre 2** (Zhongli y Alhaitham). |
| "el trabajo es traducirlas a `declaradas`" | **No**: `taste.md` prohíbe que la plantilla crezca con cada personaje. Traducir 125 fichas a mano es exactamente lo que la regla impide. |
| "hueco: 1 de 131" | El hueco es real, pero el número correcto depende de qué cuenta: **2 de 131** perfiles con efectos declarados. |

## Lo medido

### Dónde viven las pasivas

```
characters.json   -> id, name, element, weaponType, rarity, base        (sin pasivas)
talents.json      -> id, name, abilities{normal,skill,burst}.params      (solo números de golpe)
codex.en.json     -> profiles[<nombre>].entries[] con kind: "passive"    (texto)
```

`codex.en.json` ya está declarado en la plantilla (`datasets.codex`, línea 8627) y la app lo
descarga, **pero solo lo usa la hoja de personaje para mostrar el texto**
(`ConstellationsPanel.tsx:33`). No llega al motor.

### Cuántas hay

`node tools/passives-inventory.mjs`:

| | |
|---|---|
| Perfiles en el codex | 125 |
| Pasivas (`kind: "passive"`) | **370** |
| Sin ningún número en el texto | 93 |
| Con números y redacción no condicional | 32 |
| Con números y condición explícita | 72 |
| De daño y no-daño mezclados en el mismo párrafo | 4 |
| **Ni daño ni no-daño reconocido** | **112** |

### El fallo de mi propio clasificador

La primera pasada daba 122 "no daño" y 44 "estáticas". Era falso, y lo delató el control inverso:
la pasiva `Kanten Senmyou Blessing` de Ayaka **da 18 % de Cryo DMG** y la había clasificado como
no-daño porque el mismo párrafo dice "Restores 10 Stamina". Lo mismo con `Pounding Surprise`
(Klee), `Pupillary Variance` (Kirara) y `There Shall Be a Plea for Justice` (Wriothesley).

Corregido: la señal positiva de daño manda sobre la de stamina. Los cubos se movieron a
**32 estáticas / 72 condicionales / 112 dudosas**. Es el error 54 otra vez, esta vez en el
instrumento que iba a decidir el alcance de la fase.

## Por qué no se declaran a mano

Tres razones, y la primera sola basta:

1. **`taste.md`**: *"un personaje nuevo no añade líneas... ningún número de personaje queda
   cableado"*. `declaradas` es exactamente eso: números de personaje dentro de la plantilla.
   Añadir 125 fichas convierte la configuración en contenido, que es lo que la arquitectura
   prohíbe.
2. **La forma del texto no es una tabla.** De las 370, **112 no caen en ninguna categoría con un
   patrón fiable**. Las "estáticas" tampoco son un `statId`: la de Zhongli son tres fórmulas
   (`1.39 %`, `1.9 %`, `33 %` del HP máximo) en golpes distintos; la de Nahida es una tasa por
   punto de EM con dos topes. Cada una exige matemática propia, no una línea de datos.
3. **El dato no está en la ruta de cálculo.** El codex se descarga bajo demanda para la pestaña de
   constelaciones. El motor resuelve el contexto de forma síncrona (`optimizer.ts:302`), así que
   hoy no hay dónde inyectarlo sin decidir antes cómo llega.

## Lo que falta, y de quién depende

Para calcular las pasivas sin cablearlas en la plantilla hace falta:

1. **El codex disponible en la ruta de cálculo**, no solo en la hoja. Es una decisión de carga de
   datasets, de la **sesión 1**.
2. **Una gramática de efecto declarada en la plantilla** (`etiqueta → statId`, igual que el
   patrón de armas de la 3.3): "increases ATK by N %" es genérico; "ATK" es lo que declara el
   autor. Sin esto, el extractor nombra el juego.
3. **Un inventario curado y probado**: las 370, una a una, con las 112 dudosas leídas a mano. Cada
   falsa interpretación se convierte en test. Es el único modo de que esto no sea un número
   plausible y erróneo.

**Bloqueo declarado:** sin (1) y (2) no se toca `declaradas`. Escribir dos o tres personajes a mano
sería deuda disfrazada de avance y rompería la regla de la plantilla.

## Lo que sí queda cerrado en este bloque

- `tools/passives-inventory.mjs`: instrumento permanente, con control inverso, que imprime las 370
  y sus cubos. Se vuelve a correr al cerrar cualquier cambio de este dominio.
- La fuente queda identificada sin ambigüedad: `codex.en.json → profiles[].entries[kind=passive]`.
- Queda descartado, con evidencia, el camino de declarar a mano.

## Deuda detectada y no tocada (es de otra sesión)

- `emTotal = base_eleMas + eleMas` y `base_eleMas` no existe (0 de 131). La fórmula vive en
  `derived`, que el plan asigna a la **sesión 2**. Se queda anotado, no se toca desde aquí.
- `characters.json` publica `ascension: 0` y `level: 1` para todos (es un catálogo). Afecta a la
  hidratación y es de la **sesión 1**.
