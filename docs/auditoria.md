# Auditoría: defectos e inconsistencias

Registro de lo que está mal, con evidencia medida. **No es un plan de trabajo**: es el mapa de
terreno para no volver a tropezar con lo mismo.

Última pasada: 2026-12-03. Método: recorrer los archivos y ejecutar comprobaciones, no leer y
suponer. Cada fila lleva el número o el comando que la respalda.

**Las 15 cifras de este documento se re-verificaron contra los archivos** después de escribirlo
(armas, entries, curvas, pasivas, duplicados, perfiles de codex, perfiles de plantilla): todas
cuadran.

### Cobertura: qué se midió y qué no

| Archivo | Medido | Método |
|---|---|---|
| `characters.json` | Sí | claves, `typeof`, cobertura de `sel_*`, duplicados |
| `talents.json` | Sí | entries, firmas de `abilities`, 15 niveles por param |
| `constellations.json` | Sí | entries, 6 niveles, nombres repetidos |
| `artifacts.json` | Sí | entries, bonos 2pc/4pc, cruce con la plantilla |
| `weapons.json` | Sí | entries, nombres únicos, duplicados, ids |
| `catalog.json` | Sí | entries, curvas, stats, pasivas, claves únicas |
| `codex.en.json` | Sí | profiles/items/sets, cruce con `characters` |
| `weapon-passives.json` | Sí | armas, reglas, emparejamiento con el catálogo |
| `profile.json` | Sí | claves declaradas vs claves leídas por el extractor |
| `libs/core-engine` | Sí | `optimizer`, `leveling`, `validate`, `references` |
| `libs/inventory` | Sí | `catalog`, `entries` |
| `libs/datasets` | Sí | `load`, `hidratar` |
| **El CDN en vivo** | Parcial | solo hashes, en una pasada; no re-verificado después |
| **La salida numérica de `solve()`** | **No se pudo** | ver nota abajo |

**Nota sobre `solve()`:** el paquete de ejemplo (`genshin.zenith.json`) tiene

```
template: 123 perfiles, 50 sets, 6 slots, catalogUrl declarado
items:    0
```

Con `items: []`, `solve()` devuelve `{ builds: [], stats: {} }` para cualquier objetivo — no es un
fallo, es que no hay piezas que combinar. Por eso la auditoría **no puede validar el resultado del
optimizador con este archivo**: solo `projectProfile`, que no depende del inventario.

Para cerrar ese hueco hace falta un paquete con items reales (el GOOD de `GOOD_solicitado.json`
sirve) o cargar el catálogo del CDN y expandirlo a inventario.

### El auditor tiene su propia prueba

`tools/audit-selftest.mjs` construye un dataset **sano** y otro **roto a propósito**, y comprueba
que el auditor distingue uno de otro. 9 casos:

```
A  dataset sano                  -> exit 0, SIN FALLOS
B  duplicado de arma             -> AUD-DUP-01
C  variable ausente en todas     -> AUD-VAR-01
C2 variable ausente en UNA sola  -> AUD-VAR-03   <- falso negativo que tenía el auditor
D  variable no numerica          -> AUD-VAR-02
E  catalogo sin sha256           -> AUD-URL-02
F  falta un archivo              -> AUD-DATA-01
G  conflicto de pasivas          -> AUD-CROSS-02
H  clave del perfil sin leer     -> AUD-PROF-01
```

**Por qué existe:** el auditor se dio por bueno porque *encontraba* defectos en los datos reales.
Nunca se probó que **dejara de encontrar** uno al quitarlo. Al escribir el test apareció que
comparaba las variables contra `entries[0]` **solo**: una variable ausente en cualquier personaje
que no fuera el primero pasaba desapercibida. Ahora también detecta las parciales.

Se ejecuta con `npm run test:audit`.

---

## Cómo usar este documento

- Antes de tocar un archivo de datos, mirar su sección.
- Antes de decir "ya funciona", buscar aquí la comprobación correspondiente.
- Si algo de aquí deja de ser cierto, **se borra la fila**, no se marca como resuelto: un
  documento que acumula historia deja de ser un mapa.

---

## 1. Archivos y dónde viven (verificado)

```
ZenithOptimizer/
├── Optimizador_RPG/                     repo de la APP (git: Cooounterfeit/Optimizador_RPG)
│   ├── apps/  libs/  docs/
│   └── tools/         23 scripts + 17 en migrations/
│
└── Zenith_Optimizer_Datasets/           repo de DATOS (git, clon aparte)
    ├── .gitattributes   ← critico: `* -text`, sin el el sha256 no cuadra en Windows
    ├── README.md
    └── genshin/        9 archivos
```

**Regla de reparto:** `tools/` va con la **app** (son programas). Los `.json` van con los **datos**.
`profile.json` va con los datos porque es la receta **de ese juego**.

Movido en esta sesión: `Optimizador_RPG/datasets/` **no debe existir**. Estaba dentro del repo de
la app y en `.gitignore`; se movió a un clon del repo de datos.

---

## 2. Inventario de los 9 archivos de datos

| Archivo | KB | Forma | Fuente declarada | Fecha |
|---|---|---|---|---|
| `artifacts.json` | 28 | entries=63 | ambr | sí |
| `catalog.json` | 169 | kind+entries=342+curves=90 | **NO** | **NO** |
| `characters.json` | 121 | entries=138 | ambr | sí |
| `codex.en.json` | 947 | profiles=125 items=277 sets=63 | **NO** | **NO** |
| `constellations.json` | 282 | entries=136 | ambr | sí |
| `profile.json` | 6 | about+source+fetch+map | ambr | n/a |
| `talents.json` | 1949 | entries=138 | ambr | sí |
| `weapon-passives.json` | 34 | about+count+rules+entries | **genshin-optimizer** | **NO** |
| `weapons.json` | 561 | entries=279 | ambr | sí |

**Única dependencia ajena a ambr: `weapon-passives.json`.** Son 145 armas / 192 reglas. Ambr da el
texto de la pasiva pero no a qué estadística va cada bono. Verificado: 107 de 110 bonos mencionan
su stat en el texto de ambr y 108 contienen el valor de R1.

---

## 3. Quién consume qué (verificado en código)

Peticiones reales de la app (`useDataset` y `loadInventoryCatalog`):

| Archivo | Consumidor | Línea |
|---|---|---|
| `talents.json` | `OptimizerPage` | `:126` |
| `codex.en.json` | `CharacterSheetPage` | `:80` |
| `characters.json` | `OptimizerWorkspaceProvider` | `:132` |
| `catalog.json` | `useInventoryCatalog` | `:44` |
| `weapons.json` | **nadie en runtime** | materia prima del extractor |
| `artifacts.json` | **nadie en runtime** | materia prima del extractor |
| `constellations.json` | **nadie en runtime** | duplicado del codex |
| `weapon-passives.json` | **nadie en runtime** | materia prima del extractor |
| `profile.json` | **nadie en runtime** | receta del extractor |

`constellations.json` se creó **antes** de migrar el codex, cuando el codex venía de GO y no cubría
a los personajes nuevos. Hoy el codex cubre los 125 perfiles y el panel de constelaciones
(`ConstellationsPanel.tsx:33`) lee `codex.profiles[clave]`. **Es residuo.**

Lo único que aporta `constellations.json` y el codex no: el `id` (`10000005-pyro`) que distingue
los 14 Traveler. La plantilla hoy tiene **1** Traveler (`id=Traveler`), así que no se usa.

---

## 4. Defectos de datos (9 medidos)

### ALTA

**A1 · `weapons.json` tiene un arma repetida 3 veces.**

```
279 entradas, 277 nombres unicos
"Exaiphanes Blade" x3   ids: 11521, 390002, 390003
```

Son ids distintos (prototipo/evento) con el mismo nombre visible. **Consecuencia:** el catálogo usa
el **nombre** como clave, así que esa arma aparece 3 veces (ver A2).

**A2 · `catalog.json` hereda el duplicado.**

```
clave repetida x3: "Exaiphanes Blade"
342 entradas, 340 claves unicas -> 1 solo grupo repetido
```

Un catálogo con claves repetidas rompe `entries.find()`: devuelve la primera y las otras dos son
inalcanzables. Es el único duplicado que hay en todo el catálogo (verificado sobre los 342).

**A3 · El contador de pasivas no cuadra.**

```
catalogo con bono: 147
weapon-passives:   145
```

147 > 145 es imposible: son las 3 `Exaiphanes Blade` menos 1.

**A5 · Entre las 26 armas sin stats, una está repetida.**

```
26 entradas sin weaponAtk.base, 25 nombres distintos
"Exaiphanes Blade" x2 dentro de ese grupo
```

Es el mismo duplicado de A1, pero conviene saber que cae justo en el grupo que no calcula: esa arma
aparece dos veces **y ninguna de las dos tiene stats**.

**A4 · `sel_physical` falta en el dataset y la plantilla la usa.**

```
plantilla:  123/123 perfiles la tienen   (valor 1 en Eula, Freminet, Razor, Xinyan)
dataset:      0/138 entradas
```

`profile.json:53` declara `"noElement": "sel_physical"` y **ningún script la lee**
(`grep noElement tools/extract-game-data.mjs` → vacío). La fórmula `dmgBonus` la usa en
`base_sel_physical`.

### MEDIA

**M1 · 26 armas sin `weaponAtk.base`.** Son variantes (`X - Sublimation`) y objetos de evento. El
catálogo viejo **tampoco** las tenía con datos: no se pierde nada, pero aparecen como elegibles y
calculan sin stats.

**M2 · `characters.json` tiene 14 entradas llamadas `Traveler`.** No es un defecto: son variantes
por elemento. Pero cualquier emparejamiento por nombre las confunde; hay que usar `id`.

**M3 · `curve_def` apunta a la curva de HP, en los 138.**

```
curve_def usa GROW_CURVE_HP_*:     138 de 138
curve_def usa GROW_CURVE_ATTACK_*: 0
curve_atk usa GROW_CURVE_HP_*:     0
```

El extractor copia `upgrade.prop[].type` por `propType`, pero **DEF toma el `type` del prop de HP**.
Puede ser correcto (en el juego HP y DEF comparten familia de curva) o puede ser un error de
extracción: **no está determinado**. Lo que sí es seguro es que hoy la plantilla guarda un número
por personaje, así que este cruce no llega a propagarse. Es relevante porque, si se generan las
`curve_*` desde el nombre, este dato es el que se trasladaría.

Relacionado: es la explicación más probable de que `curve_def` cuadre en 120 de 123 y `curve_atk`
solo en 24 — al ATK se le está aplicando una curva que no es la suya.

**M4 · 13 sets del dataset NO están en la plantilla.**

```
plantilla:  50 sets
dataset:    63 sets (ambr)
faltan:     13
```

Son: `Resolution of Sojourner`, `Brave Heart`, `Defender's Will`, `Martial Artist`, `Gambler`,
`Adventurer`, `Lucky Dog`, `Traveling Doctor`, `Thundersoother`, `Thundering Fury`, `Prayers for
Illumination`, `Prayers for Destiny`, `Prayers for Wisdom`.

En sentido contrario no falta ninguno: **los 50 de la plantilla tienen datos**. Pero un set que ambr
conoce y la plantilla no declara **no se puede equipar ni puntuar**: es el mismo hueco que los
personajes nuevos, aplicado a sets.

> Nota: una versión anterior de esta fila decía "contradice a `state.md`, que afirma que se
> corrigieron los 2pc vacíos". **Eso no está en `state.md`** — comprobado: la palabra "Prayers" no
> aparece en ese documento. Fue una atribución inventada al redactar la auditoría. Se deja escrito
> porque es exactamente el error que este documento debe evitar.

**M5 · Cuatro sets con `four` vacío, todos del mismo grupo.**

`Prayers for Illumination / Destiny / Wisdom / Springtime`: `two` con texto, `four` en `""`. No es
un defecto de extracción si esos sets no tienen bono de 4 piezas, pero **el catálogo los escribe en
`bonuses.four` como cadena vacía** en vez de omitir la clave, así que la UI no puede distinguir
"sin bono de 4" de "bono no extraído".

**M6 · Un personaje de `talents.json` no tiene `burst`.**

```
firmas de abilities: 2 distintas
  normal,skill,punch   <- la esperada
  normal,skill         <- una entrada sin burst
```

Es una firma legítima (hay personajes sin definitiva), pero conviene saberlo antes de asumir que
todo perfil tiene las tres habilidades: `talentsOf` devolvería `undefined` para `burst`.

**M7 · `profile.json`: 2 de sus 33 bloques no los lee nadie.**

```
map.characters.noElement   <- declarado, y el extractor no lo usa (es la causa de A4)
map.codex.about            <- texto de documentacion, no configuracion
```

`noElement` es el que importa: se ve como una capacidad soportada y no lo está. `codex.about` es
inocuo pero debería ir en `about`, no en `map` (donde todo lo demás es configuración ejecutable).

**M8 · `map` y `fetch` no coinciden, y no está explicado.**

```
fetch:  characters, weapons, artifacts
map:    characters, weapons, artifacts, codex, catalog
```

Es **correcto por diseño** — `codex` y `catalog` no se descargan, se **componen** de las otras tres
ramas — pero `profile.json` no lo dice, así que se lee como un error: parece que faltan dos `fetch`.
Un campo `composed: ["codex", "catalog"]` o una línea en `about` lo haría evidente.

**M9 · El catálogo no tiene campo `id` en ninguna entrada.**

```
342 entradas, 0 con campo `id`
```

La clave es el **nombre visible**. Por eso el duplicado de A1/A2 es estructuralmente irreparable sin
cambiar el esquema: dos armas con el mismo nombre no se pueden distinguir. El dataset de origen
(`weapons.json`) **sí tiene `id`** (11521, 390002, 390003); el catálogo lo descarta.

---

## 4b. Calidad del CONTENIDO (no solo de la forma)

Todo medido sobre los archivos, no sobre una muestra.

### Limpio

| Comprobación | Resultado |
|---|---|
| Textos del codex revisados | **5240**, ninguno con etiquetas HTML (`<color…>`, `<strong>`) |
| Con `{paramN}` sin resolver | **0** |
| Con `\n` literal en vez de salto | **0** |
| Textos vacíos | **0** |
| Números revisados (stats, armas, talentos) | **50624**, 0 NaN, 0 infinitos, 0 negativos |
| Integridad cruzada | characters→talents 0 faltan · characters→codex 0 · weapons→codex.items 0 · artifacts→codex.sets 0 |
| `codex.items` vs `weapons` | **277 = 277** |
| `codex.sets` vs `artifacts` | **63 = 63** |
| `weaponAtk.base` de arma | rango **23,2 – 49,1**, 0 fuera de lo razonable |
| Ascensión de arma monótona | **0** armas con la serie decreciente |

El extractor limpia el marcado de ambr correctamente: `0` etiquetas en 5240 textos.

### Verificado y NO es defecto

**Cuatro grupos de personajes comparten `hp`/`atk`/`def` exactos:**

```
1002.97 | 19.59 | 62.95   -> Razor, Kaveh
1039.12 | 14.99 | 38.89   -> Baizhu, Sigewinne
1030.32 | 17.81 | 62.95   -> Kuki Shinobu, Yaoyao
 911.79 | 17.81 | 57.23   -> Candace, Manekin, Manekina y los 14 Traveler
```

Se comprobó contra ambr: **los valores son idénticos en la fuente**. No es un error de mapeo ni de
hidratación: en el juego esos personajes comparten la misma plantilla de stats base. Se deja escrito
para que nadie lo "arregle" creyendo que es un fallo.

### Lo que sigue sin poder verificarse

**Los stats a nivel 90 no se pueden comprobar contra el dataset**, porque el dataset solo guarda el
**nombre** de la curva (`GROW_CURVE_HP_S5`), no el número. La única forma es `projectProfile` sobre
la plantilla, que sí lo tiene. Es otra cara de A4/M3: la fuente da el nombre, el motor necesita el
número.

### BAJA

**B1 · `codex.en.json` y `catalog.json` no declaran `source` ni `generatedAt`.** Los otros siete sí.
Ambos se generan de ambr; sin el campo no se puede auditar su procedencia leyéndolos.

---

## 5. Defectos de integridad

**I1 · El catálogo no verifica `sha256`.**

`loadInventoryCatalog` (`libs/inventory/src/lib/catalog.ts:34`) descarga la URL y valida el esquema,
pero **no comprueba el hash**. Y el esquema del puntero (`catalogUrl`) **no tiene campo `sha256`**:
no es que se olvide compararlo, es que no hay dónde declararlo (verificado en
`libs/shared-types`: `extensions.inventory` acepta `catalogUrl` y nada más).

Consecuencia: la CSP se abrió a `cdn.jsdelivr.net` justificándolo con que el hash da integridad.
**Esa justificación no cubre al catálogo.**

**I1b · En los datasets, la verificación es opcional.**

`load.ts:137` dice `if (ref.sha256) { ... }`. Si un dataset no declara `sha256`, **se carga sin
comprobar nada**. Los seis de hoy sí lo declaran, pero el código no lo exige: un `datasets` nuevo
sin hash pasa en silencio.

**I2 · La plantilla apunta a un commit que no tiene los datos nuevos.**

```
plantilla -> @d065672 (hace 8h)
```

Comparación de hashes (local vs lo que sirve el CDN):

| Archivo | Local | CDN | |
|---|---|---|---|
| characters | `7fd6361bd57e` | `863bdd93566b` | distinto |
| codex | `5d9ca53517c5` | `c74edfbaa198` | distinto |
| weapons | `7cc33f6f03c9` | `330b9885aeb8` | distinto |
| talents | `b62dc9dee4be` | `b62dc9dee4be` | igual |
| constellations | `1d54c4b44011` | `1d54c4b44011` | igual |
| artifacts | `ca425330fed8` | `ca425330fed8` | igual |
| catalog | `276d934051ab` | `8f3fc36e8ecf` | distinto |

Y `weapon-passives.json` **devuelve 404** en ese commit: no está publicado.

---

## 6. Lo que la plantilla usa vs lo que el dataset da

Barrido **recorriendo el árbol** (no enumerando a mano): 47 fórmulas, 18 variables `base_*`.

| Variable | Plantilla | Dataset | Efecto si se hidrata |
|---|---|---|---|
| `hp`, `atk`, `def` | número | número | OK |
| `critRate_`, `critDMG_`, `eleMas`, `enerRech_` | número | número | OK |
| `sel_anemo`…`sel_dendro` (7) | número | número | OK |
| `sel_physical` | número | **ausente** | bono físico a 0 en 4 personajes |
| `curve_hp`, `curve_atk`, `curve_def` | **número** | **string** (`"GROW_CURVE_HP_S5"`) | **lanza** `Variable desconocida` |

`hidratarPerfiles` copia solo `typeof === 'number'`, así que los 3 strings se descartan sin avisar.

**Qué es `curve_hp` (verificado, con la cobertura exacta):**

```
curve_hp = (stat a nivel 90 / stat a nivel 1) - 1
```

Comprobado sobre los **123 perfiles**, no sobre una muestra:

| Curva | Cuadra | De |
|---|---|---|
| `curve_hp` | **120** | 123 |
| `curve_def` | **120** | 123 |
| `curve_atk` | **24** | 123 |

Furina: `1191.65 × (1 + 11.845215) = 15307`, que es exactamente lo que devuelve `projectProfile` a
nivel 90. **No es un multiplicador de nivel**: es el incremento total, y `growth` lo reparte en 89
pasos (`base_hp * curve_hp / 89`).

**Lo que NO está resuelto:** `curve_atk` solo cuadra en **24 de 123**, mientras HP y DEF cuadran en
120. Hay algo distinto en el ATK que no está entendido. **No inventar la fórmula.**

> Corrección: una versión anterior de este documento decía que HP cuadraba y extrapolaba el resto.
> Medido sobre los 123, HP cuadra en 120, no en 123. La afirmación vaga escondía 3 excepciones.

---

## 7. La plantilla de hoy funciona (línea base, no romperla)

```
validateTemplate(plantilla actual) -> 0 errores, 0 avisos, autopruebas 4/4
projectProfile a nivel 90         -> 6/6 personajes
   Furina 1192 -> 15307     Eula 1030 -> 13226     Ganyu 763 -> 9797
   Albedo 1030 -> 13226     Razor 1003 -> 11962    Aino 939 -> 11201
```

Cualquier cambio se compara contra esta tabla. Si estos números cambian, el cambio los rompió.

---

## 8. Herramientas (40 archivos: 23 en `tools/`, 17 en `migrations/`)

### Rotas: 5 herramientas no arrancan

Se ejecutó cada herramienta sin argumentos y se comprobó qué hace. **5 revientan antes de
llegar a su guarda de uso**, con `ERR_MODULE_NOT_FOUND`:

| Herramienta | Importa | Que no existe |
|---|---|---|
| `migrations/add-missing-weapons.mjs` | `./lib/template-io.mjs` | `migrations/lib/` |
| `migrations/apply-extracted-passives.mjs` | `./lib/template-io.mjs` | idem |
| `migrations/apply-mainstat-curves.mjs` | `./lib/lib.mjs`, `./lib/template-io.mjs` | idem |
| `migrations/apply-weapon-curve-stats.mjs` | `./lib/lib.mjs`, `./lib/template-io.mjs` | idem |
| `migrations/normalize-mainstat-curves.mjs` | `./lib/lib.mjs`, `./lib/template-io.mjs` | idem |
| `migrations/weapon-atk-to-weaponatk.mjs` | `./lib/template-io.mjs` | idem |

**9 imports rotos.** Causa: al mover las herramientas de `tools/` a `tools/migrations/`, sus
`./lib/…` siguieron apuntando a `migrations/lib/`. Los archivos reales están en `tools/lib/`:

```
tools/lib/lib.mjs           EXISTE
tools/lib/template-io.mjs   EXISTE
tools/migrations/lib/       no existe
```

El arreglo es `./lib/` → `../lib/` en esos 9 imports. **No se ha hecho** (esta auditoría no arregla).

**Por qué importa poco en la práctica:** son migraciones ya ejecutadas. Pero significa que
`add-missing-weapons` —que necesitaría el flujo si ambr añade armas— **no se puede ejecutar** sin
arreglarlo antes.

### Otras dos con problemas

| Herramienta | Qué pasa |
|---|---|
| `recalc-selftests.mjs` | importa `libs/core-engine/src/lib/optimizer.js` (con `.js`); el fuente es `.ts` |
| `verify-game-data.mjs` | busca `datasets/genshin/…`, ruta que ya no existe en el repo de la app |

### Resto: correcto

```
41 herramientas ejecutadas sin argumentos
  28 se comportan bien      (24 salen con 1 y dicen "Uso:", 4 son de solo lectura y salen con 0)
   9 tienen import roto
   2 dependen de servicio externo (build-erd -> docker, serve-dist -> puerto)
   1 sale con 2 (upload-game-assets, con motivo claro)
   1 sin salida (verify-dataset-browser, necesita navegador)
```

**Con dependencia de GO (1):**

| Archivo | Qué lee |
|---|---|
| `tools/migrations/extract-weapon-passives.mjs` | las fórmulas de GO (`ownBuff.premod…`) |

Es **migración**, no flujo: su salida (`weapon-passives.json`) está versionada y el flujo normal
solo lee ese JSON.

**Con rutas que ya no existen (1):**

| Archivo | Problema |
|---|---|
| `tools/verify-game-data.mjs` | `readFileSync('datasets/genshin/${p}')` — esa ruta ya no está en el repo de la app |

**Huérfanas en `tools/`: 10 de 23.** Ningún `package.json`, doc ni workflow las menciona. Las 17 de
`migrations/` es esperable (son de un solo uso, ya ejecutadas):

```
build-erd, canonical-names, declare-display-derivations, detach-talent-hardcodes,
embed-catalog, embed-datasets, extract-weapon-curves, gen-assets, gen-weapon-passives,
upload-game-assets
```

> Corrección: una versión anterior decía "43 archivos / 26 huérfanas / 9 en tools". El recuento
> real es 40 (23 + 17) y 10 huérfanas en `tools/`. Los números anteriores estaban inflados por
> scripts temporales sin borrar.

---

## 9. Trampas del entorno (ya costaron tiempo)

| Trampa | Qué pasa |
|---|---|
| `PowerShell 5.1` lee `.md` como ANSI | reescribe el archivo con mojibake. **Editar con `edit_file`, no con `Set-Content`** |
| `Select-String -Recurse` no existe en 5.1 | devuelve vacío y parece "no hay coincidencias". Usar `grep` |
| `git add -A` mete archivos ajenos | se colaron un `.docx` de la universidad y `datasets/` |
| `npx vite-node` en `.mts` | si el script lanza, el mensaje sale como error de PowerShell |
| `compare 61 KB con 129 KB` | uno con indentación y otro sin: porcentaje falso |
| Un contador > total | siempre es un hallazgo, nunca un redondeo |

---

## 10. Reglas que esta auditoría deja

1. **Un número imposible (147 de 145) es un defecto**, no ruido.
2. **Un `sha256` que falta es un agujero**, aunque el archivo cargue.
3. **Un string donde va un número se descarta en silencio** al hidratar. Comprobar `typeof`.
4. **Las claves repetidas en un catálogo** hacen inalcanzable todo lo que va después de la primera.
5. **"El dataset es más completo" no significa que cubra lo que las fórmulas piden.** Pero cuidado
   con la resta: 138 entradas frente a 123 perfiles **no son 15 personajes de diferencia**. De las
   138, **14 son `Traveler`** (variantes por elemento). Los personajes realmente ausentes de la
   plantilla son **2**: `Manekin` y `Manekina`.
6. **Un archivo sin `source` es un archivo que no se puede auditar.**
