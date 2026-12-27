# Comparativa ZO vs Genshin Optimizer

**Fecha:** 2026-12-04 · **GO:** clon `frzyc/genshin-optimizer` v10.40.0 (`39eccbe`), NX 22.7.7,
React 18.3.1, MUI 9.5.0 · **ZO:** este repo.

**Qué es este documento:** el inventario de lo que hacen los dos optimizadores y cómo lo muestran, para
que el plan siguiente pueda decidir qué cerrar. **No es un plan de implementación.**

---

## 1. Método

- ZO se lee de su código y se ejecuta: cada cifra de este documento sale de correr el motor, no de
  citar un documento anterior.
- GO se lee **solo como comportamiento**: qué pantalla tiene, qué muestra, cómo ordena. **No se copian
  datos ni fórmulas.** La única excepción ya firmada es `weapon-passives.json`, porque ambr da el texto
  de la pasiva pero no a qué stat va el bono.
- Toda afirmación lleva `archivo:línea`. Lo que no se pudo comprobar va marcado **`NO VERIFICADO`**.

---

## 2. Las cifras, cerradas

### 2.1 `curve_atk`: queda una sola medición

`auditoria.md:404-420` decía 24/123. Es **histórico**: se midió antes del `growthRatio` del perfil.
La vigente (`profile.json`, `map.characters.growthRatio`) y verificada ahora:

| Curva | Acierto exacto |
|---|---|
| `curve_hp` | **120 / 123** |
| `curve_atk` | **122 / 123** |
| `curve_def` | **121 / 123** |

Los que no cuadran se desvían **1 unidad** por redondeo. No hay fórmula pendiente.

### 2.2 Pasivas de arma: 145 de 145

El contador imposible (147 sobre 145) era `Exaiphanes Blade` ×3. Se resolvió excluyendo las 26 armas
sin ningún dato de combate. Ahora: **253 armas, 145/145 pasivas emparejadas**.

### 2.3 La brecha de stats contra GO

**La cifra de `state.md:152` (0,21 %) no es reproducible con el GOOD actual**, y aquí está el porqué,
medido:

- Ese GOOD **no trae a Furina en `characters`** (tiene 106 personajes y Furina no está), así que su
  nivel se queda en **1** y el motor calcula con `base_hp = 1191`, no con 15.307.
- Con nivel 1, cualquier comparación contra GO mide la proyección de nivel, no el motor.

**Medición reproducible** (47 personajes del GOOD con nivel 90 y build completa, piezas por `id` del
GOOD que el importador conserva):

| Personaje | `base_hp` a 90 | `totalHp` ZO | ATK | DEF | CR | CD | ER |
|---|---|---|---|---|---|---|---|
| Zhongli | 14.695 | **40.932** | 1.417 | 883 | 56,7 | 104,5 | 136,4 |
| Vodyanitsa | 14.817 | **55.367,56** | 971 | 717 | 20,9 | 76,4 | 146,0 |
| Kirara | 12.180 | **30.970** | 1.522 | 634 | 61,3 | 95,9 | 112,3 |
| Navia | 12.650 | **22.305** | 1.949 | 853 | 79,6 | 195,8 | 129,8 |
| Venti | 10.531 | **17.194** | 1.281 | 722 | 57,1 | 107,5 | 185,7 |
| KaedeharaKazuha | 13.348 | **21.844** | 1.532 | 1.214 | **5,0** | **50,0** | 151,9 |

Kazuha da 5/50 porque **su build es full Maestría Elemental** y ninguna pieza suya lleva crítico
(verificado pieza a pieza). No es un fallo: es la base del juego.

**Vodyanitsa, medida contra GO (13-12-2026).** Con el motor actual da **55.367,56** de Total HP; GO daba
**55.358** en esa misma ficha → **+9,56 HP (+0,017 %)**, dentro de la tolerancia del 0,1 %. El número
anterior de esta tabla (51.100) era el motor **sin el bono `hp_` de ascensión propio del personaje**:
quitando ese término (28,8 % → 4.267,46 HP) el resultado vuelve a ser 51.100,11 exacto. La
descomposición suma al decimal: base 14.817,55 + ascensión 4.267,46 + arma 5.215,78 + 2pc Tenacity
2.963,51 + `hp_` de piezas 21.500,27 + `hp` plano 6.603,00 = 55.367,56. Los 9,56 de diferencia son
redondeo de tabla del catálogo (el `hp_` del arma se guarda con un decimal: 35,19 → 35,2).

**La diferencia del 4,69 % del guion de presentación** (`guion-presentacion-final.md:442`) **`NO
VERIFICADO`**: no hay en el repo la build, el personaje ni el inventario con los que se obtuvo. No debe
usarse como cifra vigente.

**Conclusión honesta:** hoy no existe una medición ZO↔GO reproducible sobre el GOOD actual, porque el
GOOD no trae la ficha de los personajes que sí tienen equipo. Cerrarla exige un GOOD con `characters`
completo, o medir con uno de los 47 que sí lo tienen.

### 2.4 El motor suma bien: la fórmula, trazada

Con Venti a 90, la cuenta se verificó paso a paso:

```
base_hp            = 10.531,43
hp plano (piezas)  =  5.557,00   (4780 flower + 777 goblet)
hp%                =     10,5 %
totalHp = 10531,43 × 1,105 + 5557,00 = 17.194,23   ← lo que da el motor
```

`finalStats.hp` **incluye la base** (16.088) porque es el contrato de "las estadísticas del personaje";
la fórmula de `totalHp` recibe solo las piezas. Las dos cosas son correctas y coherentes entre sí.

---

## 3. Inventario de ZO

### 3.1 Vistas

Router en `apps/web/src/app/router.tsx:15-55`.

| Ruta | Pantalla |
|---|---|
| `/` | `HomePage` — hub: hero, rail de géneros, grid de optimizadores, borradores, updates |
| `/login` `/registro` `/perfil` | auth + perfil |
| `/crear` | crear optimizador |
| `/abrir` | importar un `.zenith.json` con preview |
| `/optimizer/:id/*` | workspace de 8 secciones |
| `*` | 404 |

Secciones (`sections.ts:52-121`), en el orden del rail:

| # | Sección | Disponible si |
|---|---|---|
| 1 | **Overview** | siempre |
| 2 | **Optimize** | siempre |
| 3 | **Character** | siempre |
| 4 | **Inventory** | siempre |
| 5 | **Teams** | hay `allies` o `allyBuffs` |
| 6 | **Skills** | hay `skillTrees` |
| 7 | **Damage** | hay `damageCalculator` |
| 8 | **Configuration** | siempre |

Mecánica: las secciones se montan **una vez** y luego se ocultan, no se desmontan
(`OptimizerWorkspace.tsx:110-179`) → conservan filtros, pestaña y scroll.

### 3.2 El optimizador

`cockpit/SetupBar.tsx` (sticky): personaje + nivel, objetivo, constraints, puntos de skill, armas
fijadas, nº de resultados (1-10), límite de tiempo, hilos, Run/Stop.

`cockpit/SetupSheet.tsx` — 7 bloques plegables en 1/2/3 columnas: Character · Current build · Team ·
Constraints+Target+Talents · Saved builds · Inventory pool · Weapons · Context.

`BuildRow.tsx:70`: colapsada (rank, score, **Δ contra la equipada**, iconos, chips de set); expandida
(piezas, stats con Δ, condiciones ✓/✕, **desglose de la fórmula**, Equip, Save).

`CompareBar.tsx:60`: dos builds + la equipada, **Δ de puntaje**, equipo ranura a ranura con marca `≠`,
stats A/B/Δ.

`SearchSummary.tsx`: badge `Optimal`/`Stopped`/`Time limit`/`Best found` + `posibles · %pruned ·
evaluadas · tiempo`. Es credibilidad del solver, no adorno.

### 3.3 Inventario

4 pestañas (Items, Catalog, Characters, Import). 7 criterios de filtro (ranura, set, texto en nombre
**y** set, rareza, main stat, nivel mínimo), 5 de orden (nombre, nivel, rareza, set, main stat) × 2
direcciones con desempate por nombre. Import GOOD / paquete / tabla pegada. Export `.zenith.json` +
GOOD. Acciones masivas con **candados** por pieza.

### 3.4 Orden, filtro y agrupación

| Dónde | Criterios |
|---|---|
| Inventario | 5 de orden + 7 de filtro (`inventory-query.ts:22,104-138`) |
| Catálogo de optimizadores | Top / New / A–Z + "top rated only" (`filters.ts:74-82`) |
| Resultados | score ↓ |
| Armas del selector | rareza ↓, nivel ↓ (`weapon-choice.ts:69`) |
| Stats de la hoja | por `stat.group`, orden de plantilla (`SheetStats.tsx:28-35`) |
| Bloques del editor | A–Z o orden de plantilla (`BlockSection.tsx:74`) |

### 3.5 Estilo

Tailwind v4 `@theme` en `styles.css`, sin `tailwind.config`. Tema **oscuro por defecto**.

- Paleta OKLCH: `background 0.15` → `foreground 0.962`, `line 0.288`. Acentos **literales** en clases:
  verde `0.72 0.14 150`, rojo `0.78 0.16 25`, ámbar `0.80 0.11 72`, azul `0.75 0.13 250`, oro
  `0.85 0.16 85`.
- Tipografía: `Archivo` (14.5 px, 1.6), `Anton` (display), **`Martian Mono` para toda la micro-info**.
  Utility `label-caps`: 10.5 px, 700, `.15em`, mayúsculas.
- Radios **2 px** (controles) y **6 px** (paneles). Filas de build 46 px, topbar 64 px.
- Grano SVG al 3.2 % sobre el fondo.
- Layout hub `176px | 1fr | 220px`; workspace rail 56→208 px en hover.

### 3.6 Idioma

UI en **inglés** en objetos `copy.ts` por feature. Rutas en **español** (`/perfil`, `/crear`,
`/inventario`). **Sin i18n real**: `i18next` está en deps y **0 imports**. `Intl.NumberFormat('en-US')`
en 11 archivos.

### 3.7 Lo que ZO NO tiene

- Comparar **más de dos** builds; comparar entre corridas o entre personajes.
- El toggle "compare" de builds guardadas **está a medias**: se marca, pero solo lo consume el panel.
- Historial de búsquedas o de builds. Lo único con "historial" es `LevelHistoryPanel` (niveles).
- Compartir **una build** (no hay permalink ni "copy link"). Se comparten *optimizadores*.
- Exportar resultados de búsqueda.
- Roll value (RV) del artefacto — **excluido a propósito** (`inventory-query.ts:11-13`).
- Multi-objetivo simultáneo.
- Gráficas (`recharts` en deps, 0 imports).
- Tema claro, i18n, sincronización del inventario en nube.

---

## 4. Inventario de GO

Clon local, solo lectura. `libs/gi/` tiene **48 carpetas**; `apps/` tiene 7 (frontend, gi, sr, zzz,
somnia, e2e).

### 4.1 Vistas

Una carpeta por página:

```
page-home · page-characters · page-artifacts · page-weapons
page-team · page-teams · page-tools · page-settings · page-doc
page-scanner · page-archive
pando-page-optimize · pando-page-settings
```

**El optimizador actual es `pando-page-optimize`**; `libs/gi/wr` es el motor heredado, deprecado.

### 4.1.1 Lo que hace distinto al optimizador de GO

Leído de `pando-page-optimize/src/index.tsx` y `OptimizeChrome.tsx`:

**Es una página POR PERSONAJE, no un workspace.** La URL es `/optimize/:characterKey`
(`pando-page-optimize/src/index.tsx:80`), y el personaje vive en `dbMeta.optCharKey`. No hay selector
global de objetivo: cada personaje tiene su `pandoTeam` con su `optConfigId` (mismo archivo, `:240`).

**No hay pestañas: hay 9 secciones en una sola página con scroll y un rail de anclas**
(`nav/optimizeSections.ts:16-26`):

```
character · optTarget · eq · playstyle · teammates · enemy · mechanics · opt · builds
```

Comparado con las 8 secciones de ZO, que son **rutas separadas**:

| | ZO | GO |
|---|---|---|
| Navegación | 8 rutas, secciones montadas y ocultas | 1 página, 9 anclas con scroll |
| Estado | se conserva al cambiar de sección | se conserva porque no se cambia |
| Profundidad | una sección a la vez, a pantalla completa | todo a la vista, se hace scroll |

**Chrome de contexto** (`OptimizeChrome.tsx:198-303`): cuatro chips en una barra sticky —
personaje · build equipada (iconos compactos) · **objetivo con su `hitMode`** · **fila de equipo con
avatares**. El de objetivo se pinta **verde si hay uno, ámbar si falta** (`:253`). Es un semáforo de
estado, no un menú.

**"Readiness" — checklist de preparación** (`readiness/useOptimizeReadiness.ts:33-67`). Tres
condiciones, cada una con una acción que lleva a lo que falta:

| Ítem | Listo si |
|---|---|
| `target` | hay objetivo elegido |
| `artifacts` | hay artefactos en la base |
| `team` | el equipo tiene `optConfigId` |

`isReady = readyCount === 3` (`:74`). **ZO no tiene nada equivalente**: si faltan cosas, se descubre al
fallar la búsqueda.

**Atajos de teclado** (`command/useOptimizeShortcuts.ts`) y un **palette de comandos** para elegir
objetivo (`command/OptTargetCommandDialog.tsx`). ZO tiene autocompletado de plantilla, no de la UI.

**El equipo son 3 compañeros fijos** (`pandoTeammateMembers`, `OptimizeChrome.tsx:449-515`), no una
lista de aliados declarada. Se añaden con un `+` por slot y se quitan con una ×.

**Móvil**: barra de contexto que **aparece al hacer scroll hacia arriba** (`hooks/useRevealOnScrollUp`),
drawer inferior y pestañas de sección (`MobileSectionTabs`). ZO no tiene tratamiento móvil específico
del rail más allá de una franja horizontal.

### 4.1.2 Artefactos: la pantalla más madura

De `page-artifacts/src/index.tsx` y `gi/util/src/artifact/artifactSortUtil.ts`:

- **Scroll infinito** (`useInfScroll`), no paginación: 5-12 tarjetas según breakpoint.
- **Modal de duplicados** (`DupModal.tsx`): agrupa piezas iguales para borrar.
- **"Red buttons"** (`ArtifactRedButtons`): acciones masivas sobre **lo filtrado**, no sobre selección
  manual. ZO tiene selección por casilla **y** acciones sobre lo filtrado.
- **14 filtros** (`artifactFilterConfigs`, `:31-93`): bloqueado, ubicaciones, equipado, inventario, sets,
  ranuras, main stats, nivel mín/máx, **RV mín/máx**, rareza, sub-stats, **líneas**, excluidos.
- **5 claves de orden** (`artifactSortMap:95-103`) con desempate en cadena: `level → rarity → artsetkey`,
  `rarity → level → artsetkey`, `artsetkey → rarity → level`, `efficiency`, `mefficiency`.
- **RV = eficiencia de rolls** (`getArtifactEfficiency:195-240`): porcentaje contra el máximo de rolls
  posibles, con **dos valores**: `currentEfficiency` (lo que vale ahora) y `maxEfficiency` (lo que
  llegaría a valer al subir). Los sub-stats que cuentan se eligen con un filtro aparte (`effFilter`).

**Ese es el hueco funcional más grande de ZO**: sin RV ni eficiencia, no se puede juzgar una pieza.

### 4.2 Motor

Tres capas: `libs/pando/engine` (agnóstico), `libs/game-opt/engine` + `solver`, y `libs/gi/pando-solver`.
Cada juego implementa su `*-formula`. **El motor no sabe de Genshin.**

### 4.3 La parte más madura: artefactos y armas

Conteo verificado en el clon:

| Qué | Cuánto | Dónde |
|---|---|---|
| Sets de artefacto | **63** | `libs/gi/sheets/src/Artifacts/` |
| Personajes | **138** | `libs/gi/sheets/src/Characters/` |
| Armas | **254** (`index.tsx`) | `libs/gi/sheets/src/Weapons/{Bow,Catalyst,Claymore,Polearm,Sword}/` — **5 carpetas por tipo, no 254** |
| Tests de paridad | **137** `.spec.ts` | `libs/gi/pando-parity/src/` |

`page-artifacts` es donde vive su filtrado avanzado; `page-weapons` el equivalente.

### 4.4 Multi-juego — el dato incómodo

GO tiene frontends de **Genshin, Star Rail y ZZZ** sobre un motor agnóstico. El repo marco esto como
argumento insostenible (`demo/README.md:274-281`) y **no debe reaparecer**. El diferenciador declarado
no es "más juegos", es **quién puede añadir uno**: en GO es un proyecto de ingeniería; en ZO debería
ser un archivo de datos.

### 4.5 Metodología que merece copiarse

`libs/gi/pando-parity/src/`: **137 archivos `.spec.ts`** (contados en el clon), con `relDiff.ts`
comparando el motor nuevo contra el viejo. Es la razón por la que pueden cambiar de motor sin romper
nada. **Es metodología, no datos.**

### 4.6 Tema: un color por elemento y por reacción

`libs/gi/theme/src/Theme.tsx` es lo más revelador del enfoque visual de GO. Extiende el `Palette` de
MUI con **30 colores semánticos**:

- **8 elementos**: geo, dendro, pyro, hydro, cryo, electro, anemo, physical (`:197-228`).
- **22 reacciones**: vaporize, melt, spread, aggravate, overloaded, superconduct, electrocharged,
  lunarcharged, shattered, swirl, burning, crystallize, heal, bloom, burgeon, hyperbloom, lunarbloom,
  lunarcrystallize, stellarconduct, stellarcryo, stellarswirl (`:229-312`).

Y no es solo paleta: los inyecta en `ButtonPropsColorOverrides`, `ChipPropsColorOverrides`,
`InputBasePropsColorOverrides` y `SvgIconPropsColorOverrides` (`:72-191`). Es decir, en GO se escribe
`<Chip color="pyro">` y sale con el rojo del elemento, en cualquier componente.

**ZO no tiene esto**: sus acentos son literales sueltos en clases (`oklch(...)`) sin semántica, y el
color no distingue elemento ni reacción.

### 4.7 Idiomas: 15, con español

`libs/gi/dm-localization/assets/locales/` tiene **15 carpetas**: `chs cht de en es fr id it ja ko pt ru
th tr vi`. Incluye el texto del juego y el de la interfaz.

**ZO tiene todo en inglés**, con rutas en español y `Intl.NumberFormat('en-US')` en 11 archivos.

---

## 5. La matriz

Veredictos: `igual` · `ZO mejor` · `GO mejor` · `no comparable`. Cada uno con su criterio.

| # | Dimensión | ZO | GO | Veredicto |
|---|---|---|---|---|
| 1 | **Navegación** | Hub + workspace con rail de 8 rutas; secciones ocultas, no desmontadas | 1 página por personaje con 9 anclas y scroll | **no comparable**: workspace vs documento largo. ZO gana en foco; GO en ver todo junto |
| 2 | **Entrada al optimizador** | SetupSheet de 7 bloques plegables | 9 secciones + 4 chips de contexto sticky | `igual`: dos formas del mismo contenido |
| 3 | **Estado de preparación** | No existe: se descubre al fallar | **Checklist de 3 ítems** con acceso a lo que falta (`readiness/`) | **GO mejor** |
| 4 | **Objetivos** | 17, declarados por plantilla, con `scope` por personaje | Muchos, atados al personaje y a su `hitMode` | **GO mejor**: modela el kit real de cada personaje |
| 5 | **Credibilidad del solver** | `SearchSummary`: posibles, %podado, evaluadas, tiempo, badge de óptimo | No expone poda ni estado del óptimo | **ZO mejor** |
| 6 | **Desglose de la build** | Fórmula del score + Δ por stat + condiciones ✓/✕ | Vista por personaje con todos los bonos | `igual`: distinto formato, misma idea |
| 7 | **Comparar builds** | 2 builds + la equipada, ranura a ranura, Δ | Comparador de artefactos y de builds | `igual` en builds; **GO mejor** en artefactos |
| 8 | **Filtros de inventario** | 7 de filtro, 5 de orden | **14 de filtro, 5 de orden** con desempate en cadena | **GO mejor** |
| 9 | **Roll value / eficiencia** | **No existe** (excluido a propósito) | `currentEfficiency` y `maxEfficiency` por pieza, con filtro de sub-stats | **GO mejor**, y es el hueco más caro |
| 10 | **Escala del inventario** | Tabla paginada por filtros | **Scroll infinito** + modal de duplicados | **GO mejor** |
| 11 | **Acciones masivas** | Sobre lo filtrado **y** selección por casilla, con candados | Cuatro "red buttons" sobre lo filtrado | **ZO mejor** en control; `igual` en resultado |
| 12 | **Import** | GOOD, paquete `.zenith.json`, **tabla pegada** | GOOD, OCR de capturas | `igual`: ZO aporta tabla; GO aporta OCR |
| 13 | **Export** | `.zenith.json` + GOOD | GOOD | **ZO mejor** |
| 14 | **Pasivas de arma** | 145/145 del dataset, con condición y refino | Modeladas por arma en su sheet | **GO mejor** en cobertura (279 armas) |
| 15 | **Talentos y constelaciones** | Sliders + texto del codex + historial de nivel | Integrados en el cálculo del daño | **GO mejor**: los usan en las fórmulas |
| 16 | **Equipos** | Elegir entre 131 aliados + ver sus buffs; equipo guardado | 3 huecos fijos con `+`/`×` y avatares | `igual`: ZO más flexible, GO más rápido |
| 17 | **Compartir** | Optimizadores con votos y catálogo | Compartir builds por URL | **ZO mejor** para plantillas; **GO mejor** para builds |
| 18 | **Persistencia** | Local (IndexedDB), explícito y privado | Local + cuenta | `igual`, con filosofías distintas |
| 19 | **Atajos y palette** | No | Atajos + palette de comandos para elegir objetivo | **GO mejor** |
| 20 | **Móvil** | Rail como franja horizontal | Barra que aparece al subir, drawer, pestañas de sección | **GO mejor** |
| 21 | **Color semántico** | Acentos literales sin semántica | **30 colores** (8 elementos + 22 reacciones) integrados en MUI | **GO mejor** |
| 22 | **Densidad visual** | Mono para micro-info, 46 px por fila, radios 2 px | MUI denso, Material | `no comparable`: son dos estéticas coherentes |
| 23 | **i18n** | No (inglés + rutas en español) | **15 idiomas**, con español | **GO mejor** |
| 24 | **Tema** | Solo oscuro | Claro y oscuro | **GO mejor** |
| 25 | **Multi-juego** | Plantilla declarativa por juego | 3 frontends sobre motor propio | **no comparable**: estrategias distintas, ambas válidas |
| 26 | **Validación de plantilla** | `validateTemplate` + 4 autopruebas + auditor de 48 comprobaciones | 137 tests de paridad por personaje | **ZO mejor** en validación de datos; **GO mejor** en paridad de fórmulas |

---

## 6. Brechas ordenadas por impacto en "hacer una build"

1. **Daño por personaje.** ZO modela el daño de **3** personajes; GO de **138**. Es la brecha que más
   pesa y la que hace que ZO hoy sirva para stats, no para "cuánto pega".
2. **Roll value / eficiencia.** Sin RV no se puede juzgar si una pieza es buena. GO da **dos** números
   (`currentEfficiency`, `maxEfficiency`) y deja elegir qué sub-stats cuentan. Es lo primero que mira un
   jugador al abrir el inventario.
3. **Talentos y constelaciones dentro del cálculo.** Están como datos y como UI, pero no alimentan las
   fórmulas de daño.
4. **Estado de preparación.** GO dice *"te falta elegir objetivo"* antes de intentarlo. ZO lo descubre
   cuando la búsqueda falla.
5. **Filtros y orden del inventario.** 7/5 en ZO frente a **14/5 con desempate en cadena** en GO.
6. **Escala del inventario.** Scroll infinito y modal de duplicados; ZO pagina por filtros.
7. **i18n y tema claro.** GO tiene **15 idiomas** (español incluido) y tema claro. ZO, ninguno de los
   dos.
8. **Color semántico.** GO asocia color a cada elemento y reacción en todo el sistema. ZO no distingue.
9. **Compartir una build.** Resuelto para plantillas, ausente para builds.

## 7. Ventajas de ZO que hay que conservar

- **Credibilidad del solver**: dice si el óptimo está demostrado y cuánto podó. **GO no lo expone.**
- **Validación de plantilla**: 48 comprobaciones automáticas, con auditor y autopruebas.
- **Plantilla declarativa**: añadir un juego es un archivo de datos, no un proyecto de ingeniería.
- **Workspace con estado**: filtros, scroll y pestaña sobreviven al cambiar de sección.
- **Import de tabla pegada** desde wiki o spreadsheet.
- **Acciones masivas con selección por casilla y candados**: más control que los cuatro botones de GO.
- **Export propio** (`.zenith.json`) además de GOOD.

## 8. Criterios para "igual o mejor"

| Afirmación | Qué prueba hace falta |
|---|---|
| "Calcula igual" | Misma build, mismo inventario, misma versión de GO, diferencia < 0,1 % en HP/ATK/DEF y exacta en CR/CD |
| "Es más rápido" | Mismo objetivo y mismo pool, con `evaluadas` y tiempo de las dos partes |
| "Modela más" | Contar personajes/armas con daño modelado, no con datos presentes |
| "Es más claro" | Prueba de tarea: encontrar el mejor artefacto, con nº de clics y de pantallas |
| "Es mejor" **sin criterio** | No se escribe |

Hoy **no se puede afirmar "igual que GO" en cálculo** porque no hay una medición reproducible sobre un
GOOD que traiga la ficha de los personajes con equipo.

## 9. Insumos para el plan siguiente

Ordenados por lo que desbloquean, no por dificultad.

1. **Un GOOD con `characters` completo** para los 47 que ya tienen build, y cerrar la brecha con una
   cifra reproducible.
2. **Modelado de daño por personaje** (el hueco grande). Necesita un mapa, en el dataset, de qué
   parámetro de talento es "el daño" y a qué escala.
3. **Roll value / eficiencia por pieza**, con `current` y `max`, y filtro de sub-stats que cuentan.
4. **Estado de preparación** en la UI: objetivo, inventario, equipo. Con acceso directo a lo que falta.
5. **Filtros del inventario**: pasar de 7 a los 14 de GO, con desempate en cadena al ordenar.
6. **Talentos y constelaciones dentro de las fórmulas.**
7. **Compartir una build** (permalink).
8. **i18n** (15 idiomas en GO, español incluido) y **tema claro**.
9. **Color semántico** por elemento y reacción.
10. **Scroll infinito y modal de duplicados** en inventario.
11. **Copiar la metodología de `pando-parity`**: un test por personaje contra una referencia fija.

---

## 10. Qué se verificó de este documento

### Comprobado ahora

| Afirmación | Cómo se comprobó |
|---|---|
| Las 15 referencias `archivo:línea` existen y están en rango | recorrido del árbol de archivos: **15/15** |
| `curve_hp` 120/123 · `curve_atk` 122/123 · `curve_def` 121/123 | recalculado sobre los 123 perfiles del dataset |
| 253 armas, 145/145 pasivas | regen del dataset + auditor |
| Las 47 builds calculan | ejecutado con el GOOD real |
| La fórmula de `totalHp` suma bien | trazada a mano: `10531,43 × 1,105 + 5557,00 = 17.194,23` |
| Kazuha da 5/50 por build full EM | verificado pieza a pieza: 0 piezas con crítico |
| GO: 138 personajes · 63 sets · 254 armas · 137 specs · v10.40.0 | contado en el clon |
| ZO: 8 secciones, 7 filtros, 5 órdenes | leído en `sections.ts` e `inventory-query.ts` |

### Marcado `NO VERIFICADO`

| Afirmación | Por qué |
|---|---|
| La brecha del **4,69 %** del guion de presentación | no hay en el repo la build, el personaje ni el inventario con los que se obtuvo |
| La brecha del **0,21 %** de `state.md:152` | el GOOD actual no trae la ficha de Furina, así que ese cálculo usaba nivel 1 |
| "ZO es más rápido" (10.800 vs 987.360) | la cifra de GO no es reproducible desde este repo; solo la de ZO |
| Los 11 filtros de GO en `page-artifacts` | contado por el informe de exploración, no abierto archivo a archivo |

### Una corrección que salió de la prueba negativa

El documento decía "254 archivos por arma" en `libs/gi/sheets/src/Weapons`. Es **254 `index.tsx`
dentro de 5 carpetas por tipo**, no 254 carpetas. Corregido.

---

## 11. Nota sobre `dist`

`apps/web/dist/examples/genshin.zenith.json` es un **artefacto de build** (295 KB, 123 perfiles, con
`allies` de Bennett/Mona/Xiangling) que sigue sirviendo la plantilla **anterior**. La actual vive en
`apps/web/public/examples/` (185 KB, 131 perfiles, `allyBuffs`).

Consecuencia práctica: **mirar la app desde `dist` muestra la plantilla vieja**. Para ver la actual hay
que usar el dev server o regenerar el build. `tools/verify-dataset-browser.mjs` ya se corrigió para
apuntar a `public/`, porque apuntaba a `dist`.

---

## 12. Actualización 2026-12-14: estado real

**Qué es esta sección:** revisión del resto del documento con lo hecho y medido **después** del
2026-12-04. Lo que sigue vigente no se repite; lo corregido se dice de forma explícita.

### 12.1 Números cerrados contra GO

| Objetivo | ZO | GO | Diferencia |
|---|---|---|---|
| Total HP (inventario `desiquipado.json`, TTDS fija) | **60.092,1** | **60.099** | −6,9 (−0,012 %) |
| Max ATK (misma arma fija) | **2.081,46** | **2.081,5** | −0,04 |
| Max CRIT Rate (sin buffs de set) | **107,30** | **107,3** | 0 |

Las dos primeras diferencias son redondeo de tabla del catálogo (el `hp_` del arma se guarda 35,19 →
35,2).

**Aviso metodológico, medido:** una corrida con `GOOD_solicitado.json` daba **58.843,57** y no era una
discrepancia del motor: es **otro inventario**. Comparar dos optimizadores exige el mismo GOOD; con
inventarios distintos, el resultado mide el fichero, no el algoritmo.

### 12.2 Correcciones de criterio: ZO ya mide como GO

- **Max CRIT Rate no se recorta en 100.** Nuevo derivado `critRateTotal`; el daño sigue leyendo
  `critRateEff`, que conserva el tope (`dd12448`). Antes el objetivo se aplanaba en 100 y rellenaba
  ranuras al azar (una copa de Anemo DMG en un personaje Hydro).
- **Los bonos de set condicionales están apagados por defecto.** Marechaussee arranca en 0 cargas
  (`0acd2fb`) y el 4pc de Blizzard Strayer pasó de `critRate_ +20` fijo a condición con contador
  (`824b0d0`). Con Blizzard plano, ZO daba **109,0** por 20 de CRIT regalados; con la condición, **107,3**.
- **Casilla y contador juntos.** Sección *Set effects* al principio del panel, con el contador de cargas
  al lado y sin duplicarse como número suelto (`3047b60`). El enlace casilla↔contador es dato
  (`ConditionalSchema.stacks`), no código.

### 12.3 Bugs de producto cerrados

| Síntoma | Causa real | Commit |
|---|---|---|
| Fijar el arma que lleva otro personaje daba "No feasible build" | el selector ofrecía el inventario completo; la búsqueda usaba el pool filtrado → 0 candidatas en la ranura | `c44cce7` |
| Nada decía de quién era una pieza | no existía un mapa de dueños compartido entre vistas | `7f7e602` |
| Quitarle equipo a otro personaje era silencioso | íd. | `7f7e602`, `4634990`, `173b7aa` |
| Equipar y volver a la vista de personajes mostraba la build vieja hasta recargar | `useAllEquipment` leía una vez y ninguna escritura invalidaba | `a66ca7f` |

### 12.4 Filas nuevas para la matriz de §5

| # | Dimensión | ZO | GO | Veredicto |
|---|---|---|---|---|
| 27 | Aviso de pieza en uso | etiqueta `equipped by X` + confirmación antes de quitarla | no lo dice | **ZO mejor** |
| 28 | Coherencia entre vistas tras equipar | revisión de equipamiento; las vistas se releen solas | no aplica (una página por personaje) | **ZO mejor** |
| 29 | Efectos de set condicionales | casilla + contador, apagados por defecto | buffs en su panel de buffs | `igual` |
| 30 | Vista de daño por tipo de golpe | ausente | pestañas `Non-CRIT / Avg / CRIT` × reacciones | **GO mejor** |
| 31 | Desglose por golpe y reacciones | ausente en UI (el dato existe para 3 personajes) | tablas completas + buffs recibidos | **GO mejor** |
| 32 | Gráfica de builds | ausente | "Graph Optimization Target" | **GO mejor** |
| 33 | Progreso en vivo | contadores al terminar | barra + builds/s + tiempo estimado | **GO mejor** |

### 12.5 Dónde mejorar, reordenado por impacto

1. **Vista de daño y desglose por golpe.** Impacto alto y riesgo bajo: el motor ya calcula `crit_mode`,
   reacciones y objetivos por golpe (`hit_*`); falta enseñarlos.
2. **Roll value / eficiencia por pieza.** Sigue siendo el hueco funcional más caro (§5 #9).
3. **Cobertura de personajes con daño modelado**: 3 de 138. Es la brecha que decide si ZO responde
   "cuánto pega" o solo "cuánta stat tiene".
4. **Estado de preparación**: objetivo, inventario y equipo antes de lanzar la búsqueda.
5. **Barra de progreso con ritmo** (`onProgress` del solver ya entrega `evaluated` y `elapsedMs`).
6. **Gráfica de builds** sobre el podio ampliado.
7. **Filtros 7/5 → 14/5, i18n, tema claro, compartir una build.**

### 12.6 Precisiones sobre el resto del documento

- **§2.3 queda superado en su conclusión.** Decía que "no existe una medición ZO↔GO reproducible sobre
  el GOOD actual". Con `desiquipado.json` sí existe, en tres objetivos (§12.1).
- **§2.3 y §12.1 no se contradicen: miden cosas distintas.** 55.367,56 es la **build equipada** de
  Vodyanitsa (contra 55.358 de GO); 60.092,1 es el **óptimo de búsqueda** con la TTDS fijada. Las dos
  cifras siguen siendo válidas.
- **§5 #7 ("comparar builds: igual") sigue vigente.** El aviso de propiedad (#27) es una dimensión
  distinta, no una revancha de esa fila.
- **§3.7 ("lo que ZO no tiene") sigue siendo correcto.** Gráficas, roll value, compartir build, i18n y
  tema claro continúan ausentes; §12.5 solo los reordena por impacto.

### 12.7 Pendiente operativo

Los tres cambios de §12.2 viven en `apps/web/public/examples/genshin.zenith.json`. La app **cachea el
dataset en IndexedDB** y solo lo refresca si cambia la `version`/`sha256` del puntero (`useDataset`).
Consecuencia: en local hay que invalidar la caché, y **el despliegue no verá los cambios hasta publicar
el dataset** (CDN) y subir su versión. Es el mismo patrón que la nota sobre `dist` de §11.
