# Personajes: pasivas, y por qué no se pueden declarar a mano

Fecha: 2026-12-10 (rev. 2) · Sesión 3 · Rama `feat/curva-nivel-real`

Documento de cierre del bloque de investigación del dominio **personajes**. Las cifras están
medidas sobre `Zenith_Optimizer_Datasets` y sobre la plantilla publicada. Cada una lleva el
comando que la produce.

> **Rev. 2.** La primera versión daba 112 pasivas "sin clasificar" y lo atribuía a que *"la forma
> del texto no es una tabla"*. Era falso, y lo destapó un "revísalo de nuevo": 34 de esas 112 sí
> llevaban una frase de bonus de stat, y de las 78 restantes casi todas eran **el mismo patrón con
> el orden de palabras invertido** (`Max HP is increased by 6%`). El fallo era del regex, no del
> texto. Cifras y conclusión corregidas abajo (el patrón final reconoce 40 bonus de stat, no 34:
> también cubre la stat escrita antes del verbo).
>
> **Rev. 3.** Tres más: **ningún** personaje queda sin ficha de codex (0 de 138; los 138 son 125
> nombres porque `Traveler` se repite 14 veces); "sin números" era falso (**84 sin cifra útil + 9
> stat plano**); y de las 40 de "bonus de stat" **ninguna** es un `statId` portable (23 son de
> equipo). La tabla de reparto anterior tampoco sumaba 40.

## Contraste plan ↔ realidad

| El plan decía | Lo medido |
|---|---|
| "pasivas A1-A4 **están descritas en el dataset**" | Cierto, pero **no en `characters.json`**: ese archivo no tiene `passives` (0 de 138). Están como **texto** en `codex.en.json`. |
| "`declaradas` cubre **solo Zhongli**" | **Falso: cubre 2** (Zhongli y Alhaitham). |
| "el trabajo es traducirlas a `declaradas`" | **No**: `taste.md` prohíbe que la plantilla crezca con cada personaje. |
| "hueco: 1 de 131" | **2 de 131** perfiles con efectos declarados. |

## Lo medido

### Dónde viven las pasivas

```
characters.json   -> id, name, element, weaponType, rarity, base        (sin pasivas)
talents.json      -> id, name, abilities{normal,skill,burst}.params      (solo números de golpe)
codex.en.json     -> profiles[<nombre>].entries[] con kind: "passive"    (texto)
```

`codex.en.json` ya está declarado en la plantilla (`datasets.codex`) y la app lo descarga, **pero
solo lo usan la hoja de personaje (`CharacterSheetPage.tsx:80` → `ConstellationsPanel.tsx:33`) y el
editor**. Ni el motor ni el optimizador lo tocan: un `grep` completo de `\bcodex\b` en `libs/` y
`apps/` no devuelve ninguna lectura desde la ruta de cálculo.

### Cobertura

| | |
|---|---|
| Entradas en `characters.json` | 138 |
| Nombres únicos | **125** (las variantes del Traveler comparten nombre) |
| Perfiles en el codex | 125 |
| Personajes **sin** ficha de codex | **0** |
| Pasivas (`kind: "passive"`) | **370** |

La cobertura por nombre es completa: no hay ningún personaje sin texto.

### Reparto de las 370

`node tools/passives-inventory.mjs`:

| Cubeta | Cuántas |
|---|---|
| Sin cifra útil (energía, segundos, niveles, CD: 58 con cifras no-Stats + 26 sin cifra) | 84 |
| Daño, con condición explícita | 81 |
| **Pendientes de una gramática de verdad** | **65** |
| No daño (stamina, cocina, expediciones, curación) | 61 |
| Bonus de stat porcentual (ATK, CRIT, EM, ER, DEF, HP) | 40 |
| Daño, sin condición aparente | 30 |
| **Stat plano sin `%`** (EM +125, +80, +50) | **9** |

El rótulo anterior —"sin ningún número"— era falso: **67 de esas 93 sí traen cifras**. Nueve son
stat plano (`Elemental Mastery of nearby party members by 125`), y ninguna de esas nueve es del
portador sin más: Albedo, Sucrose y Heizou dan EM **al equipo**, Tighnari a sí mismo con condición,
y Sandrone es una fórmula (`+8 EM por cada 100 ATK`, tope 160).

### Lo que las 65 enseñan

No son ambiguas: son **el mismo patrón con el orden invertido**, que un regex por delante no ve.

```
Yelan, Turn Control .... "Yelan's Max HP is increased by 6%/12%/18%/30%"
Gorou, Heedless ........ "all nearby party members' DEF is increased by 25%"
Rosaria, Regina ........ "Rosaria's CRIT Rate increases by 12%"
Yae Miko, Enlightened .. "will increase Sesshou Sakura DMG by 0.15%"
```

Un parser con sujeto + verbo + valor (en cualquier orden) las resuelve. Un regex de "verbo antes
de la stat" las deja fuera **sin fallar**, que es el peor modo: 65 huecos silenciosos.

Lo que sí es genuinamente difícil, y está entre esas 65:

- **Varias magnitudes en un párrafo.** `Kanten Senmyou Blessing` (Ayaka) da stamina **y** 18 % de
  Cryo DMG; `Devotion` (Noelle) da escudo, curación y un umbral.
- **Fórmulas de escalado**, no `statId`: Zhongli (`1.39 %` / `1.9 %` / `33 %` del HP máximo, en
  tres golpes distintos), Nahida (tasa por punto de EM con dos topes), Furina (HP → bono por
  miembro de la banda).
- **Aporte al equipo**: Gorou, Hu Tao, Kujou Sara, Yelan. El bono no es del portador.

## Por qué no se declaran a mano

1. **`taste.md`**: *"un personaje nuevo no añade líneas... ningún número de personaje queda
   cableado"*. `declaradas` es números de personaje dentro de la plantilla: añadir 125 fichas
   convierte configuración en contenido.
2. **El dato no está en la ruta de cálculo.** El codex se descarga bajo demanda para la pestaña de
   constelaciones; el motor ata el contexto a un `Float64Array` de forma síncrona en `buildLayout`
   (`optimizer.ts:536-545`), sin ningún punto donde esperar una descarga.
3. **La forma no es homogénea, y "bonus de stat" no significa "declarable".** De las 40 de esa
   cubeta, **ni una sola es un `statId` fijo y portable**. Reparto por la marca que la domina
   (cada entrada en una sola fila, suma 40):

   | Marca dominante | Cuántas | Ejemplo |
   |---|---|---|
   | Equipo (bono a aliados) | 23 | Gorou: *all nearby party members' DEF +25 %* |
   | Condición | 5 | Xiangling: *picking up a chili pepper increases ATK by 10 %* |
   | Cargas | 4 | Zhongli: *Shield Strength +5 %, stacks up to 5* |
   | Escalado | 3 | Yelan: *Max HP +6/12/18/30 % según tipos del equipo* |
   | Enemigo | 2 | Lisa: *opponents' DEF −15 %* |
   | Sin marca | 3 | ver abajo |

   Las 3 sin marca tampoco salvan la regla: `Whispering Flame` (Flins) es **escalado** que el
   patrón no ve (*EM +8 % of his ATK*, tope 160); `Every Arrow Finds Its Target` (Amber) es el CRIT
   de un golpe concreto, no una estadística; y `Steady Breathing` (Chongyun) es velocidad de
   ataque, que la plantilla no tiene.

## Lo que falta, y de quién depende

Para calcularlas sin cablearlas en la plantilla:

1. **El codex disponible en la ruta de cálculo** (sesión 1: carga de datasets).
2. **Una gramática de efecto declarada en la plantilla** (`etiqueta → statId`, mismo patrón que el
   extractor de efectos de arma de la 3.3): "increases X by N %" es genérico; "ATK" lo declara el
   autor.
3. **Un inventario curado y probado**: las 370, una a una, con las 65 leídas. Cada falsa
   interpretación, test.

**Bloqueo declarado:** sin (1) y (2) no se toca `declaradas`. Escribir dos o tres personajes a mano
sería deuda disfrazada de avance.

## Lo que queda cerrado

- `tools/passives-inventory.mjs`: instrumento permanente con **control inverso**, que imprime las
  370 y sus cubetas. Se corre al cerrar cualquier cambio de este dominio.
- Fuente identificada sin ambigüedad y cobertura verificada: **0 personajes sin ficha**.
- Descartado con evidencia el camino de declarar a mano.
- **Lo ya declarado está completo y verificado.** Zhongli tiene las tres magnitudes de su A4
  (1,39 % / 1,9 % / 33 % del HP máximo, en normal-cargado-descendente, skill y definitiva) **y** el
  RES −20 % del escudo; Alhaitham tiene su A2 (0,1 % por punto de EM total, tope 100). Contrastado
  con el texto del codex y con los números del desglose de GO (`568.86`, `777.57`, `13505`). El
  hueco del dominio es el resto de personajes, no un error en estos dos.

## El único fallo del audit: `AUD-VAR-03` no es un defecto

`node tools/audit.mjs` cierra con un fallo:

```
[AUD-VAR-03] 8 variables solo estan en parte de los perfiles
  physical_dmg_: 1/138, pyro_dmg_: 2/138, ... dendro_dmg_: 2/138
```

**No es un defecto de datos.** Las ocho claves aparecen exactamente en los personajes cuyo stat de
**ascensión** es ese bono, con el valor del juego:

| Clave | Personajes | Valores |
|---|---|---|
| `physical_dmg_` | Razor | 30 |
| `pyro_dmg_` | Klee, Yanfei | 28.8 / 24 |
| `hydro_dmg_` | Tartaglia, Kokomi | 28.8 / 28.8 |
| `electro_dmg_` | Beidou | 24 |
| `cryo_dmg_` | Diona, Aloy | 24 / 28.8 |
| `anemo_dmg_` | Sucrose, Heizou, Lynette | 24 |
| `geo_dmg_` | Ningguang, Zhongli, Albedo, Gorou, Kachina | 24 / 28.8 |
| `dendro_dmg_` | Tighnari, Alhaitham | 28.8 |

El resto de personajes no tiene la clave porque su ascensión da ATK %, CRIT, EM o recarga. Y **ausente
se lee como 0**, no como error: `baseValue` (`shared-types/src/lib/base.ts:38-40`) devuelve `0` si la
clave no existe o no es finita, e `hidratarPerfiles` (`libs/datasets/src/lib/hidratar.ts:105-112`)
solo copia claves numéricas, así que no inventa un 0 donde el dataset no lo trae.

La regla del audit pide que **toda** variable de fórmula exista en **todas** las entradas. Para un
stat que es específico del personaje, eso no se puede cumplir sin escribir 136 ceros. **Es de la
sesión 1** (dueña de `tools/audit.mjs`): o la regla distingue "falta" de "cero", o el dataset emite
los ceros explícitos. Desde aquí solo queda medido y documentado.

## Deuda detectada y no tocada (es de otra sesión)

- `emTotal = base_eleMas + eleMas` y `base_eleMas` no existe (0 de 131). Vive en `derived`, que el
  plan asigna a la **sesión 2**.
- `characters.json` publica `ascension: 0` y `level: 1` para todos (es un catálogo). Es de la
  **sesión 1**.
- La medición previa de 370 pasivas ya existía en `docs/contraste-plan-dano.md:364`; este documento
  la confirma y la desglosa, no la descubre.
