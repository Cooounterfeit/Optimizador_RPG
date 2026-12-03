# Estado del proyecto

Foto del trabajo en curso. Se actualiza al cerrar cada bloque, no al final de cada sesion.
Si algo de aqui contradice al codigo, manda el codigo: este archivo es una ayuda, no una fuente.

Ultima actualizacion: 2026-12.

---

## PUNTO DE RETOMA (leer esto primero)

**Lo ultimo que se estaba haciendo:** quitar los `base` de la plantilla para que los aportara
`characters.json`. **Se intento, rompio el equipo y se restauro.**

### Estado real, comprobado

| | |
|---|---|
| Plantilla | **129 KB**, 123/123 perfiles con `base` (28 campos) — **funciona** |
| `characters.json` | 50 KB en el CDN, **6 de los 28 campos**, **nadie lo usa** |
| Hidratacion | `hidratarPerfiles()` hecha, 8 tests, conectada en el provider |
| App | descarga solo `talents.json`; `characters` esta declarado pero no se consume |
| Tests | 1629 pasan · `check:genres` OK · typecheck web/core 0 |

### El siguiente paso, ya identificado y sin ambiguedad

Ampliar `extract-game-data.mjs` para leer **`upgrade.promote[].addProps`** de ambr.top y escribir
los 22 campos que faltan (elemento, arma, criticos, nivel, constelacion, talentos). Despues:
comparar campo por campo contra los 123 perfiles, y **solo si la diferencia es cero**,
`strip-profile-bases.mjs`.

Detalle completo en «`baseProfiles`: hidratacion lista, borrado BLOQUEADO».

### Lo que NO se debe repetir

Borrar un dato antes de comprobar que el sustituto lo cubre (error 34), y dar por bueno un cambio
porque `parsePackage` lo acepta (error 35). El orden obligatorio esta en el error 36.

---

## Entorno

- `ZenithOptimizer/` es la raiz del trabajo; **el producto esta en `Optimizador_RPG/`**.
- `ZenithOptimizer/genshin-optimizer/` — clon de GO, **solo lectura**. Fuente de datos y de
  comportamiento de referencia.
- `ZenithOptimizer/GOOD_solicitado.json` y `testfurina_*.json` — saves reales para probar.
- El servidor de la app final es `http://localhost:4200` (`npx nx run @zenith/web:dev`).
  **`demo/` es el prototipo archivado: no se usa.**

## Donde estamos

La plantilla de Genshin funciona y **calcula bien**. Falta devolverla a la arquitectura: hoy lleva
dentro datos que deberian viajar aparte.

Verificado con el GOOD real de Furina y objetivo `maxHp`:

| | ZO | GO | dif |
|---|---|---|---|
| HP | 58.534,5 | 58.410 | 0,21 % |
| ATK | 999,16 | 999,75 | 0,06 % |
| DEF | 892,3 | 892,01 | 0,03 % |
| CR | 37,8 % | 37,8 % | exacto |
| CD | 92,7 % | 92,7 % | exacto |

Misma arma (`The Dockhands Assistant` Lv.90), mismas cinco piezas.

---

## Lo que quedo hecho y verificado

### Datos de la plantilla

| Bloque | Estado |
|---|---|
| Curvas de mainstat de artefacto | 21 puntos por stat y rareza (antes 2) |
| Curvas de arma | 90 niveles, 253 de 256 armas |
| Pasivas de arma | 145 modeladas + 148 con nota de por que no |
| Catalogo de armas | 256 (cruce exacto contra Enka) |
| Codex | 253 armas, 122 perfiles, 50 sets |
| `stats[].displayAs` | 7 mapeos (hp → totalHp, atk → totalAtk, ...) |
| Validador | 0 errores, 4/4 autopruebas |

### Codigo

- `BuildRow` pinta el **derivado** cuando la plantilla lo declara. Antes mostraba 20.864 donde la
  vida era 53.590.
- `StatDefSchema.displayAs` añadido a `shared-types`.
- Tests: **1575 pasan**, 3 skipped, 166 archivos. Lint 0. Typecheck 0. `check:genres` OK.

---

## El flujo del producto (acordado)

```
1. El maestro crea y configura la plantilla              [existe]
2. Llama las herramientas para poblar datos              [A MEDIAS]
3. Guarda los datasets en Zenith_Optimizer_Datasets      [manual]
4. La plantilla los llama y se poblan                    [existe]
```

- **1 y 4 ya funcionan.** El editor web tiene `DatasetsEditor` con **previsualizacion de
  cobertura**: al pegar la URL de un dataset dice cuantos ids existen en la plantilla y cuantos no.
- **2 esta a medias.** La logica vive en `libs/` (bien), pero solo la llama la CLI. **Falta el
  panel "Datos" en la web**: subir archivo, ejecutar la transformacion, descargar el resultado.
- **3 es manual por decision.** La web genera el JSON y el maestro lo sube al repo. Se descarto la
  subida directa con token de GitHub: pedirle a un maestro un token con escritura y guardarlo en el
  navegador es una superficie de seguridad que no compensa.

## Fuente de datos: el datamine, NO otro optimizador

`genshin-db` (MIT, 500★) sobre `GenshinData`. **No se extraen datos de GO**: se estudia su
comportamiento, nada mas. GO omitia 13 sets y copiarlos habria sido heredar su decision.

Cobertura verificada con `tools/migrations/check-dataset-coverage.mjs`:

| carpeta | entradas | KB | |
|---|---|---|---|
| characters | 124 | 381 | |
| talents | 127 | 1.436 | **0 sin labels, 0 sin valores** |
| constellations | 127 | 424 | |
| weapons | 255 | 1.546 | |
| artifacts | 63 | 545 | |

Los nombres de talento ya vienen emparejados: `"Charged Attack DMG|{param5:F1P}"` con su
`parameters.param5` de 15 niveles. No hace falta parsear codigo de nadie.

**Verificado contra la fuente:** Furina, ataque cargado, nivel 1 = `0.74218`. Coincide.

## Estado del extractor (HECHO)

`tools/extract-game-data.mjs` + `tools/profiles/genshin.dataset.json`. **Generico**: toda la
traduccion entra por el perfil, no por codigo. Un juego nuevo es un perfil nuevo.

Publicado en el repo de datasets, commit `7403fd1`:

| carpeta | entradas | KB | normalizada |
|---|---|---|---|
| talents | 127 | 1.746 | si |
| constellations | 127 | 230 | si |
| artifacts | 63 | 41 | si |
| weapons | 255 | 518 | si |

**Los cinco datasets validan contra su esquema** (`libs/datasets/src/lib/schemas.ts`):

```
codex 253 · talents 127 · constellations 127 · artifacts 63 · weapons 255
```

**Tres bugs reales que hubo que corregir, ninguno visible por el recuento:**

1. **El perfil solo mapeaba `talents`.** Constelaciones, artefactos y armas se copiaban crudos.
   Pesaban 2.079 KB en vez de 518 KB y conservaban `effect2Pc`/`r1` en lugar de
   `bonuses`/`refinements`. El recuento era correcto y la forma no.
2. **`simples()` se esparcia despues de los campos calculados** y reescribia `effectName` con
   `undefined`, que desaparece al serializar: 10 armas perdian la clave y el consumidor no podia
   distinguir "sin pasiva" de "no se extrajo".
3. **El esquema exigia `number`** en los valores de refinamiento, que vienen como `"20%"`. El
   esquema describia lo que yo esperaba, no lo que hay.

**Herramientas nuevas**, todas genericas:

- `extract-game-data.mjs` — recorre la fuente segun un perfil y normaliza
- `tools/migrations/check-dataset-coverage.mjs` — mide la cobertura de la fuente antes de extraer
- `declare-game-datasets.mjs` — declara los datasets en la plantilla con hash real
- `verify-game-data.mjs` — compara el contenido extraido con la fuente

## Multiplicadores de talento por personaje (HECHO)

**El motor ya resuelve un contexto desde el dataset del personaje.** Antes solo
sabia constantes, asi que la plantilla cableaba la tabla de un personaje y la aplicaba a
todos los demas.

### El cambio en el motor (aditivo y opcional)

| pieza | que se anadio |
|---|---|
| `shared-types/context.ts` | `ContextSourceSchema` y `ContextValueSchema.from` |
| `shared-types/solve.ts` | `SolveRequest.talentValues` (opcional) |
| `core-engine/optimizer.ts` | `talentValueAt()` y la rama `from` en `contextValuesOf` |
| `datasets/talents.ts` | `talentsOf()`: traduce el dataset a `ruta -> serie` |
| `apps/web/OptimizerPage` | carga el dataset y pasa `talentValues` a la peticion |

Sin `from` ni `talentValues` el comportamiento es **identico** al anterior: 1629 tests
pasan, incluidos los 3 skipped de siempre.

### Un bug real que aparecio al probarlo

`talentValueAt` usaba el nivel como indice. El juego numera los talentos 1..15 y los arrays
0..14, asi que **el nivel 10 daba el valor del 11 y el 15 se salia del array**. Lo fijo el
test `talent-context.spec.ts` («el nivel 10 usa el indice 9»).

### Los hardcodeados eliminados

```
hitChargedBloom  -> ctx_ganyuBloomDmg    <- normal.Frostflake Arrow Bloom DMG
hitChargedFull   -> ctx_ganyuChargedDmg  <- normal.Frostflake Arrow DMG
furinaSalon      -> ctx_furinaSalonDmg   <- skill.Gentilhomme Usher DMG
bennettBurst     -> ctx_bennettBurstDmg  <- burst.Skill DMG
```

Verificado: el nivel 10 de Ganyu en el dataset da **2.304 y 3.9168**, que son exactamente
los **230.4 y 391.68** que la plantilla tenia cableados. Los numeros eran suyos.

Borrados tambien `context.values.charged_mult` y `bloom_mult` (eran sus defaults) y los
nodos del arbol de talentos con los porcentajes en la descripcion.

### Que NO es un dato de personaje, y se queda

- **Curvas de stat principal** (`nivel 8 -> 11.4%`): mecanica del juego.
- **Stats base por perfil** (`def: 47.864` de un personaje): ficha del personaje, es configuracion.
- **Constantes de reaccion** (Overloaded x2, Superconduct x0.5, `2.78·EM/(EM+1400)`): reglas del juego.

## `baseProfiles`: hidratacion lista, borrado BLOQUEADO

**Estado: la infraestructura esta hecha, el borrado esta bloqueado por un dato que falta.**

### Lo que ya funciona

- `libs/datasets/src/lib/hidratar.ts` — `hidratarPerfiles()` con **8 tests**.
  Empareja por nombre normalizado (los ids no coinciden: la plantilla usa `Aino`, el dataset
  `10000002`; se comprobo: 0 de 123 por id, 123 de 123 por nombre).
- Conectado en `OptimizerWorkspaceProvider`: hidrata antes de exponer `template`, asi que
  `teamContext`, la peticion y la hoja lo ven completo.
- `BaseProfileSchema.base` ahora es **opcional**; el validador avisa en vez de romper.
- `saveTemplate` guarda **sin** los `base`, para que una edicion no los vuelva a meter.

Verificado: hidratando, `Furina hp=1191.65 atk=18.9924` — identico a la fuente.

### El bloqueo: `characters.json` no tiene todos los campos

`base` llevaba **28 campos**; el dataset trae **6**.

| | |
|---|---|
| En el dataset | `hp`, `atk`, `def`, `curve_hp`, `curve_atk`, `curve_def` |
| **Se perderian** | `critRate_`, `critDMG_`, `eleMas`, `enerRech_`, `level`, `constellation`, `sel_physical`…`sel_dendro` (elemento), `wt_sword`…`wt_catalyst` (arma), `talent_auto/skill/burst` |

Al borrar los `base` sin esos 22 campos, el equipo dejo de aportar buffs
(`Variable desconocida "base_sel_physical"`) y las autopruebas cayeron de 4/4 a 0/4.
**La plantilla se restauro desde copia.** Hoy tiene 123/123 con `base` y 129 KB.

### Lo que falta para poder borrarlos

El extractor debe escribir esos 22 campos en `characters.json`. De donde sale cada uno:

| Campo | Origen |
|---|---|
| `sel_*` | del `element` del personaje (`Water` -> `sel_hydro: 1`) |
| `wt_*` | del `weaponType` (`WEAPON_SWORD_ONE_HAND` -> `wt_sword: 1`) |
| `level`, `constellation`, `talent_*` | constantes del juego: 1, 0, 1 |
| `critRate_`, `critDMG_`, `enerRech_`, `eleMas` | base del juego (5/50/0/100) **mas** la ascension |

**La ascension SI esta en la fuente.** Se verifica en `upgrade.promote`, que el extractor hoy
no lee:

```json
"upgrade": {
  "prop":    [ {HP}, {ATK}, {DEF} ],                    <- nivel 1 (esto si se lee)
  "promote": [ { "promoteLevel": 1,
                 "addProps": { "FIGHT_PROP_BASE_HP": 1021.73,
                               "FIGHT_PROP_CRITICAL": 0 } }, ... hasta promoteLevel 6 ]
}
```

El valor final de la estadistica de ascension es el de `promote[6].addProps[specialProp]`
(`specialProp` viene por personaje: Furina -> `FIGHT_PROP_CRITICAL`). Sumado al 5 base da sus
24.2 de critico.

**Hasta que el dataset los traiga, quitar los `base` rompe el equipo.** No se hace.

### El orden obligatorio para desbloquear

1. Ampliar `extract-game-data.mjs` para leer `promote.addProps` y escribir los 28 campos.
2. Regenerar `characters.json` y subirlo.
3. **Comparar campo por campo** contra los 123 perfiles actuales. **No borrar nada hasta que la
   diferencia sea cero en los 28.** Esto es exactamente lo que se salto y por lo que hubo que
   restaurar.
4. `strip-profile-bases.mjs`, validar (`parsePackage` **y** `validateTemplate`), autopruebas 4/4,
   y comprobar el equipo con los 3 aliados.

### Los tres hechos del codigo que condicionan esto

1. **`required` no hace nada.** Se declara (`shared-types/datasets.ts:25`), se edita y se pinta
   (`DatasetsEditor.tsx:38,125,279`) y **`libs/datasets` nunca lo lee**. Marcarlo no cambia nada.
2. **Un dataset que falla deja `status: 'error'` y `content: null`** (`useDataset.ts:90-92`). No
   lanza. Hay cache en IndexedDB (`:69-70`): una segunda visita sin red si funciona.
3. **`teamContext` lanza si falta `base`** (`team.ts:128`, `Object.entries(undefined)`).

## Lo que falta, por orden de impacto

### 1. Datasets fuera del repo, servidos por jsDelivr (HECHO)

**Decision tomada.** La plantilla es configuracion; el contenido (catalogo, codex) vive en un repo
aparte y se sirve por URL absoluta.

| Decision | Elegido | Por que |
|---|---|---|
| Donde vive el dataset | repo `Zenith_Optimizer_Datasets`, aparte | la comunidad hace PR, nosotros administramos; no puede romper el motor |
| Como llega a la app | URL directa, sin copia | cero pasos, la plantilla solo cambia de cadena |
| Host | `cdn.jsdelivr.net/gh/...@<commit>/...` | CDN real, cachea, sin rate limit duro, inmutable por commit |
| Si no carga | tolerar y avisar | el juego sigue usable sin textos (`useDataset` ya da `status: 'error'`) |

**Estado: publicado y verificado.**

```
repo   https://github.com/Cooounterfeit/Zenith_Optimizer_Datasets
commit cd45e313dda469861e074a627dbd5d75f4f0cbf21787f53d040ac59e82d2ec1f
  genshin/catalog.json   157,7 KB
  genshin/codex.en.json  805,6 KB
```

Medido contra el CDN real, no estimado:

| | Tamano cruzado | Carga |
|---|---|---|
| plantilla | 294 KB | mismo origen |
| catalogo | 157,7 KB | **168 ms** |
| codex | 805,6 KB | **77 ms** |
| segunda carga | — | **0 ms** (cache) |

`sha256` verificado byte a byte entre el CDN y el original. **Los dos coinciden.**

**Trampa que casi lo rompe:** git convierte LF a CRLF al hacer checkout en Windows, lo que cambia
los bytes y hace que `load.ts:139` rechace el dataset en todas las cargas. Se evita con
`datasets/.gitattributes` (`* -text`). Cualquier repo de datasets necesita ese archivo.

**La CSP se abrio solo a `cdn.jsdelivr.net`** (`apps/web/vite.config.mts`). Lo que lo hace seguro es
que el `sha256` de la plantilla se verifica ANTES de parsear: un archivo alterado en el CDN no se
carga.

**Pendiente de esta linea de trabajo:**
- Al actualizar un dataset: subir, sacar el commit nuevo, correr `tools/point-template-at.mjs`.

**Verificado en produccion, no por lectura.** `nx build` + `tools/serve-dist.mjs` (sirve el `dist`
con la CSP inyectada) + `tools/verify-dataset-browser.mjs`:

```
connect-src 'self' https://*.supabase.co https://cdn.jsdelivr.net
200  catalog.json  161436 bytes      <- descargado del CDN
violaciones de CSP: ninguna
Kunwu: SI                            <- arma que NO esta en la plantilla
```

**Tres falsos positivos que hubo que descartar antes de dar esto por bueno.** Cualquiera de ellos
habria "confirmado" algo falso:

1. **Buscar en pantalla "Amos", "Furina", "Gladiator", "Elegy", "Dockhand", "weaponAtk" no prueba
   nada:** los seis YA ESTAN en la plantilla (`baseProfiles`, `sets`). La prueba valida es un dato
   que solo exista en el catalogo remoto, y sobre todo **mirar la red**: si no hubo peticion, no
   hay nada que verificar.
2. **La ruta es `inventario`, no `inventory`:** la etiqueta visible esta en ingles y el segmento de
   URL en espanol (`sections.ts`). Navegar a la ruta equivocada da "Page not found" y el script
   concluye "no se descargo" sin haberse intentado.
3. **El catalogo lo pide la pestana "Catalog", no la pantalla de inventario.** Solo `CatalogPanel`
   monta `useInventoryCatalog`. Sin ese clic no se pide nada.

**Como se abre un archivo, que tampoco era obvio:** un `.zenith.json` NO es un optimizador
publicado. La ruta `/optimizer/<id>/...` responde "does not exist or is not published" porque la
app lista desde Supabase. El camino para un archivo es **"Open a file"** (`/abrir`).

**`raw.githubusercontent.com` no se usa:** no es CDN y tiene rate limit.

### 1b. Hecho ya: la plantilla es configuracion

De 970 KB a **294 KB**. Catalogo (158 KB) y codex (806 KB) fuera.

Herramientas nuevas, ambas genericas: `extract-catalog.mjs` y `extract-datasets.mjs`.

**Cuidado con el codigo que asumia el catalogo embebido.** Separarlo rompio 5 herramientas en
silencio (`apply-weapon-curve-stats`, `apply-extracted-passives`, `gen-weapon-passives`,
`weapon-atk-to-weaponatk`, `add-missing-weapons`) y dos generadores escribieron resultados vacios
sin fallar (`gen-codex` dejo el codex con 0 armas). Todas leen ahora por `tools/lib/template-io.mjs`,
que resuelve las dos formas. Un `?? {}` sobre `inventory.catalog` convierte "no encontre el
catalogo" en "el catalogo esta vacio", que es peor que fallar.

### 2. Logica de las tools fuera del `.mjs` (HECHO)

La transformacion vive en `libs/inventory/src/lib/transform/` como funciones puras, y `tools/`
es un adaptador de disco que las carga con `jiti`. 37 tests nuevos.

Asi el maestro puede ejecutarlas desde la web, que era el requisito. **Falta el ultimo tramo:**
el bloque "Datos" en el editor web que las invoque. Hoy solo las llama la CLI.

### 3. Multiplicadores de dano por personaje

La fuente existe y esta completa: `libs/gi/stats/src/allStat_gen.json` →
**`char.skillParam`, 137 personajes**, con `auto`/`skill`/`burst` tabulados por nivel de talento.

Hoy la plantilla usa los numeros del cargado de Ganyu cableados en `hitChargedFull`. Con esto
pasan a ser por personaje.

Cobertura: 122 de 123 perfiles (falta `Traveler`, que son 6 variantes y si estan en la fuente).

### 4. Higiene de herramientas

- `tools/migrations/add-missing-weapons.mjs` tiene `Enka` y `WEAPON_BOW → wt_bow` dentro. Debe recibirlos por
  argumento o archivo.
- `check-genres` no revisa `tools/`: es el hueco por el que pasaron 11 herramientas con Genshin.
- 7 migraciones movidas a `tools/migrations/`. Pendiente decidir si se borran.

### 5. La diferencia de 0,21 %

Queda abierta. GO suma ~20 puntos de ER que ZO no. Sin el desglose de GO (tooltip junto a Energy
Recharge) no se puede cerrar sin adivinar.

---

## Lo que NO hay que reabrir

- **El motor no tiene bug.** `totalHp = base_hp*(1+hp_/100)+hp` verificado al decimal. No tocar
  `libs/core-engine` por esto.
- **`leveling` si se aplica**: `ImportPanel` proyecta con `projectProfile` al importar un GOOD.
- **El podado por dominancia es correcto**: solo compara piezas con misma `domKey` y exige no ser
  peor en ningun eje. ZO explora 10.800 combinaciones frente a las 987.360 de GO porque **poda lo
  que no puede ganar**, y aun asi encuentra mas vida.
- **La decision de almacenamiento** (codex embebido vs Storage) sigue pendiente para el equipo.
  Genshin se publico con el codex embebido como solucion provisional.

---

## Reglas que no se negocian

- **Nada de produccion llama a `demo/`.** `demo/` es el prototipo archivado y no se despliega.
  Antes habia tres dependencias (`example-fixture.ts` y dos specs); los fixtures se movieron a
  `libs/core-engine/test-fixtures/` y los tests miran `apps/web/public`.
  Si algo del codigo necesita la demo, **se explica antes de hacerlo**.
- **La plantilla es configuracion, no datos.** Si un bloque crece cuando el juego publica
  contenido, no va en la plantilla.
- **Nada especifico de un juego en el codigo generico.** `check:genres` lo vigila, incluso en
  comentarios.
- **CERO numeros de personaje en la plantilla.** Ningun `if(skill_tal_charged == 5, 305.28, 0)`.
  Las formulas dicen COMO se calcula (`totalAtk * critMult * charged.dmg`); los numeros vienen del
  dataset por personaje. Hoy `objectives` sigue con los valores del cargado de un personaje
  cableados: **hay que eliminarlos todos**, no solo el que se detecte primero.
- **La receta de extraccion vive junto al dato**, no en el repo del codigo:
  `Zenith_Optimizer_Datasets/<juego>/profile.json`. La herramienta (`extract-game-data.mjs`) es
  generica y no asume rutas; la configuracion es del juego. Asi la comunidad corrige la extraccion
  en el mismo PR que el dato.

## Herramienta generica vs configuracion del juego

La distincion que evita el conflicto de "todo debe ser generico":

| | |
|---|---|
| `tools/extract-game-data.mjs` | **herramienta**: recorre y normaliza. Cero nombres de juego |
| `<juego>/profile.json` | **configuracion**: URLs, licencia y mapeo de campos |
| `<juego>.zenith.json` | **configuracion**: como se calcula el juego |

Una plantilla de Genshin es especifica de Genshin y no viola nada. Un perfil de extraccion igual.

**Hipotesis sin verificar:** ZZZ, Honkai Star Rail y otros juegos de HoYoverse comparten la forma
de datos (`combat1/combat2/combat3`, `{param1:F1P}`, `effect2Pc/effect4Pc`, `r1..r5`), asi que el
mismo `map` serviria casi tal cual. **No se ha comprobado contra otra fuente.** Antes de unificar
perfiles, verificar la forma real; un perfil compartido mal abstraido es peor que dos separados.

## Herramientas: donde esta cada cosa

```
tools/                  biblioteca de transformaciones del producto
tools/migrations/       migraciones de un solo uso, ya ejecutadas (Genshin)
```

Ninguna herramienta de `tools/` puede nombrar un juego. Si solo sirve para uno, va a `migrations/`.

---

## Donde estan los datos dentro del clon de GO

Evita inventar o scrapear. Todo esto esta en `ZenithOptimizer/genshin-optimizer/`:

| Dato | Ruta |
|---|---|
| Personajes: curvas, ascensiones, rareza, elemento | `libs/gi/stats/Data/Characters/<Clave>/data.json` |
| **Multiplicadores de talento, por nivel** | `libs/gi/stats/src/allStat_gen.json` → `char.skillParam` |
| Armas: stat principal, sub-stat, curva, `ascensionBonus` | `libs/gi/stats/Data/Weapons/<Tipo>/<Clave>/data.json` |
| **Curvas de crecimiento de arma** | `libs/gi/stats/src/allStat_gen.json` → `weapon.expCurve` |
| Mainstat de artefacto por nivel | `libs/gi/stats/Data/Artifacts/artifact_main.json` |
| Texto EN de personajes, armas y sets | `libs/gi/dm-localization/assets/locales/en/*_gen.json` |

`char.skillParam` cubre **137 personajes**; los 122 perfiles de la plantilla tienen dato (falta
`Traveler`, cuyas 6 variantes si estan, con otro nombre).

El submodulo `libs/gi/dm/GenshinData` esta **vacio**: no hace falta, los datos procesados de
arriba son suficientes. Y `ExcelBinOutput` (la DM cruda) no esta versionada: no depender de ella.

## Trampas ya resueltas (no repetirlas)

### La restriccion de armas y el reparto en hilos

`solveParallel` reparte el trabajo por una ranura, y `slotRestriction` es **un solo campo**: el
trozo escribia su propia restriccion y **borraba la del jugador**, asi que marcar 3 armas devolvia
una cuarta. Necesita **las dos** correcciones: el reparto solo parte dentro de lo permitido, y el
eje del reparto **es la ranura restringida** cuando existe.

Sin la segunda no basta: si el reparto elige un artefacto, la restriccion se pierde igual. Lo
cubren dos tests en `parallel.spec.ts`, verificados revirtiendo el arreglo.

### Verificar que un test atrapa el bug

Antes de dar por bueno un test de regresion: **revertir el arreglo y confirmar que falla**. En este
proyecto ha pasado dos veces que el test pasaba con y sin el cambio.

### Acotar el selector al verificar en el navegador

Buscar texto en `document.body` es incorrecto: incluye el propio selector de armas y las etiquetas
de ranura. Se contaron 17 "armas ajenas" que eran el selector. Leer **solo la zona de resultados**.

## Trampas del entorno

- **Vite sirve codigo viejo.** Si un cambio en `libs/` no aparece, limpiar `node_modules/.vite` y
  reiniciar con `--force`. No es el codigo.
- **Playwright abre perfil limpio.** IndexedDB no persiste: importar y comprobar debe ir en la
  misma ejecucion.
- **IndexedDB puede servir una plantilla vieja.** Si "no cargan las imagenes" o "no aparece el
  nivel", reabrir el `.zenith.json` para que reemplace por `gameId`.
- **PowerShell**: sin `&&`/`||`; usar `;` e `if ($?) {}`. La salida trae ruido CLIXML: filtrar con
  `Select-Object -First N`. Si un comando largo pierde la salida, repetirlo acotando.

## Como trabajar aqui

```powershell
npx vitest run --config vitest.config.mts        # suite completa
npx tsc -p apps/web/tsconfig.app.json --noEmit   # typecheck
node tools/check-genres.mjs                      # sin nombres de juego
node tools/recalc-selftests.mjs <zenith.json>    # tras cambiar numeros
```

Comentarios **en espanol, sin tildes**, explicando **por que**, no que. Tests junto al archivo
(`*.spec.ts(x)`). Validar la plantilla tras cualquier cambio de datos: los `selfTests` son la red
de seguridad.
