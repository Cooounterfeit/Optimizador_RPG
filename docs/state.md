# Estado del proyecto

Foto del trabajo en curso. Se actualiza al cerrar cada bloque, no al final de cada sesion.
Si algo de aqui contradice al codigo, manda el codigo: este archivo es una ayuda, no una fuente.

Ultima actualizacion: 2026-12-27 (rama `fix/arma-fijada`, PR #59).
Ultimo bloque cerrado: **artefactos al 100 % (59/59 con 4pc), Lunar/Stellar, utilitarios y Prayers, suite web verde con sharding**.

## 2026-12-27 · Punto de reanudacion (leer esto primero)

**Rama / commits**
- Rama `fix/arma-fijada`, todo pusheado; PR #59 abierto (https://github.com/Cooounterfeit/Optimizador_RPG/pull/59).
- Ultimos commits: `84219b6` (cobertura 59/59), `47f316e` (objetivos utilidad/Prayers), `f731ac9` (directo Lunar/Stellar), `287d1ad` (useEquipment + specs), `44b64da` (poda de particiones), `9b792b4`, `de882aa`, `7c57336`, `2d4a8b5`.
- Repo separado `Zenith_Optimizer_Datasets`: commit local **`aa94d0e` SIN push** (`genshin/reactions.json` + README). Ojo: `genshin/profile.json` tiene un cambio previo sin commitear ajeno a esta sesion. No se ha subido version/CDN (pedido del usuario: no subir hasta estar satisfecho).

**Hecho y verificado**
- **Artefactos**: 59/59 sets con 4pc del dataset modelados (100 %; los 4 Prayers no tienen 4pc, fuera de cobertura). 41 objetivos en la plantilla. Sets de utilidad con objetivos propios (energy/CD/heal), Prayers 1pc con reduccion de afliccion. Lunar/Stellar indirecto (`reaction_lunar_charged`, `reaction_lunar_crystallize`, `reaction_stellar_swirl`) y directo via `talentVars.hitKinds` + `formulaDeGolpeDirecto` en `hit-objectives.ts`. Datos de formulas en `Zenith_Optimizer_Datasets/genshin/reactions.json` (Fandom rev. 2225085, CC BY-SA, contrastado KQM). Resto de sets (2pc/4pc) modelados en lotes previos (ver abajo).
- **Motor**: `partitionBySets` solo enumera sets con piezas en `req.items` (fin de decenas de particiones identicas). `evaluar` con `objectiveIds`, cache de parseo de formulas, worker evaluate 1 objetivo.
- **App**: inventario rediseñado (tarjetas GO, Cards/Compact/List en Dexie, rail con filtros, chips, slider RV, estado, duplicados, set desplegable, multis de stats, iconos 63/63 desde Enka), optimizador con ficha 1d, vistas instantaneas, 1b (presets, ancla, impacto, chips), plots, checklist, progreso, filtro nivel. `useEquipment` ya no pisa su estado optimista al notificar su propio guardado.
- **Tests**: librerias verdes (shared-types, datasets, core-engine 499, inventory). Suite web con sharding `npx vitest run --shard=1/2` + `--shard=2/2`: **78+78 archivos, 573+603 tests verdes** (~2-4 min por shard); shard 2 reporta `Errors 1` de infraestructura Vitest (`Timeout calling "onTaskUpdate"`), sin asserts fallidos. El comando unico `nx run @zenith/web:test` tarda ~13-15 min (timeout >10 min); usar sharding. `validateTemplate` 0 errores; `sets-cobertura.spec` 4/4; paridad 29/29.

**Aproximaciones / limites declarados**
- Reaccion indirecta Lunar/Stellar: calculo de **un solo portador**; faltan pesos multi-contribuyente 0.6/0.3/0.05/0.05 y CRIT del mayor -> requiere pasar contribuciones de aliados como contexto (la app ya tiene `allyBuilds`; sin cambios en core-engine).
- Viridescent Venerer: Swirl +60 % modelado; RES shred -40 % via contexto manual `char_res_shred` (el motor no distingue elemento del shred).
- Echoes proc es casilla (`echoesBuff`), no probabilidad; Gladiator/Wanderer son casillas manuales de tipo de arma; reparto de equipo Lunar no modelado (arriba).
- Algunos valores/interpretaciones: Vourukasha 50 % a 5 stacks; Gilded Dreams contadores manuales; Maiden solo `incHealTotal`; Ocean-Hued Clam aproximado.

**Estado por dominio (talentos, constelaciones, personajes, armas)**
- **Personajes**: plantilla con 131 `baseProfiles`; dataset `characters.json` con 138 entradas (todos los nombres del dataset estan cubiertos por los perfiles). Declaradas: solo 5 efectos de personaje en 3 perfiles (Zhongli `a4`, Alhaitham `a2/c6`, Eula `c1/c4`).
- **Talentos**: `talents.json` 138 entradas; objetivos por golpe generados por `hit-objectives.ts` (no se escriben a mano); `talentVars.hitAbilities` (charged/plunge) y `talentVars.hitKinds` (directos Lunar/Stellar) ya en la plantilla; 41 objetivos fijos + golpes generados. Pendiente: revisar escalado/pasivas de personajes nuevos al actualizar.
- **Constelaciones**: `constellations.json` 136 personajes / 816 entradas; 256 candidatas con porcentaje; **252 sin revisar** (triage inicial de 13 simples en `docs/constelaciones-diff.md`/sesion; p.ej. Flins C4 ATK +20 %, Tighnari C1 charged CRIT con `critMult_charged`). Solo 5 efectos declarados (arriba). GO solo como contraste si el usuario lo aprueba para constelaciones.
- **Armas**: `catalog.json` 316 entradas / 253 armas (145 con pasiva); assets de armas 253/253 desde Enka. Pendiente de la sesion 5: condicionales/porCarga de pasivas (solo 1 tiene `cond`, 53 `porCarga`), revisar textos de refinamiento contra `weapons.json`, y cerrar cobertura de armas nuevas.

**Actualizar a la nueva version del juego (pendiente, ambr vh 73F0)**
- Ambr hoy devuelve **140** avatares, **282** armas y **65** sets vs dataset local (2026-12-05): 138 / 253 / 63.
- Nuevos: personajes **Danica** y **Anastasya**; sets **Epochal Advent** y **Empyrean Sojourn**; 29 armas nuevas (incl. variantes “- Sublimation”: Blazing Lionfang, Torrents of Spring, Silverdawn, Serpent Devourer, Golden Bough of Nemorensis, Ardent Storm, Silver Radiance of Gradlon, Shattered Moon, Starlight of Fylkir, Hallowed Fetters, Dawnstar of Shahar, Starpiercer, Yayu, etc.).
- Pasos: 1) en `Zenith_Optimizer_Datasets` correr `node tools/extract-game-data.mjs genshin/profile.json genshin` (actualiza characters/talents/constellations/artifacts/weapons/catalog/codex/curves); 2) regenerar `template.assets` con `tools/gen-assets.mjs` (usando catalog sidecar del dataset); 3) actualizar plantilla: nuevos perfiles/sets/armas y modelar 4pc de los 2 sets nuevos; 4) `validateTemplate` + suites; 5) no subir version/CDN hasta OK del usuario. Ojo: `profile.json` tiene cambios locales previos sin commitear.

**Siguientes pasos sugeridos (en orden)**
1. Actualizar datasets/plantilla a vh 73F0 (arriba) y modelar los 2 sets nuevos + revisar armas/personajes nuevos.
2. Multi-contribuyente Lunar/Stellar (contexto de aliados) y VV shred automatico por elemento (plantilla/app, sin core-engine).
2. Constelaciones: 252 candidatas sin revisar (triage de 13 simples hecho; p.ej. Flins C4 ATK +20 %, Tighnari C1 charged CRIT con `critMult_charged`; no aplicadas aun). Excepcion de fuente: GO solo para constelaciones si el usuario lo aprueba.
3. Rendimiento: evaluacion multi-objetivo en un solo layout (`evaluar`/panel de daño hoy 1 solve por objetivo).
4. Publicacion: push repo datasets (`aa94d0e`), subir version/CDN de plantilla cuando el usuario de OK, revisar/mergear PR #59, actualizar `docs/README.md` (no indexa comparativas), limpiar archivos sueltos raiz (`$n`, `_sw.txt`, `tools/_constellations-inventory.json`).
5. Comparativa abierta menor: Max ER con filtro Min artifact level=+20; Max ATK con toggle "use equipment from other characters" (2.081,46); Ganyu hit formula cerrada (no era bug).
- Servidor local: task `s1ryoqma` en `http://localhost:4200/` (Vite puerto 4200); el usuario la levantaba para probar; detener cuando termine.

## 2026-12-19 · Sets con condicionales reales (Crimson Witch, Pale Flame, Emblem)

**Hecho en la plantilla (`apps/web/public/examples/genshin.zenith.json`)** — valida con `validateTemplate` (0 errores):

- **Crimson Witch 4pc**: condicional `crimsonWitchBuff` con `crimsonWitch_stacks` (0-3): +7.5 % Pyro por stack (max 22.5), +15 % Vaporize/Melt (`reactionBonus`) y +40 % Overloaded/Burning/Burgeon. El 4pc ya no da +22.5 % fijo.
- **Pale Flame 4pc**: condicional `paleFlameBuff` con `paleFlame_stacks` (0-2): +9 % ATK por stack (hasta +18 %) y +25 % Physical extra con 2 stacks (total 50 % con el 2pc). El 4pc ya no da +18 ATK / +25 % Physical fijos.
- **Emblem 4pc**: condicional `emblemBuff`; `dmgBonusBurst` suma `min(75, erEff * 0.25)`. El 4pc ya no da +25 % `allDmg_` fijo.
- `ded2aa5`: sets Crimson Witch / Pale Flame / Emblem con condicionales y stacks reales (valida `validateTemplate`).
- **Sets de soporte**: Noblesse 4pc (`noblesseBuff`, +20 % ATK al equipo en `totalAtk` y `grantedAtkPct`), Instructor 4pc (`instructorBuff`, +120 EM en `emTotal` y nuevo objetivo `grantedEm`), Archaic Petra 4pc (`archaicBuff`, +35 % DMG elemental en las 6 fórmulas `dmgBonus*` y nuevo objetivo `grantedDmgPct`). 24 objetivos en total; `validateTemplate` 0 errores.

- **Stats defensivas y cura**: `incHeal_`, `shield_`, `res_pyro..res_physical` (+ `heal_` ya existia) en `stats` y `constrainableStats`; derivados `healTotal = heal_` y `resTotal = suma de res_*`; nuevos objetivos `maxHeal` y `maxRes`. 36 stats · 18 constrainables · 25 derivados · 26 objetivos; `validateTemplate` 0 errores.

- **4pc modelados en lote** (fuente de textos: `Zenith_Optimizer_Datasets/genshin/artifacts.json`, ambr): Vermillion Hereafter (stacks 0-4), Husk of Opulent Dreams (0-4), Nymph's Dream (0-3), Golden Troupe (+25 % Skill + 25 % off-field), Thundersoother (+35 %), Lavawalker (+35 %), Shimenawa (Normal/Charged/Plunge +50 %), Desert Pavilion (+40 %), Nighttime Whispers (Geo 20/50 %), Obsidian Codex (CRIT +40 %), Fragment of Harmonic Whimsy (0-3), Unfinished Reverie (0-5), Bloodstained Chivalry (+50 % Charged), Long Night's Oath (Plunge 0-5), Thundering Fury (4 reacciones +40 %), Flower of Paradise Lost (Bloom/Hyperbloom/Burgeon 40+25 % × stack), Scroll of the Hero of Cinder City (12/40 % elemental), Gladiator's Finale (+35 % Normal), Wanderer's Troupe (+35 % Charged), A Day Carved From Rising Winds (ATK 25 % / CRIT 20 %), Celestial Gift (20/40 % elemental), Brave Heart (+30 %). `grantedDmgPct` suma Scroll y Celestial. 2pc de RES: Lavawalker/Thundersoother (+40 %), Tiny Miracle (+20 % a los 7), Retracing Bolide (`shield_` 35).
- **Segundo lote 4pc**: Vourukasha's Glow (`vourukashaBuff` + stacks 0-5, Skill/Burst 10 + 8 %/stack), Gilded Dreams (`gildedBuff` + contadores `gildedSame`/`gildedDiff` 0-3: ATK +14 %/same, EM +50/diff), Maiden Beloved (`maidenBuff`, derivado `incHealTotal = incHeal_ + 20`), Finale of the Deep Galleries (`finaleBuff`, estados 1 Normal / 2 Burst / 3 ambos +60 %), Viridescent Venerer (`vvBuff`: Swirl +60 % en `reaction_swirl`; el RES shred se modela con el contexto `char_res_shred`). 44 condicionales.
- **Cierre de artefactos**: Tiny Miracle 4pc (`tinyMiracleBuff`: +30 RES en `resTotal`), Defender's Will 4pc (`defenderBuff` + `defender_stacks` 0-4: +30 RES/elemento distinto), Ocean-Hued Clam 4pc (`clamBuff`, `clamHealing` 0-30000, derivado y objetivo `clamDamage` = 90 % de la curación, añadido a `ui.reports`). Deepwood Memories 4pc (`deepwoodBuff`: shred Dendro 30 % en `enemyResMult` solo con `base_sel_dendro`). Sets de utilidad (Gambler, The Exile, Scholar, Adventurer, Lucky Dog, Traveling Doctor) con 4pc declarado y etiqueta "sin efecto en daño/stats". **Cobertura 50/63 sets con 4pc (79 %)**; `sets-cobertura.spec` exige ≤ 33 % sin modelar y está en verde; `docs/sets-no-modelados.md` con los 13 restantes. 48 condicionales · 27 objetivos.
- **Song of Days Past 4pc**: `songBuff` + `songHealing` (0-15000); derivados `flatBonus_normal/charged/plunge/skill/burst` = `if(cond_songBuff, min(15000, ctx_songHealing) * 0.08, 0)`; `hit-objectives.ts` suma los `flatBonus_<ability>` de la plantilla al paréntesis del golpe (convención genérica, sin tocar core-engine). **Cobertura 51/63 (81 %)**, 12 restantes.
- **Echoes of an Offering y Resolution of Sojourner**: `talentVars.hitAbilities` (patrones Charged Attack/Aimed Shot -> `charged`, Plunging Attack -> `plunge`) en `shared-types` + `talent-vars.ts`; `echoesBuff` suma `0.7 * totalAtk` en `flatBonus_normal`; `sojournerBuff` + derivado `critMult_charged` (+30 CRIT Rate solo Charged) elegido por golpe en `hit-objectives.ts`. **Cobertura 53/63 (84 %)**, 10 restantes.
- **Reacciones Lunar/Stellar y sus 6 sets**: datos en `Zenith_Optimizer_Datasets/genshin/reactions.json` (Fandom rev. 2225085, CC BY-SA; contrastado con KQM). Plantilla: `lsEmBonus = 6*EM/(EM+2000)`, `lunarReactionBonusTotal`, `stellarReactionBonusTotal`, contextos `lunar/stellar_base_bonus`, `*_reaction_bonus`, `stellar_swirl_tier`; objetivos `reaction_lunar_charged`, `reaction_lunar_crystallize`, `reaction_stellar_swirl`; 6 sets con 4pc y condicionales (`nightSkyBuff`, `silkenMoonBuff`, `aubadeBuff`, `disenchantmentSet/Buff`, `scarletProofBuff`, `furnaceBuff`). **Cobertura 59/59 sets con 4pc del dataset (100 %)**; los 4 Prayers no tienen 4pc en el dataset (fuera de cobertura; su 1pc si esta modelado).
- **Rendimiento de particiones**: `partitionBySets` (core-engine) solo enumera sets con piezas en `req.items`; con ~40 sets condicionales esto baja de ~40 particiones a las realmente alcanzables. Spec de contrato ajustada con fixture de sets presentes. Core-engine 499 tests verdes; paridad 29/29 (con 2 errores de infra de Vitest `onTaskUpdate`, sin asserts fallidos); sets-condicionales + hit-objectives 40/40.
- **Daño directo Lunar/Stellar**: `talentVars.hitKinds` (patrones de nombre de golpe) + `formulaDeGolpeDirecto` en `hit-objectives.ts` (coeficiente por reacción, Reaction Base Bonus, EM+Reaction Bonus, RES y CRIT; sin DEF ni DMG% regular). `context.values.stellar_conduct_hits` (0-12). Bonos de TF/Paradise/Disenchantment/Scarlet aplicados en directos. `stellarReactionBonusTotal` ya no incluye Disenchantment (solo Stellar-Conduct). `validateTemplate` 0 errores; hit-objectives 32 verdes.
- **Objetivos de utilidad y Prayers**: The Exile `partyEnergyOnBurst`, Scholar `partyEnergyOnParticle`, Gambler `skillResetChanceOnKill`, Traveling Doctor `burstHealPct`, Adventurer `chestHealPct`, Lucky Dog `moraHealFlat`; Prayers 1pc `pyro/hydro/electro/cryoAfflictionReduction`. Condicionales `exileSet/scholarSet/gamblerSet/adventurerSet/luckyDogSet/travelingDoctorSet` y `prayer*` encendidos por tier. 41 objetivos; `validateTemplate` 0 errores, sets-cobertura 4/4.
- **Bloqueados / no modelados (4, ver docs/sets-no-modelados.md)**:
  - Prayers ×4: sin bono 4pc en el dataset (su 1pc sí está modelado).

**Sigue pendiente (abierto de los planes `optimizador-completar-paridad` y `paridad-por-dominio-paralelo`)**:

- Publicar la plantilla actualizada en Storage/Supabase y subir su version (local solo funciona tras limpiar cache de IndexedDB). **No subir version hasta que el usuario lo pida.**
- 252 constelaciones candidatas sin revisar; Neuvillette C2 bloqueado por contrato (`abilities` en efectos `stat`).
- Rendimiento: `evaluar()` hace un `solve` por objetivo; falta layout unico multi-objetivo.

## 2026-12-09 · Sesiones en paralelo: mapa y avance de objetivos/constelaciones

El trabajo se repartio por dominio y varias sesiones escribieron **a la vez en el mismo arbol de
trabajo**, no en worktrees. Eso mezclo commits: hay cambios de un dominio dentro del commit de
otro. Este mapa sirve para desenredarlo. **La verdad es `git log` y el codigo**: si una fila
contradice al codigo, manda el codigo.

### Mapa de commits por dominio (2026-12-09)

| Dominio | Commits | Que entro |
|---|---|---|
| Infra / CI | `1770edd` | el CI deja de leer archivos fuera del repo |
| Motor | `c0bc24d` | `explainBuild` recibe `talentValues` |
| Sets | `e737ee9`, `07a7444`, `0bd8713` | 10 2pc corregidos, Shimenawa/Desert Pavilion, Marechaussee por cargas |
| Armas | `e08f34e`, `ab4dec9` | 92 armas sin traducir; mapa etiqueta -> statId |
| Personajes | `b3da6d1`, `fa43b56` | cubeta de stat; un falso positivo del audit |
| **Objetivos y constelaciones (esta sesion)** | `a35f7aa`, `a72e865`, `cfb7479` | ver abajo |
| **Mezcla** | `e737ee9` | **barrio el cambio de plantilla de esta sesion** (los 5 objetivos nuevos) |

### Hecho y verificado por esta sesion

**Objetivos de stat** — `a35f7aa` (plantilla + `apps/web/.../objetivos-de-stat.spec.ts`):

| Objetivo | Formula | Estado |
|---|---|---|
| `maxEm` | `emTotal` | hecho |
| `maxEr` | `erEff` | hecho |
| `maxCr` | `critRateEff` | hecho |
| `maxCd` | `critDmgEff` | hecho |
| `grantedAtkPct` | `if(cond_tenacityBuff, 20, 0)` | hecho (solo Tenacity hoy) |

Medido hoy: **22 objetivos** en la plantilla y los 5 presentes; `objetivos-de-stat.spec.ts` **6/6**.
Sin equipo devuelven las base del juego: CR 5, CD 50, recarga 100, EM 0. **Visto fallar** mutando
`erEff` -> `enerRech_` y `critRateEff` -> `critRate_`: 3 rojos.

**Constelaciones** — `a72e865` + correccion `cfb7479` + `tools/constellations-inventory.mjs`:

**816** constelaciones en **136** personajes (faltan Manekin y Manekina, no jugables). **256**
candidatas con porcentaje, **269** son "+3 niveles de talento", 2 son marcadores de Aloy.
Revisados los 4 personajes medidos contra GO: 3 declarables y 2 bloqueos con linea de codigo.

- **Declarables**: Eula C1 (`physical_dmg_ 30`), Eula C4 (`dmg_burst_ 25`), Alhaitham C6
  (`critRate_ 10` + `critDMG_ 70`), cada una con su casilla.
- **Bloqueo (a)**: un efecto `stat` ignora `abilities` (`optimizer.ts:318-339`); el filtro vive en
  `apps/web/.../hit-objectives.ts:277-278` y solo cubre `flatDamage`/`dmgBonus`. Impide
  Neuvillette C2.
- **Bloqueo (b)**: `declaradas` no admite acumulaciones. Alhaitham C2/C4 quedan fuera.
- El diff exacto esta en `docs/constelaciones-diff.md` y **lo aplica la sesion de personajes**
  (dueña de `declaradas`). Hoy `declaradas` sigue con solo Zhongli y Alhaitham.

### Pendiente de esta sesion

| Que | Por que no esta |
|---|---|
| 252 candidatas sin revisar | lectura una por una; la herramienta solo enumera |
| `maxHeal`, `maxRes` | faltan `heal_`/`incHeal_`/`res_*` en `stats` (sesion 5) |
| `grantedEm`, `grantedDmgPct` | faltan condicionales de equipo (sesion 2); el contrato de nombres esta en `docs/objetivos-de-stat.md` |
| Neuvillette C2 | bloqueo (a): decision de contrato, no de datos |
| Entrada 92 de `errores-cometidos.md` | escrita y **sin commitear**: el archivo tenia cambios de otra sesion y commitearlo se los llevaba |

### Guardas al cerrar (medidas en este turno, no heredadas)

| Guarda | Resultado |
|---|---|
| `npm run check:genres` | OK, 484 archivos |
| `node tools/audit.mjs` | 51 OK · 1 fallo `AUD-VAR-03` |
| `objetivos-de-stat.spec.ts` | 6/6 |
| `nx run web:typecheck` | no llega a correr: fallan antes `datasets`, `core-engine`, `inventory` |

`AUD-VAR-03` **no es de esta sesion**: las 8 variables son la familia elemental y el auditor da el
mismo fallo sobre la plantilla de HEAD (comprobado con un stash puntual del fichero).

## CERRADO: Fase 0 del plan (desbloquear)

**Los e2e existen y pasan.** Nunca se habian ejecutado en las sesiones anteriores y no sabia si
funcionaban:

```
27 passed (2.0m)   <- chromium, los 27 casos
```

Los 7 archivos (`auth`, `damage`, `example`, `inventory`, `inventory-import`, `optimizer`,
`skills`) son 27 casos. **Firefox y WebKit no se pudieron correr**: falta el binario
(`ms-playwright/firefox-1543`), que es entorno y no un fallo de la app. Queda dicho, no tapado.

Nota de tiempo: Playwright tarda porque compila el preview con Nx (`--skip-nx-cache`). Un primer
intento parecia colgado a los 20 minutos y era compilacion. Si se relanza, darle 15-20 minutos
antes de sospechar.

**Y un hallazgo que cambia el orden de trabajo:** ver `docs/dataset-desactualizado.md`. El CDN
sirve `ascension: undefined` en **los 138 personajes**; el disco lo tiene en todos. Lo detecto
`tools/check-dataset-pin.mjs`, escrito en esta fase. Requiere regenerar el dataset y volver a
fijar el pin: **pendiente de aprobacion**, toca el otro repo.

---

## Fase 3: A2 implementado de punta a punta, con un bloqueo nuevo debajo

**Lo que funciona, probado:**

1. **Subgrupo de golpes**: `abilities` acepta `"skill:projection"`. Filtra por el nombre del
   golpe. 5 casos, mutación comprobada.
2. **`kind: 'dmgBonus'`** (nuevo, en el contrato): bono de daño % que escala con una estadística
   y admite tope. Produce `min(0.1 * emTotal, 100)`. 4 casos, mutación comprobada: quitando el
   `min`, el test falla con `expected '0.1 * emTotal' to contain 'min('`.
3. **A2 de Alhaitham declarada** con las dos piezas anteriores.

**Los tres defectos que salieron al intentar verificarlo:**

- **`emTotal = base_eleMas + eleMas`, y `base_eleMas` no existe** en 0 de 131 perfiles ni en 0 de
  138 entradas del dataset. Da el resultado correcto por casualidad (todos los personajes tienen
  0 de EM base). Ver `docs/emTotal-campo-inexistente.md`.
- **Los golpes de Alhaitham escalan con ATK + EM sumados**, y el clasificador se queda con uno
  y tira el otro. Afecta a **10 personajes, 52 parámetros**.

  **El dataset NO hay que tocarlo: el dato ya está.** Los pares `(1/2)` / `(2/2)` que puso el
  extractor no son dos mitades del ataque, son **el coeficiente de ATK y el de EM del mismo
  golpe**. Verificado contra el código de GO: `rushDmgAtk`/`rushDmgEm` leen exactamente los
  índices `param1`/`param2`. El fallo es del **modelo**, que admite un solo `scaling`.
  Ver `docs/escalado-doble-bloqueo.md`.
- **No se puede validar la A2 contra nada** hasta arreglar el anterior: el daño del golpe está
  mal por la base, así que comparar contra GO mide dos errores a la vez.

**El mecanismo está hecho; el personaje no se puede dar por bueno.** Esa distinción es la que
importa y no se disimula.

---

## CERRADO: Fase 2, las dos reacciones con la constante equivocada

Dos defectos del mismo tipo: **usar la constante de una familia de reacción en otra**.

### Aggravate y Spread son catalíticas, no transformativas

| | Constante | Con EM 400 |
|---|---|---|
| Transformativa (Overloaded, Swirl…) | `2.78*EM/(EM+1400)` | 61,78 % |
| **Catalítica (Aggravate, Spread)** | `5*EM/(EM+1200)` | **125 %** |

La plantilla usaba la transformativa, así que el proc salía **28,1 % corto**. Y el error
**crecía con el EM**: 0 % a EM 0, −21 % a 200, −28 % a 400, **−34 % a 1000**.

Esto invalida lo que dije en la valoración: dije que el motor estaba al ~90 % y las reacciones
al 75 %. Estaba suponiendo sin medir; el error real era mayor y direccional.

Corregido en la plantilla: derivado `catalyzeBonus = 5 * emTotal / (emTotal + 1200)` y las dos
fórmulas lo usan. **Sin tocar el motor.**

### El selector de reacción no hacía nada

`dpsReaction` (Melt / Vaporize) usaba `reactionMult`, la curva **transformativa**, que **no lee
`ctx_reaction_type`**. Consecuencia medida: pasar de "sin reacción" a "Melt x2" no cambiaba el
número. Con EM 400 y golpe de 1000, las tres opciones daban **1618, 1618, 1618**; el correcto
para Melt es **3236**.

Corregido: usa `reactionBonus = reactionFactor * (1 + curva)`, que sí lleva el 1,5/2.

### Verificación

- `reacciones-cataliticas.spec.ts`: 8 casos, por `evaluar`. Mutación comprobada: restaurando la
  fórmula vieja, salta con `2691,78 vs 3743,72` — exactamente los valores calculados a mano.
- `reaccion-amplificadora.spec.ts`: 5 casos. Mutación comprobada: las tres opciones vuelven a dar
  `49.264, 49.264, 49.264`.
- Paridad intacta (Eula 0,025 %, Zhongli 0,049 %), auditor sin fallos.

---

## EN CURSO: Fase 1, sets

| Pieza | Estado |
|---|---|
| `tools/sets-from-dataset.mjs` | Lee `artifacts.json` y clasifica los 55 sets sin 4pc |
| `docs/sets-no-modelados.md` | Los 55, con motivo real sacado del texto del dataset |
| `docs/sets-contexto-coste.md` | El coste medido de declarar casillas |
| `sets-cobertura.spec.ts` | Candado: todo set tiene decision, y alarma de cobertura |

### Corregidos 3 defectos de bono de 2 piezas

La auditoria de los 2pc ya declarados contra el texto del dataset encontro **tres stat
equivocados**, que sobrevaloraban el dano:

| Set | Estaba | Su texto dice |
|---|---|---|
| Noblesse Oblige | `allDmg_: 20` | **Elemental Burst** DMG +20% |
| Marechaussee Hunter | `allDmg_: 15` | **Normal and Charged** Attack DMG +15% |
| Martial Artist | `dmg_normal_` solo | Normal **and Charged** |

Los dos primeros subian el dano normal un 20 % y un 15 % que no les corresponde.

### El coste de las casillas (medido, y corregido una vez)

Una casilla (`context`) hace que el motor pruebe cada estado por separado. Hay **dos costes** y
los mezcle en la primera medicion:

| Casillas de 4pc | Combinaciones 2^k | Busquedas reales | Enumerar |
|---|---|---|---|
| 8 | 256 | 10 | 0 ms |
| 16 | 65 536 | 18 | 16 ms |
| 20 | 1 048 576 | 22 | 218 ms |
| 24 | 16 777 216 | 26 | **> 3 s** |

Las busquedas crecen **de una en una** (n+2), no como 2^k: dos 4pc no caben en 6 ranuras, asi que
el motor descarta casi todas las combinaciones. Lo que se dispara es **enumerarlas**.

**Consecuencia:** hasta ~16 casillas no se nota nada; el limite practico esta en ~20. La version
anterior de este documento decia "presupuesto de 8", que era demasiado conservador. Detalle y
excepcion de los 2pc en `docs/sets-contexto-coste.md`.

### Declarados los 4 primeros sets condicionales (por el patron de Tenacity)

`Heart of Depth`, `Retracing Bolide`, `Martial Artist` y `Berserker`. Cada uno: un tier de 4
piezas que **solo enciende un condicional**, y el bono en la formula derivada con `if()`.

Por que asi y no con `effects`: el motor lee `tier.effects` como un numero **fijo**
(`optimizer.ts:1173`), no pregunta por el contexto. Poner un bono condicional ahi lo aplicaria
siempre, que es peor que no tenerlo.

Verificado con `compileFormula` antes de escribir (0 apagado, 30 encendido) y con prueba propia
en `sets-condicionales.spec.ts`, **verificada por mutacion**: quitando el `if` de Heart of Depth
el test sale rojo con `0 - 0: expected 0 to be close to 30`.

### La cobertura real, sin adornos

**12 de 63 sets tienen 4pc declarado (antes 8). 51 sin modelar (81 %).**

El test de alarma esta **en rojo a proposito** con esa cifra. No se sube el umbral para que
pase: un test rojo con el numero real es informacion, uno verde con el umbral movido es una
mentira (error 5).

Y el reparto de los 55 muestra por que no se arregla en una tarde: 12 son bonos de **aliados**
(el optimizador calcula un personaje suelto), 11 dependen del **estado del enemigo**, 6 necesitan
**acumulaciones**, y el resto casillas o stats que no existen.

**Leccion de esta fase:** la primera version del clasificador daba dos cubetas con CERO y metia
"Noblesse Oblige 4pc" en `mecanica`. Un clasificador que acierta de boquilla es un fallo
silencioso en el resto (error 54). La version buena separa `revisar` de `mecanica` y nunca
disfraza lo no reconocido.

---

## ABIERTO 2026-12-09: Neuvillette destapa cuatro defectos (tres de datos)

ATK **0,014 %** y DEF **0,054 %** contra el panel: el motor calcula bien. Pero:

| Defecto | Sintoma | Donde vive |
|---|---|---|
| 1. El 16 % de HP del arma no esta en el dataset | HP **7,00 %** abajo | **Extractor** |
| 2. "Charged Attack: Equitable Judgment" no se genera | El golpe del panel no esta en el selector | `libs/datasets` (clasificador) |
| 3. `porCarga` sin casilla en la plantilla | 14 % donde GO usa 42 % | **Plantilla** |
| 4. El tool midio "1-Hit DMG" | Comparo 57265,68 con 16054 (257 %) | Medicion |

Detalle en `docs/neuvillette-hallazgos.md`.

**Por que no salio antes:** los tres personajes medidos (Eula, Zhongli, Alhaitham) escalan
con ATK. Neuvillette escala con **HP**, y es el primero que ejercita ese camino. Ademas su
golpe principal no lleva "DMG" en el nombre, que es la unica condicion que hoy usa el
clasificador para decidir que es un golpe.

**Lo que NO es:** no es el motor. `totalHp`, `critMult` (3,699 = 1 + 269,9/100) y el bono
salen de sus formulas. La HP que falta es un dato ausente; el 14 % frente a 42 % es una
casilla que la plantilla no declara.

## CERRADO 2026-12-09: Alhaitham al 0,033 %, y el catalogo entero pasa el barrido

**El defecto:** `dmgBonusFormula` escribe su PROPIA lista de terminos para el golpe en vez de
usar el derivado `dmgBonusSkill`, y se dejaba fuera el bono del PERSONAJE:

```
allDmg_ + dendro_dmg_ + dmg_skill_          antes  -> 62,6 % de bono
allDmg_ + (dendro_dmg_ + base_dendro_dmg_) + dmg_skill_   ahora -> 91,4 %
```

Un 24 % de dano de menos. Eula y Zhongli no lo notaron porque sus golpes normales son fisicos
y el bono fisico del personaje vale 0: el termino que faltaba se anulaba solo.

**Los tres errores que lo escondieron estaban en el instrumento, no en el motor** (corregidos
en `tools/compare-go-batch.mjs`):
1. Medía siempre el primer golpe NORMAL. El panel era del **Rush Attack**, un golpe de skill.
2. Usaba `crit_mode: 1` para todos. La captura era de **"Avg. DMG"** (`1 + CR*CD`). Ahora el
   modo se declara por personaje en `go-panel.json` (`critMode`), porque **Eula si era critica**
   y ponerlo global a 0 la rompia (2481 en vez de 3574).
3. Usaba `talent.auto` siempre. Un golpe de skill se lee con el nivel de SKILL: 8 vs 9, y el
   coeficiente pasa de 3,0976 a 3,2912 (6,25 %).

| | ZO | GO | Dif |
|---|---|---|---|
| Alhaitham | **10573,49** | 10570 | **0,033 %** |
| Eula | 3574,80 | 3575,70 | 0,025 % |
| Zhongli | 1145,26 | 1144,70 | 0,049 % |

**`tools/sweep-characters.mjs` (nuevo):** mide el primer golpe de **los 131 personajes** a
nivel 90 y busca lo imposible (0, NaN, ATK invalido, dano > 60x el ATK). **131 de 131, cero
problemas.** Es el control que habria cazado antes varios de los seis defectos de la sesion.

**`explainBuild` sigue sin `talentValues`**: el desglose muestra `ctx_t_skill_param1/2 = 0`.
Afecta a la explicacion, **no al numero**.

## CERRADO: el instrumento de medicion estaba roto, y ahora no

Antes de seguir curando personajes habia que comprobar la balanza. Estaba rota por dos
sitios y nadie lo sabia porque el script llevaba sin correrse desde que se escribio.

| Averia | Sintoma | Causa |
|---|---|---|
| Proyectaba el perfil del catalogo | Eula **3018** en vez de 3574,80 (**18 %**) | `ascension: 0` del catalogo, no la ficha del jugador |
| `tools/go-panel.json` vacio | Los 10 personajes salian "NO MEDIDO" | `"Eula": {}`, sin numeros |

Ademas, `evaluar` daba el contexto a `solve` y **no** a `explainBuild`: con el 4-piece de
Tenacity activo, el daño de Zhongli salia bien (1145,26) y su `totalAtk` salia sin el +20 %
(1417,16). La misma pantalla usaba dos contextos distintos.

**Como queda, medido con el script real:**

| Personaje | ZO | GO | Diferencia |
|---|---|---|---|
| Eula | 3574,80 | 3575,70 | **0,025 %** |
| Eula HP / ATK / DEF | 17070,55 / 1286,70 / 698,09 | 17064 / 1286,4 / 698,09 | 0,038 % / 0,023 % / 0,0003 % |
| Zhongli | 1145,26 | 1144,70 | **0,049 %** |
| Zhongli ATK (con Tenacity) | 1580,34 | 1580,60 | **0,016 %** |

Los numeros del state anterior eran correctos: **lo que mentia era el script**. Ahora los dos
coinciden, y hay un test (`comparacion-sincronizada.spec.ts`) que lanza el script real y
exige que reproduzca el numero del spec. Verificado por mutacion: proyectando el perfil
crudo, sale rojo con 3018.

**Lo que esto cambia para la valoracion de tiempo:** la balanza ya pesa. La curation de
personajes puede hacerse contra numeros que no hay que volver a dudar.

---

## FOTO DEL 2026-12-07: donde esta el proyecto

Todo lo medido, no estimado:

| Pieza | Estado |
|---|---|
| Curva de nivel | **4 tablas** de 100 niveles, de ambr |
| Tablas de ascension | **4**, constantes por tipo de curva |
| Armas con curva y ascension | **253 de 253** |
| Armas con pasiva de refinamiento | **145 de 253** |
| Personajes con efectos declarados | **1 de 138** |
| Sets con bono de 4 piezas | **8 de 63** |
| Personajes medidos contra GO | **2** (Eula, Zhongli) de **35** comparables |
| Pruebas | **1850 pasan, 0 fallan** |
| `check:genres` | **OK**, 471 archivos |
| Auditor | **sin fallos**, 52 comprobaciones |

### Lo que esta solido

La **formula** esta. Para una build sin efectos activos, ZO acierta al **0,02 %** contra GO:
Eula 3574,80 frente a 3575,7. Eso incluye nivel, ascension, defensa enemiga, resistencia y
critico. No es una suposicion: esta medido y con prueba de mutacion.

Para un personaje con efectos y con esos efectos declarados, tambien: Zhongli **1145,26**
frente a 1144,70, un **0,049 %**.

### Lo que falta, por impacto

1. **Curation: 1 de 138.** Decide si cada personaje cuadra. 135 tienen texto numerico en sus
   constelaciones. Eula funciona **porque no tiene efectos activos**, no porque este curada.
2. **Sets: 55 de 63 sin 4pc.** Un equipo de 4 piezas de Gladiator's o Noblesse calcula de
   menos **hoy**.
3. **Grupos de golpes (clase A2): sin mecanismo.** El A2 de Alhaitham afecta a los
   Projection Attacks pero no al Rush Attack. Improvisarlo da **16,3 % de error**.
4. **Medidos: 2 de 35.** Faltan 33 para tener una muestra que diga algo.

### El alcance de lo verificado, dicho sin adornos

El 0,049 % de Zhongli mide **el primer golpe del ataque normal**. NO mide el dano de su
habilidad ni de su definitiva (aunque su A4 ya los declara), ni la resonancia de la cresta,
ni reacciones, ni el escudo como absorcion. Eula al 0,025 % es el caso mas facil posible.

### Valoracion de tiempo para cubrir lo que falta

Escrita el 2026-12-07. **Estimacion, no medicion** — lo unico medido es lo ya hecho.

**El dato que la ancla:** 2 semanas produjeron 1 personaje curado y 2 medidos. Pero esas 2
semanas **no se fueron en curation, se fueron en construir la formula**. Con la formula ya
hecha, la aritmetica cambia.

**El reparto de efectos que importa** (medido con Eula, Alhaitham y Zhongli):

| Clase | Proporcion | Estado |
|---|---|---|
| A. Stat del personaje | ~17 % | se puede hoy |
| A2. Stat de un grupo de golpes | ~6 % | falta el mecanismo |
| B. Mecanica (stacks, CD, enemigo herido) | ~76 % | falta el estado |

Con 135 personajes y ~8 efectos cada uno (~1.100 totales), la clase B son ~840. **La clase B
no es curation: es disenar estado en el motor.**

**Los tres escenarios, dichos los tres porque la incertidumbre es real:**

| Escenario | Alcance | Tiempo |
|---|---|---|
| Minimo | Los 35 comparables del GOOD, solo clase A | **1-2 semanas** |
| Realista | Los 35 completos + mecanismo A2 | **4-6 semanas** |
| Completo | 138 personajes, incluidas mecanicas B | **3-4 meses** |

**Desglose del camino recomendado (~3-4 semanas):**

1. **Sets: 55 sin 4pc.** Son bonos estaticos del tipo que ya funciona. Mecanico y no bloquea
   a nadie. **2-3 dias** con verificacion.
2. **Mecanismo A2** (stat por grupo de golpes). Desbloquea ~6 %. **3-5 dias.**
3. **Los 35 del GOOD, medidos uno a uno.** Verificable cada uno. **1-2 semanas.**
4. **Clase B solo por demanda**, no por catalogo. Es el muro de verdad.

**La advertencia, que va en serio:** cada personaje medido destapo un defecto distinto (la
ascension, la defensa enemiga, `char_level`, el dano plano). Los 33 que faltan es probable
que destapen mas. Las 3-4 semanas asumen que las fabricas ya son correctas, **y durante 2
semanas crei eso y me equivoque cuatro veces.**

**No perseguir el 100 %.** El valor esta en que un jugador abra su personaje y el numero
cuadre. Con los 35 comparables se cubre el caso de uso real.

---

## CERRADO: motor generico (los datos de juego fuera de libs/)

La guardia `check:genres` fallaba con **43 violaciones** que introduje en la rama. En `main`
pasaba limpia, asi que el defecto era mio.

**Que estaba mal:**

1. `hit-element.ts` declaraba un tipo cerrado con nueve elementos y dos mapas fijos. Servir
   otro juego obligaba a **editar `libs/`**.
2. `game-template.ts` tenia un `z.enum` de elementos en el **contrato**: una plantilla de
   otro juego era **rechazada por el validador**.
3. `hitElement` preguntaba por `wt_catalyst`: el motor sabia el nombre de un tipo de arma.
4. Comentarios y el nombre de un fixture tambien nombraban el juego.

**Como queda:** todo se deriva de lo que la plantilla declara. `sel_<clave>` para el
elemento, `<clave>_dmg_` para su bono, `dmg_<habilidad>_` para el tipo de golpe, y el campo
nuevo **`alwaysElemental`** para los flags que implican "nunca pega fisico". `hit-element.ts`
no tiene ninguna lista de elementos.

**La leccion, que es la mas importante de la sesion:** 1844 pruebas pasaban con las 43
violaciones dentro. Prueban **numeros**; ninguna probaba **fronteras**. La unica herramienta
que lo cazo fue `check:genres`, que ya existia y no se habia corrido en toda la sesion.

---

## ABIERTO: PR #52

`feat/curva-nivel-real` → `main`. `main` esta protegida: exige PR y 3 status checks, y
rechaza el push directo aunque todo este en verde.

Pendiente antes de mergear: correr `npx nx affected -t lint typecheck test build` completo
(se corto por tiempo) y decidir el CHANGELOG.

---

## CERRADO: efectos de personaje

La medicion de Zhongli destapo que faltaban tres cosas. Las tres estan hechas y verificadas
por mutacion.

| Pieza | Como queda |
|---|---|
| 4-piece Tenacity (+20 % ATK) | tier 4 con condicional `tenacityBuff` |
| A4: 1,39 % del HP max sumado al golpe | `kind: 'flatDamage'` en `declaradas` |
| Escudo: −20 % RES | `kind: 'resShred'` → contexto `char_res_shred` que el motor resuelve |

**Resultado:** 422,81 → **1145,26** (GO 1144,70). Eula sigue en 3574,80, intacta.

**La A4 tiene TRES porcentajes y los tres estan verificados contra el panel de GO:**

| Habilidad | % del HP max | GO | Calculado |
|---|---|---|---|
| Normal / cargado / descendente | 1,39 % | 568,86 | 568,86 |
| Skill (resonancia y mantener) | 1,90 % | 777,57 | 777,57 |
| Definitiva | 33 % | 13505 | 13505,25 |

Declarar solo el primero dejaba la skill y la definitiva un 30 % cortas. Hay una prueba por
habilidad, y la mutacion confirma que quitar cualquiera de los tres la hace fallar.

**Lo que falta de esto: la curación.** El mecanismo esta listo; los perfiles declarados son
**1 de 131** (Zhongli). Eula no necesita nada porque no tiene efectos.

**La curación tiene TRES clases de efecto, y solo una funciona hoy** (medido con Eula,
Alhaitham y Zhongli):

| Clase | Ejemplo | ¿Funciona? |
|---|---|---|
| A. Stat del personaje | Tenacity 4pc, "ATK +20 %" | **Si** |
| A2. Stat de un GRUPO de golpes | A2 de Alhaitham (0,1 % de EM a Projection Attacks) | **No** — falta el stat |
| B. Mecanica | stacks, CD, condicion sobre el enemigo (C4 de Eula) | **No** — falta el estado |

Zhongli cayo en la clase A **por suerte**: su A4 es un porcentaje del HP, estatico. No es
representativo del resto.

**Alhaitham mide el coste de improvisar:** su A2 afecta solo a los Projection Attacks, pero
`dmg_skill_` cubre tambien el Rush Attack. Aplicarlo ahi da **16,3 % de error** con EM 400,
y crece con mas EM.

**Antes de curar en masa: medir 5 personajes mas.** Con 3 casos no se puede saber la
proporcion, y si la clase A2 es mayoritaria hay que construir el stat por grupo primero.

Suite: **1839 pasan, 0 fallan**. Typecheck a 0. Detalle en `docs/contraste-plan-dano.md`.

---

## CERRADO: la Fase 8, con el numero de GO

GO no se pudo ejecutar aqui (su suite se cuelga), pero el usuario lo abrio en el navegador
con el setup del fixture de su suite y paso el panel: Nahida nivel 12, Tulaytullah R2 nivel
42, C2, enemigo 12 con 10 % de resistencia.

**Lo que ya cuadraba:** HP 1547,7 · ATK 346,21 · DEF 94,15, diferencias de 0,001 %. Los
multiplicadores del talento tambien (40,3 % y 37,0 %).

**Dos defectos de produccion que destapo:**

1. **El golpe no aplicaba defensa ni resistencia.** `enemyDefMult` y `enemyResMult` estaban
   definidos y las 11 reacciones los usaban, pero **ningun golpe de personaje**. Medido:
   129,07 (GO) frente a 144,73 (ZO), +12,2 %.
2. **`char_level` valia siempre 90**, su `default`. El nivel vive en el perfil y nadie lo
   inyectaba: Eula a nivel 80 se calculaba con 90.

**Verificado:** el derivado de defensa da 58,82 % (GO muestra 58,8), el 1er golpe 129,057
frente a 129,07 (0,0098 %), y Eula paso de 482,28 a 468,92 con su nivel real.

Suite: **1814 pasan, 0 fallan**. Typecheck a 0. Detalle en `docs/contraste-plan-dano.md`.

**Lo que queda de la fase:** repetir con 10 personajes (hoy 1), y la reduccion de DEF del
30 % viene de la C2 — las constelaciones siguen a 0 de 131 perfiles con numeros.

---

> **URGENTE, antes que nada:** `ZenithOptimizer/datitos.txt` (fuera de git, en el escritorio)
> tiene en claro las contrasenas de Postgres de **produccion y staging**, un token de Sonar y un
> token personal de Supabase. No es residuo de limpieza: es una fuga. Rotar y borrar.
> No llega a ningun repo (el padre no tiene `.git`), pero estuvo en disco sin cifrar.

---

## CERRADO: la curva de nivel real (antes aproximada con una recta)

**El defecto:** la plantilla calculaba el crecimiento como `base_hp * base_curva / 89`, una
**linea recta** entre nivel 1 y 90. Eso solo acierta en el nivel maximo. A nivel 12 de 90
sobrestimaba el HP un **28,4 %**: Nahida daba 1987,28 donde GO dice 1547,69.

**El modelo real** (leido de `genshin_optimizer/libs/gi/formula/src/data/char/util.ts:197-205`):

    stat(nivel) = base1 * ( curva[nivel] + ascension[fase(nivel)] )

**De donde salen los numeros** — **ambr** (`/api/v2/static/avatarCurve`), como manda la regla
del proyecto: fuente primaria, no GO.

| Pieza | Tamano | Verificacion |
|---|---|---|
| 4 tablas de curva (`HP_S4`, `HP_S5`, `ATTACK_S4`, `ATTACK_S5`) | 2,5 KB, 100 niveles | nivel 12 = 1.919 y nivel 90 = 8.739, identicos a GO |
| 4 tablas de ascension (fases 0..6) | 36 numeros | constante por tipo de curva; peor desvio **1,3e-5 %** en **48 personajes** |

**El hallazgo que evito un error grave:** la curva sola se queda **corta** a nivel 90 (daba 7048
en vez de 10360, un 32 %). El juego suma la ascension. Y la ascension **no** sigue a la rareza:
el Viajero es 5★ y usa S4 en curva **y** en ascension. Ambas salen del mismo `curve_hp` que el
dataset ya traia, asi que no se anadio ningun dato por personaje.

**Resultado, medido:**

| Caso | Antes | Ahora | Referencia |
|---|---|---|---|
| Nahida nivel 12 | 1987,28 | **1547,6902** | motor de GO, al decimal |
| Nahida nivel 90 | — | **10359,9882** | total del dataset |
| Furina nivel 90 | — | **15307,3116** | el 15307 del proyecto |

**Residuo declarado:** 0,0005 % a nivel 90 (0,05 de HP sobre 10360). Viene de que ambr publica la
curva con 3 decimales. **No se disimula**: la tolerancia del test es `1e-5` y esta justificada en
el propio test. Fijar la constante desde el ratio del dataset haria pasar la prueba a `1e-9`, pero
seria calcular el dato desde el dato.

**Tests:** `leveling.spec.ts` (fixture, 6 casos nuevos) y **`plantilla-real.spec.ts`** (lee la
plantilla publicada de 188 KB y comprueba que las tablas llegan al motor, incluida la monotonia de
los 90 niveles con corte en las ascensiones). Suite completa: **1795 pasan, 0 fallan**; typecheck 0
errores.

---

## PUNTO DE RETOMA (leer esto primero)

### Revisión de integración (2026-12-10)

Tras cerrar las cinco sesiones: **981 de 982 pruebas verdes** (la única roja es la alarma de sets),
tipo limpio en las 5 librerías y en la app, auditor **SIN FALLOS** contra el disco y **1** contra el
pin (`AUD-DOC-02`, deriva conocida). Detalle, contradicciones resueltas y deudas con dueño:
[`docs/revision-integracion-2026-12-10.md`](./revision-integracion-2026-12-10.md).

**Cifras vigentes:** `declaradas` **2 de 131** (Zhongli, Alhaitham) · `objectives` **22** ·
`check:genres` **486** archivos.

**Flake conocido (2026-12-10):** `OptimizerPage.spec.tsx > avisa cuando se cancela antes del primer
progreso` falla de forma intermitente con `Unable to find role="button" and name "Stop"`. Medido: en
la suite completa salió rojo; aislado, **3 de 4 corridas verdes y 1 roja**. No es del 3.3 (esa
pantalla no se tocó), pero queda abierto: no se declara arreglado sin una serie en verde dentro de la
suite.

### Sesion 2026-12-09 — infra (sesion 1 del plan por dominio)

**Registro completo de esta sesión:** [`docs/sesion-1-infra.md`](./sesion-1-infra.md) — commits,
evidencia de cada arreglo, los 3 fallos del audit que se declararon y los archivos que posee.

**El CI estaba rojo por diseno, no por un defecto de codigo.** Los specs de paridad leian
`../GOOD_solicitado.json` (fuera del repo) y los datasets de `../Zenith_Optimizer_Datasets`
(tambien fuera): en CI no existen y el job fallaba siempre. Cerrado:

- **Fixture del GOOD** en `apps/web/tests/fixtures/good.json` (12,1 KB, 3 personajes), generado con
  `tools/make-parity-fixture.mjs`. Lo leen los 4 specs que antes abrian el archivo de la maquina.
- **El dataset se clona en CI** al lado del repo (`ci.yml`), en el **mismo commit que fija la
  plantilla** (`c9390cc…`), no en `main`. Verificado: su `characters.json` tiene el sha256 declarado
  en la plantilla (`d6d5ed57…`).
- **Las rutas de las pruebas ya no dependen del `cwd`**: `vite.config.mts` publica `ZENITH_REPO_ROOT`
  y `apps/web/src/test-rutas.ts` lo expone. Antes, `npx vitest` desde `apps/web` fallaba y desde la
  raiz pasaba; mismo codigo, resultado distinto.
- `check-dataset-pin --solo-local` añadido al CI (verificado en verde contra el pin).
- **3.1 cerrado:** `explainBuild` recibe `talentValues` (7º parámetro) y `evaluar` se los pasa;
  `evalGraph` tambien los acepta. Antes el score salia bien y `ctx_t_*` daba **0**: la formula que
  se mostraba no era la que produjo el numero. Dos guardas: unitaria en `calculator-context.spec.ts`
  y de punta a punta en `alhaitham-parity` (3,2912 y 2,63296).
- **3.2 cerrado** (`d3a0cc2`): la plantilla declara `talentVars.hitPatterns` y `isHitDamage` lo aplica.
  `Aimed Shot`, `DoT`, `Charged Attack`, `Riptide Slash` y `Equitable Judgment` dejan de quedar fuera
  del selector: **1904 → 1966 golpes (+62)**. Un patron no salta la lista de exclusiones.

**Bloqueo declarado, no disimulado:** el pin del dataset va por detras del disco. Contra el disco el
auditor da **SIN FALLOS**; contra el pin da **1** (`AUD-DOC-02`, una clave de diferencia). Por eso
`check:datasets` no entra al CI hasta que el pin y el disco coincidan.

**Medido ahora:** 41 de 42 pruebas pasan en los 8 specs que tocan disco. La que falla es la alarma
de sets, roja a proposito hasta la Fase 1.

**Commits de esta sesion**, por si el arbol se mezcla con las otras (van por separado y por ruta):

| Commit | Que cierra |
|---|---|
| `1770edd` | CI sin dependencias fuera del repo: fixture del GOOD, clone del dataset en el pin, rutas ancladas a `vite.config.mts` |
| `c0bc24d` | `explainBuild` recibe `talentValues`; el desglose deja de dar 0 |

**Archivos que esta sesion posee.** Las otras sesiones no los tocan; si ven un fallo ahi, lo apuntan
y lo arregla esta:

```
apps/web/src/test-rutas.ts
apps/web/tests/fixtures/good.json
tools/make-parity-fixture.mjs
apps/web/vite.config.mts
apps/web/src/features/optimizer/referencia.ts
.github/workflows/ci.yml
```

**3.3 aplicado** (2026-12-10, `7c4364a`): la app lee los efectos del texto de `weapons.json`. El
lector clasifica en sumable / condicional / no-expresable, empareja cada numero con su etiqueta y
arrastra la condicion de la frase anterior. Se suman **36 armas** revisadas a mano (el Tome recupera
su 16 % de HP) y **ninguna queda excluida**: las cinco que había se resolvieron en el lector.
`weapon-effects-tabla.spec.ts` recorre las 253 armas para que la tabla no cambie sola. Las pasivas
**por carga** ya se multiplican con el contador `weapon_stacks` de la plantilla (Tome: 3 cargas → 42,
medido de punta a punta); los condicionales que no son por carga siguen fuera. **El dataset no se
toca.** Detalle: [`docs/3.3-diff-propuesto.md`](./3.3-diff-propuesto.md).

**Lo ultimo que se estaba haciendo:** cerrar la **curva de nivel real** (hecho, arriba). Lo
siguiente por impacto es **cerrar la Fase 8** con un numero real de GO: su suite de paridad ya
corre (1068/1070) y `genshin_optimizer/libs/gi/pando-parity/out/nahida-parity-latest.json` tiene
las estadisticas del motor, asi que ahora la comparacion es posible porque la curva ya acierta.

Plan de dano en `~/.commandcode/plans/dano-completo-como-go.md`, contraste plan/realidad en
**`docs/contraste-plan-dano.md`** (leer ese antes de retomar).

**Pendiente, por orden de impacto:**

| Pendiente | Estado |
|---|---|
| Cerrar Fase 8 con numero de GO | Desbloqueado: la curva ya acierta al decimal a nivel 12 |
| Curation de pasivas/constelaciones | Mecanismo listo y validado, **0 de 131 perfiles** con numeros |
| Plan visual | `~/.commandcode/plans/mejoras-visuales-paridad-go.md`, guardado, sin ejecutar |
| i18n | Pendiente. GO tiene 15 idiomas, incluido espanol |

**En paralelo, tres planes escritos y aprobados, ninguno empezado:**

| Plan | Donde | Que cierra |
|---|---|---|
| Mejoras visuales y de espacio | `~/.commandcode/plans/mejoras-visuales-paridad-go.md` | Tokens, anchos de seccion, densidad, inventario, resultados, navegacion |
| Tema por optimizador | `~/.commandcode/plans/tema-por-optimizador.md` | 11 perillas declarativas para que cada juego tenga su cara |
| Analisis del repositorio | `~/.commandcode/plans/analisis-repositorio.md` | Que sobra, que arreglar, muros del maestro, reutilizacion |

Orden recomendado entre los tres: **analisis (fase 0-1, limpieza y seguridad) → visuales (fase 1:
`PageShell` y las 3 lineas de `@theme`) → tema por optimizador**, porque las perillas de tema necesitan
los tokens semanticos primero.

### Verificado en la sesion de presentacion (2026-12-04)

- **620** `text-[Npx]` en 89 archivos · **199** `rounded-[Npx]` en 59 · **110** acentos `oklch` literales
  en 54 · **38** clases `bg-card`/`border-border*` en 18 archivos que **no pintan nada** porque
  `--color-card` y `--color-border` no existen en `@theme` (`styles.css:3-34`).
- **Los tests no estorban a un refactor de estilos:** 68 specs, `toHaveClass`/`className` → 0,
  snapshots → 0. Un codemod de clases no rompe un solo test.
- **`dist` es un artefacto y miente.** Un `dist` viejo aplica un esquema viejo y rechaza plantillas
  validas con "la plantilla del paquete no es valida". Ya paso una vez; la causa era que el bundle
  compilado exigia `base` en cada perfil (`base: $n(xe(),nt())`) y la plantilla nueva no lo lleva.
  Recompilar con `npx nx run @zenith/web:build --skip-nx-cache`; `tools/serve-dist.mjs` lee de disco
  en cada peticion, no hace falta reiniciarlo.
- **El campo `accent` de la plantilla se ignora.** `game-template.ts:484` lo declara y `CoverArt.tsx:19`
  deriva el color de `accentHue(name)`: renombrar el optimizador le cambia la cara.

### Hallazgos de la auditoria del repositorio (2026-12-04)

Ver `~/.commandcode/plans/analisis-repositorio.md` para el detalle con evidencia.

- **El auditor no corre en CI.** `package.json:7` declara `check:datasets`; `ci.yml` no lo invoca.
  Solo `check-genres` (`ci.yml:38`) y `merge-coverage` (`ci.yml:167`) se ejecutan.
- **`sync-fixture.mjs` no lo ejecuta nadie.** Editar la plantilla deja los specs validando datos viejos.
- **`docs/auditoria.md` y `docs/comparativa-go.md` no estan en git** (0 en `.git/index`).
- **`AUD-CROSS-03` identifica dos comprobaciones** (`audit.mjs:158` y `:502`).
- **24 de 40 scripts de `tools/` son obsoletos**, varios rotos hoy: `gen-assets` y `gen-weapon-passives`
  no arrancan; `strip-profile-bases` sale con 1; `canonical-names` seria regresivo;
  `migrations/add-damage-axes.mjs:162` usa `CAMBIO`, que no existe, y revienta **despues** de escribir.
- **6 dependencias de produccion con 0 imports:** `recharts`, `i18next`, `react-i18next`,
  `dexie-react-hooks`, `lucide-react`, `zustand`. Y `libs/data-access/README.md:60` miente sobre
  `dexie-react-hooks`.

### Como se reutiliza para otro juego (medido)

- **El motor no sabe de Genshin:** `artifact|weapon|Weapon|Artifact` → 0 coincidencias fuera de comentarios.
- **El coste no esta en el motor.** De 8.016 lineas de la plantilla de Genshin, **4.970 (62 %)** son
  `extensions.inventory`, casi todo tablas de interpolacion; `slots` son 26 y `leveling` 11.
- **El activo real no es Genshin, son las plantillas pequenas:** `rpg` (485 lineas), `arpg`, `souls`,
  `sandbox`. Entre las cuatro demuestran mas mecanismos que Genshin (`aggregate: multiply`,
  `skillTrees`, `leveling: points`, `curve` por tramos, sets de 3 piezas, 7 slots arbitrarios).
- **Para un juego nuevo: partir de `rpg.zenith.json`, no copiar Genshin.**

### Muros del maestro (lo que hoy exige programador)

`leveling`, `skillTrees`, `damageCalculator`, `budgets`, `selfTests`, `talentVars`, `displayAs`,
`derived.curve`, `objective.scope`, `context.options/from` — **sin UI**. Y los metadatos
(`description`, `category`, `cover`, `accent`, `notes`) son **inmutables tras crear**, lo que bloquea
el plan de tema.

**Bug de una linea:** `ConfigurationPage.tsx:88` y `SaveButton.tsx:77` llaman
`validateTemplate(template, items)` con dos argumentos cuando acepta tres (`validate.ts:62`), asi que
las autopruebas no se ejecutan al guardar.


### Estado real, comprobado hoy

| | |
|---|---|
| Plantilla | **185 KB**, **131 perfiles**, **sin `base`** (los numeros vienen del dataset) |
| Datasets publicados | **7** en el CDN, commit `b670774`, cada uno con su `sha256` |
| `characters.json` | **138** entradas, 28 claves, todas numericas |
| `talents.json` | **138** personajes, **3.109** parametros, 15 valores cada uno |
| `weapons.json` | **253** · `weapon-passives.json` **145** · `artifacts.json` **63** |
| `catalog.json` | 316 entradas, sin `id` propio (AUD-CAT-01) |
| Dano calculable | **1.798 golpes** ofrecidos como objetivo, de 2.946 parametros |
| Stat de escalado | **30 perfiles** fuera de ATK (atk 1657 · hp 60 · def 41 · em 40) |
| Elemento por golpe | **954 fisicos · 844 elementales** (356 golpes de catalizador) |
| Pasivas / constelaciones | mecanismo listo, **0 de 131 perfiles declarados** (curaduria pendiente) |
| Roll value | **`rollValue()` + columna en el inventario**, verificado en la app: alineado, `—` cuando falta el dato |
| Tests de datos | `@zenith/datasets` **140/140** · auditor **52 comprobaciones, sin fallos** |
| Typecheck | **0 errores** en `apps/web`, `core-engine`, `datasets` y `shared-types` |
| Suite completa | web **886** · core-engine **369** · inventory **131** · datasets **140** |

### Lo que acaba de entrar (fases 1-6 del plan de dano)

- **`talentVars`** en la plantilla: 5 lineas de regla en vez de ~3.100 variables cableadas.
- **`talentVarsOf`** materializa `t_normal_param1`… desde el dataset. La clave es `param`,
  **nunca `index`** (Ayaka tiene `5-Hit DMG` en `param7`).
- **`scalingFromText`** deduce si un golpe escala con ATK/HP/DEF/EM leyendo su texto, y
  `scalingFromAbility` mira la habilidad entera cuando el golpe solo no lo dice (Hu Tao).
- **`isHitDamage`** separa golpes de enfriamientos, costes y bonos: 1.798 de 2.946.
- **`hitElement`** resuelve el elemento de CADA golpe. Antes el bono se elegia por el
  elemento del personaje: Eula sumaba criogenico + fisico a la vez.
- **`declaradas`** para pasivas y constelaciones: formato y validacion listos, contenido a mano.
- **`hitObjectivesOf`** genera un objetivo por golpe con `scope.profiles`.

Prueba de extremo a extremo con el motor real (Ayaka, `4-Hit DMG`):

```
totalAtk 399,069436946 x critMult 1,0442 x 1 x 0,447661 = 186,54405699868389
```

### Lo siguiente, en orden

1. **Curva de nivel (hallazgo de la Fase 8).** ZO reparte la curva en linea recta
   (`base * curva / 89`) y el juego usa **una tabla de 101 valores por tipo de curva** mas la
   ascension por fase. A nivel 90 coinciden por construccion; a nivel 12 ZO da **28,4 % de mas**.
   **Decision pendiente: de donde salen las 4 tablas.** Medido en
   `docs/comparacion-zo-go.md`:
   - **A** tabla real: error 0 %, dato = 4 tablas x 101 numeros = **2,4 KB**, sin nombres de
     personaje (es mecanica, como las constantes de reaccion que ya estan escritas).
   - **B** interpolar entre las 8 fases de ambr: **descartada**, 20 % de error en el tramo 1-20.
   - **C** dejarlo documentado: 0 % a 90, 11,96 % de mediana en el resto.
2. **Curaduria de pasivas:** el mecanismo esta; faltan los numeros, revisados contra el juego.
3. **El plan visual** (`~/.commandcode/plans/mejoras-visuales-paridad-go.md`): sigue sin ejecutar.

### La comparacion contra GO ya tiene numeros

`docs/comparacion-zo-go.md`. La referencia sale del archivo que **el propio repo de GO
escribe** al correr sus tests de paridad (`pando-parity/out/nahida-parity-latest.json`), no de
una reimplementacion. Sus dos motores coinciden con `rel: 0`.

Lo que si quedo comprobado de GO: **1068 tests de paridad pasan** (137 archivos; 2 fallan por
timeout de 5 s). El runner funciona; lo que no se aplica es el filtro de CLI a traves del
executor de NX.

### Como ver la app con datos de ejemplo

`.env.local` apunta a un Supabase local que puede no estar corriendo, y entonces la app no
carga nada. Para verla con fixtures:

```
cd apps/web
npx vite --mode mocks --port 4202
```

`.env.mocks` tiene `VITE_USE_MOCKS=1` y esta ignorado por `.env.*`. Verificado con Playwright:
inventario de 12 piezas, columna RV alineada con su cabecera al pixel.

### Roll value: de donde salen las magnitudes

No hay tabla cableada. El GOOD trae `initialValue` en cada subestadistica, que es la tirada
base, y `totalRolls` en la pieza. Medido sobre 2.594 piezas:

- cada (rareza, stat) tiene **4 escalones** de tirada, que son los del juego;
- `suma de tiradas - totalRolls` da **0 en 2.454** piezas, y ±1 en el resto por redondeo.

Las tiradas de una linea son `round(value / initialValue)`, **redondeado**: el archivo trunca
a un decimal y sin redondear una pieza de 8 tiradas puntuaba 114 %.

### Correccion importante sobre el GOOD

**`GOOD_solicitado.json` SI trae la ficha completa**: 106/106 con nivel, ascension, talentos y
constelacion, y 94 con artefactos equipados. El aviso anterior de "sin `characters`" valia para
otro archivo y se habia arrastrado como si fuera de este.

### Avisos que no hay que olvidar

- **`dist/` es un artefacto.** Un `dist` viejo sirve un esquema viejo y rechaza plantillas
  validas con "la plantilla del paquete no es valida". Si eso aparece, recompilar.
- **0 builds en una busqueda** casi siempre es inventario incompleto o perfil sin
  proyectar, no una formula mal escrita.
- **`base` es opcional y se hidrata.** Todo lo que lea stats base usa `baseOf()` /
  `baseValue()` de `@zenith/shared-types`. Leer `perfil.base.x` directo da `undefined`
  y en el peor caso un numero plausible y equivocado.
- **El typecheck ya pasa limpio.** Si vuelve a haber errores, son nuevos: no hay ruido
  de fondo donde esconderse.

---

## HISTORICO: regeneracion de datasets desde ambr (cerrado)

**Lo que se estaba haciendo entonces:** regenerar los datasets desde ambr y dejar una sola fuente.

### Estado real, comprobado

| | |
|---|---|
| Plantilla | **129 KB**, 123/123 perfiles con `base` (21 claves extra) — **funciona** |
| Dataset generado | **9 archivos** en `ZenithOptimizer/Zenith_Optimizer_Datasets/genshin/` |
| Publicado en el CDN | **NO** — la app sigue sirviendo el commit `d065672` de hace 8h |
| `characters.json` local | 121 KB, **27 de las 28 claves** |
| `codex.en.json` local | 947 KB, **125 perfiles / 277 armas / 63 sets**, ya de ambr |
| `catalog.json` local | 169 KB, 342 entradas, **147 armas con pasiva** — pero hay un duplicado sin resolver |
| `weapon-passives.json` | 34 KB, **145 armas / 192 reglas**, el unico dato ajeno a ambr |

### Dos cosas que hay que arreglar antes de publicar

**1. `weapons.json` trae un arma repetida.** Medido: 279 entradas, **277 nombres unicos**.

```
"Exaiphanes Blade" x3   ids: 11521, 390002, 390003
```

Son ids distintos (prototipos/evento) con el mismo nombre visible. Y como el catalogo usa el
**nombre** como clave, esa arma aparece 3 veces: por eso el contador decia 147 sobre 145.

**Decision pendiente:** quedarse con una, o distinguirlas por id. No se toca hasta decidirlo.

**2. Las curvas `curve_*` siguen sin resolverse** (ver abajo).

### Otro bug encontrado y arreglado: el emparejamiento de pasivas

Las pasivas venian indexadas por la clave de GO (`AmosBow`); las armas de ambr por nombre visible
(`Amos' Bow`). Comparando literal casaban **12 de 145**. Normalizando los dos lados casan **145 de
145**. Arreglado en `extractor-game-data.mjs` (`bonoPorNombre`).

### Lo que BLOQUEA subir: faltan exactamente 4 variables

Barrido **exhaustivo** (recorriendo el arbol de la plantilla, no a mano): hay **47 formulas** y usan
**18 variables `base_*`**. Contra el perfil hidratado desde el dataset faltan **4**:

| Variable | Estado en el dataset | Que pasa si falta |
|---|---|---|
| `curve_hp`, `curve_atk`, `curve_def` | `string` (`"GROW_CURVE_HP_S5"`) | **LANZA** `Variable desconocida "base_curve_hp"` al proyectar nivel (`leveling.ts:59`) |
| `sel_physical` | **AUSENTE** | el bono fisico desaparece en Eula, Freminet, Razor y Xinyan |

Las otras 14 llegan bien: `hp`, `atk`, `def`, `critRate_`, `critDMG_`, `eleMas`, `enerRech_` y las
7 banderas `sel_*` restantes. `hidratarPerfiles` copia todo lo que sea `number`; lo unico que pierde
son los 3 strings de curva y la clave que el extractor no genera.

Medido, no razonado:

```
projectProfile({leveling}, EulaHidratada, 90)  ->  LANZA
validateTemplate(plantillaHidratada)           ->  0 errores   <- NO lo detecta
```

### La plantilla de HOY funciona (verificado, para no romperla)

```
validateTemplate(plantillaActual)  ->  0 errores, 0 avisos, autopruebas 4/4
proyectar a nivel 90              ->  6/6 personajes OK
  Furina 1192 -> 15307    Eula 1030 -> 13226    Ganyu 763 -> 9797
```

Ese `1192 -> 15307` **confirma la formula**: `1191.65 x (1 + 11.845215) = 15307`. `curve_hp` no es
un multiplicador de nivel, es el incremento total a 90, y `growth` lo reparte en 89 pasos.

### Que es `curve_hp` exactamente (corregido: antes estaba mal en este documento)

Aqui decia "la fuente solo da el nombre, no el valor". **Es cierto a medias**, y el valor no es una
tabla de curvas:

```
curve_hp = (HP a nivel 90 / HP a nivel 1) - 1
```

Comprobado en 6 personajes: `hp1 * (1 + curve_hp)` da entero exacto (Furina 15307, Albedo 13226,
Ganyu 9797). **NO es un multiplicador de nivel**: es el incremento TOTAL a 90, y `leveling.growth`
lo reparte (`base_hp * curve_hp / 89` por nivel).

**Consecuencias que importan para la decision:**

1. **No sirve reusar `catalog.curves`.** Esa tabla tiene `GROW_CURVE_ATTACK_101..305` y
   `CRITICAL_*`; los personajes usan `GROW_CURVE_HP_S4/S5` y `ATTACK_S4/S5`. **Nombres distintos,
   cero solape.** (Verificado: `en la tabla: false` para las cuatro.)

2. **Es derivable de ambr, pero solo para HP.** ambr da `hp1` (1191.65) y `promote[].addProps`
   con el HP acumulado por fase (4893.559 en la fase 6). Con eso se reconstruye el HP a 90 y de ahi
   el cociente. Para `curve_atk` **no funciona igual**: solo 24 de 123 dan entero exacto
   (DEF cuadra en 120/123). Asi que hay que ver como trata ambr el ATK antes de generarlo.

3. **Pesa poco: 8 KB de los 61.** Si al final se queda en la plantilla, no es un problema de peso.

### El siguiente paso, sin ambiguedad

1. **Corregir el extractor** en dos cosas:
   - `sel_physical`: leer `noElement` del perfil (hoy la clave existe y nadie la usa).
   - `curve_*` como **numero**: `curve = statNivel90 / statNivel1 - 1`. Para HP sale de
     `hp1` + `promote[].addProps` de ambr. Para ATK hay que ver primero por que solo cuadra en
     24 de 123 (no esta resuelto: **no inventar la formula**).
2. Regenerar y **volver a cruzar las 18 variables** `base_*`. Solo si faltan 0, seguir.
3. Publicar en el repo de datos, `point-template-at.mjs`, verificar en el navegador.
4. Entonces si: `strip-profile-bases.mjs`.

### Y el hueco de producto: los personajes nuevos no salen

`CharacterPicker.tsx:129` pinta `template.baseProfiles`, **no el dataset**. Medido: 138 personajes
en el dataset, 123 en la plantilla; faltan `Manekin` y `Manekina` y **son invisibles en la app**.

El motor **no se toca** para arreglarlo: solo lee `baseProfiles.find(p => p.id === profileId)`
(`optimizer.ts:316,852,2155`) y `validate.ts:136` solo exige que haya al menos uno. Hidratar la
lista desde el dataset es el mismo patron que hidratar `base`, todo en el provider.

### Lo que NO se debe repetir

- Borrar un dato antes de comprobar que el sustituto lo cubre (error 34).
- Dar por bueno un cambio porque `parsePackage` lo acepta (error 35).
- Decir que algo "toca el motor" sin leer el motor (error 37).
- Declarar una clave en el perfil y no implementarla (error 38).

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

**El dataset se lee, nunca se modifica ni se regenera** (2026-12-10). Editarlo o repinearlo para que
un caso encaje rompe las actualizaciones futuras. Si un dato parece faltar, se arregla **como lo lee
el codigo**; solo si la fuente entera no lo trae se declara ausente. El pin avanza solo cuando el
repo de datasets publique un commit nuevo y sano, no antes.

`genshin-db` (MIT, 500★) sobre `GenshinData`. **No se extraen datos de GO**: se estudia su
comportamiento, nada mas. GO omitia 13 sets y copiarlos habria sido heredar su decision.

Cobertura verificada contra la fuente (herramienta retirada al quedarse sin fuente):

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

## `baseProfiles`: `base` BORRADO, los numeros viven en el dataset

> **La plantilla ya no lleva `base`.** Queda `{ id, name, assetKey }` por perfil: la identidad.
> Medido sobre el dataset regenerado (`characters.json`, 138 entradas):
>
> | | |
> |---|---|
> | Claves por entrada | **32** (26 son `stats`, 25 son extra) |
> | De las 25 extra, el dataset trae **como número** | **22** |
> | Como string | **3** — `curveType_hp`, `curveType_atk` y `curveType_def`, que son nombres de tabla, no numeros |
> | Ausentes | **0** — `sel_physical` se emite en las 138 |
> | Peso de la plantilla | **129 KB → 75 KB** |
>
> Las 4 variables que bloqueaban el borrado estan cerradas:
>
> - `sel_physical` — `map.characters.physical` en `profile.json`: 4 personajes (Eula, Freminet,
>   Razor, Xinyan). Se declara, no se deriva del elemento.
> - `curve_hp` / `curve_atk` / `curve_def` — `stat90 = round(stat1 * ratio(tipo))`, y la curva es
>   `ratio - 1`. `map.characters.growthRatio` en `profile.json`. Verificado: **120/123 HP**,
>   **122/123 ATK**, **121/123 DEF** dan el entero exacto; los demas se desvian 1 unidad.
> - `curve_def` usa el tipo de curva de **HP** (`curveOf` en el perfil), que es lo que declara ambr.
>
> **El validador hidrata antes de las autopruebas.** `validateTemplate(template, items, characters)`
> acepta el dataset como tercer argumento; sin el, avisa `W_SIN_DATOS` en vez de reventar con
> `Cannot convert undefined or null to object`.
>
> **El Viajero tiene 7 perfiles** (`Traveler-pyro`...`Traveler-dendro`). `hidratarPerfiles` elige la
> variante por el sufijo del id: sin eso, las 14 variantes del dataset emparejaban por nombre y todas
> se hidrataban como Pyro.

**Estado: hecho y verificado.** 0 errores, 4/4 autopruebas, 6/6 linea base, 1256 tests.

## Aliados: `allyBuffs` — la plantilla ya no sabe quien es Bennett

La plantilla declaraba a los tres aliados por nombre:

```json
"allies": [{ "profileId": "Bennett", "buffs": [...] }]
```

Eso metia un personaje concreto en un fichero que es configuracion, y ademas un
personaje nuevo del dataset no podia ser aliado hasta editar el JSON a mano.

Ahora declara **formulas**, sin decir quien las cumple:

```json
"allyBuffs": [
  { "id": "allyAtkBonus", "formula": "min(ctx_allyAtkRatio * base_atk, 674)" },
  { "id": "allyDmgBonus", "formula": "ctx_allyDmgRatio * 100" }
]
```

El jugador elige el perfil; la formula se evalua con **sus** talentos. Bennett
aporta 192.70 y Mona 60.00 sin que la plantilla los nombre; un personaje cuyo
burst no exponga ese parametro aporta 0, que es la verdad. `TeamPicker` lista
los 131 perfiles. El formato viejo `allies` se sigue leyendo.

### Tres defectos que aparecieron al limpiarlo

**1. Los buffs de Bennett y Mona valian 0 en silencio.** `team.ts` construia las
variables del aliado solo con `finalStats`, `derivedStats` y `base_*`: una
formula que usaba `ctx_allyAtkRatio` fallaba con "variable desconocida" y el
aliado aportaba nada. La interfaz decia que estaba puesto. Solo sumaba el `15`
escrito a mano de Xiangling.

**2. El buff usaba el `base_*` del nivel 1.** Bennett aportaba 16.15 en vez de
192.70: doce veces menos, con un numero plausible que nadie miraba. Ahora pasa
por `projectProfile`, el mismo camino que la hoja del personaje.

**3. `party_others_ally_res` no coincidia con nada.** El motor genera
`party_others_allyResShred` (el id tal cual); la plantilla declaraba otro nombre.
Latente hoy, real con el primer objetivo que use el buff.

Los tres tienen test en `team.spec.ts`.

## La plantilla, sin residuos de personaje ni de arma

| Que | Cuanto | Estado |
|---|---|---|
| `allies` con 3 nombres | 3 | borrado, sustituido por `allyBuffs` |
| 97 bloques `w_<Arma>` en `context` | 97 | borrados: **ninguna** pasiva del catalogo los usaba |
| `fanfare` y `allyC1` | 2 | borrados: 0 formulas los usaban |
| `skillTrees.talents` (`tal_charged`, `tal_bloom`) | 2 nodos | borrados: eran el cargado de Ganyu y 0 objetivos los usaban |
| `team.maxSize` | 3 | ahora **4**, que es lo que permite Genshin |
| `use-maxLevel`/`slot` en artefactos del catalogo | 63 | corregido antes: el esquema rechazaba el archivo |

**Peso: 129 KB → 67 KB.**

`grep` de `ganyu|furina|bennett|mona|xiangling|amos|frostflake|gentilhomme` en
`objectives`/`derived`/`context`/`allies`/`skillTrees`: **0**.

### Y el fixture que escondia el defecto

`libs/core-engine/test-fixtures/gacha.zenith.json` era una copia congelada de
12.139 lineas que conservaba TODO: `hitChargedBloom`, `hitChargedFull`,
`furinaSalon`, `bennettBurst`, `charged_mult` con 230.4, `bloom_mult` con
391.68, `party_all_bennett_atk`. Un test la cargaba y la validaba como buena.

Ahora `tools/sync-fixture.mjs` la regenera como copia de la plantilla activa. Si
se vuelven a desincronizar, se ve.

### Lo que se aprendio midiendo

- **El `0.56` de Bennett era el valor de nivel 1.** A nivel 10 el ratio es
  **1.008**. El hardcode no solo estaba fuera de sitio: estaba mal.
- **El `60` de Mona tambien estaba en el dataset.** Su burst `Stellaris
  Phantasm` tiene `DMG Bonus = 0.6` a nivel 10, que es exactamente el 60 escrito.
- **El `15` de Xiangling se quedo fuera del catalogo**: es una constelacion (C1),
  y `talents.json` no cubre constelaciones. Si algun dia se modelan, vuelve.
- **Furina no da `DMG Bonus`.** Su burst usa `Fanfare to DMG Increase Conversion
  Ratio`, que es otro mecanismo. Con `allyBuffs` aporta 0, y es correcto: la
  plantilla ya no finge que su burst da un bono plano.

## El mapeo de talentos era por indice, y no es universal

`profile.json` declaraba `talents: { normal: "0", skill: "1", burst: "3" }`. Ese indice es el que la
fuente asigna, pero **no todas las entradas lo comparten**: Mona tiene el burst en el **4**, Vesna en el
**5**, y Ayaka/Ororon/Citlali tambien desplazado. Resultado: **5 personajes se quedaban sin burst** y,
con ellos, sin el parametro que alimenta a los aliados.

Ahora el extractor, cuando el indice no trae la habilidad esperada, la busca por `type` (0 = normal o
skill, 1 = burst, 2 = pasiva). Verificado: **138/138 con burst y con skill**, y 0 pares donde `normal`
y `skill` acaben siendo la misma habilidad.

## `solve()` esta verificado por primera vez

Hasta ahora no habia forma de saber si el optimizador elegia bien: el paquete de ejemplo de la
plantilla tiene `items: 0`, asi que `solve()` solo se habia ejecutado con inventarios vacios.

Con `GOOD_solicitado.json` (106 personajes, 449 armas, 2594 artefactos) y el catalogo del CDN:

| Comprobacion | Resultado |
|---|---|
| Importacion del GOOD | **3043 items, 0 saltados** |
| Los 17 objetivos con Furina | **17/17 devuelven build** |
| 5 personajes distintos con `dps` | **5/5** |
| Control negativo (sin armas) | **0 builds** — el slot `weapon` es obligatorio |

### Dos defectos que solo aparecieron con un inventario real

**1. El catalogo no validaba.** Las 63 entradas de artefacto no llevaban `maxLevel`, que el esquema
exige. `loadInventoryCatalog` rechazaba el archivo ENTERO y la app se quedaba sin catalogo: no
importaba que los hashes cuadraran. Es el caso del auditor en verde sobre un archivo que revienta.

**2. El importador comparaba claves en crudo.** El catalogo usa el nombre visible (`Dull Blade`) y
los formatos de importacion usan el id del juego de origen (`DullBlade`). Casaban 48 de 449 armas y
**ninguna espada**: Furina, que lleva espada, no podia tener build. Ahora se compara normalizado, y
se comprobo que no crea ambiguedad (316 claves siguen siendo 316).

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

> **HISTORICO — cifras equivocadas, se dejan para no reescribir la historia.** Las correctas estan
> en la tabla de arriba y en «PUNTO DE RETOMA». Este parrafo decia que el dataset traia 6 campos de
> 28; medido, trae 17 de las 21 extra como numero, 3 como string y 1 ausente.

`base` llevaba 28 claves; de las 21 extra, el dataset entrega 17 como numero.

| | |
|---|---|
| Lo que el dataset **no** entrega | `sel_physical` (ausente) y las 3 `curve_*` (como string) |

Al borrar los `base` sin resolver esas 4 variables, el equipo dejo de aportar buffs
(`Variable desconocida "base_sel_physical"`) y las autopruebas cayeron de 4/4 a 0/4.
**La plantilla se restauro desde copia.** Hoy tiene 123/123 con `base` y 129 KB.

### Lo que falta para poder borrarlos

El extractor debe resolver **4 variables**, no 22. De donde sale cada una:

| Variable | Como se obtiene |
|---|---|
| `sel_physical` | de `noElement`: quien pega fisico aunque su elemento sea otro. La fuente no lo dice |
| `curve_hp`, `curve_def` | `(stat90 / stat1) - 1`; cuadra en 120 de 123 |
| `curve_atk` | igual, pero **solo cuadra en 24 de 123**: no empezar sin entenderlo |
| `sel_*` (resto), `wt_*`, `critRate_`, `critDMG_`, `eleMas`, `enerRech_`, `level`, `constellation`, `talent_*` | **ya los escribe el extractor**; llegan 17 de las 21 extra como numero |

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

---

## Bitacora de sesiones en paralelo (2026-12-10)

El plan `paridad-por-dominio-paralelo` se ejecuto en varias sesiones sobre esta misma rama. Cada
entrada dice **que archivos toco**, para no atribuir a una sesion el trabajo de otra.

### Sesion 5 - armas y catalogo de stats

Commits: `74ae71c`, `f39fbac`, `e08f34e`, `ab4dec9`. Archivos: `tools/weapon-effects-coverage.mjs`,
`tools/weapon-label-map.json`, `docs/armas-cobertura.md`. **Ningun archivo de la app ni del
dataset.**

Medido, no estimado (`node tools/weapon-effects-coverage.mjs [--list]`):

| | |
|---|---|
| Armas en el catalogo / en `weapons.json` | 253 / 253 |
| Con pasiva traducida | 145 |
| Con porcentajes en `weapons.json` y **sin traduccion en ninguna fuente** | **92** |
| Cobertura real (145 de 237 con pasiva numerica) | **61 %** |
| `weapon-passives.json` vs catalogo | 145 = 145, **0 discrepancias** |
| Pasivas `porCarga` / con `cond` | **53 / 0** |
| Mapa etiqueta -> `statId` | 30 reglas, 449 numeros: 208 stat, 220 descartados, 21 sin regla |

Los 92 incluyen firmas de 5 estrellas: Aquila Favonia, Staff of Homa, Mistsplitter, Key of
Khaj-Nisut, Redhorn, Skyward Harp, Freedom-Sworn, Wolf's Gravestone, The Unforged. Comprobado en
tres archivos con Mistsplitter: el texto tiene `12 % + 8/16/28` por carga, el catalogo no trae
`passives`, `weapon-passives.json` no tiene la clave y la plantilla solo el icono (`:7645`).

Las 53 `porCarga` sin `cond` se aplican **una vez**: `optimizer.ts:1600-1619` deja `mult = 1`
cuando no hay condicional; `entries.ts:139-147` arrastra la marca y `apps/` no la menciona. No se
arregla en datos porque `cond` vive en `catalog.json`, que no se modifica: lo resuelve el 3.3 del
plan leyendo «Max N stacks» del texto.

Entregado para la Sesion 1: el mapa (`tools/weapon-label-map.json`) y la lista literal de los 21
sin regla, que la herramienta imprime en cada corrida.

**Pendiente de esta sesion:** el catalogo de stats (`res_*`, `incHeal_`, `shield_`,
`critRate_charged_`). Esta **bloqueado a proposito**: un stat que ninguna formula lee es una
promesa vacia (error 38), y quienes lo van a consumir son las sesiones 2 y 4. Se declara cuando
digan los names, no antes.

**Fallo propio corregido en esta bitacora:** la tabla del mapa decia «251 evaluados» tomando el
contador de otra seccion; el total real es 449. Un recuento de la propia auditoria que no suma es
el error 46 otra vez.

### Sesion 2 - artefactos (sets y derived)

Commits: `e737ee9`, `a071595`, `07a7444`, `0bd8713`, `187aab0`. Archivos: `sets` y `critRateEff`
de la plantilla, `sets-cobertura.spec.ts`, `sets-condicionales.spec.ts`,
`docs/sets-no-modelados.md`, `docs/sets-hallazgos.md` (detalle completo), y la entrada 89 de
`docs/errores-cometidos.md`. **Ningun archivo del dataset ni del motor.**

**Aviso:** `e737ee9` se llevo **seis** archivos, no tres: el indice es compartido y otras sesiones
tenian preparados `docs/errores-cometidos.md`, `docs/personajes-hallazgos.md` y
`tools/passives-inventory.mjs`. Su contenido quedo igual; solo entro en ese commit. La regla para
no repetirlo es la entrada 89: `git commit -m ... -- <rutas>`.

Medido, no heredado (`artifacts.json` contra la plantilla):

| | |
|---|---|
| Sets en plantilla / en dataset | 63 / 63 |
| Con 4pc declarado | **12** (el documento decia 8) |
| Sin 4pc | 51 (81 %) — alarma roja a proposito |

Corregido contra el texto del dataset:

- **10 sets con el 2pc equivocado**: cuatro con `def_:18` donde dice ATK +18 %, dos con
  `heal_`/`hp_` donde dice Energy Recharge +20 %, dos que dan EM +80 con otra stat (`allDmg_` y
  `hydro_dmg_`), Long Night's Oath a `dmg_plunge_:25`, y Scroll of the Hero con `{}` (da energia, no
  es una stat).
- **Shimenawa** (`allDmg_:50`) y **Desert Pavilion** (`allDmg_:20`, el numero era 40) pasan a
  `dmg_normal_`/`dmg_charged_`/`dmg_plunge_`.
- **Marechaussee** deja de dar `critRate_:36` fijo: el 4pc enciende `marechausseeBuff` y
  `context.values.marechaussee_stacks` (0..3, defecto 3) multiplica 12 por carga en `critRateEff`.
  La build con 3 cargas no cambia.

Verificado: guarda nueva que coteja cada stat del 2pc contra el texto, **probada por mutacion**
(reintroducir `def_` en Heart of the Furnace la pone roja); Marechaussee 12/24/36 tambien por
mutacion (36 fijo -> `41 - 41`); 23 tests de sets y `equipped-from-good` en verde;
`check:genres` OK (484 archivos); auditor 51 OK y **1 fallo ajeno** (`AUD-VAR-03`, 8 variables
`*_dmg_` parciales en los perfiles -> Sesion 3).

**Bloqueado, con su dueno:** contadores de Husk, Vermillion, Nymph, Vourukasha, Fragment y Long
Night -> `context.values` (Sesion 5; Marechaussee demuestra que el mecanismo sirve); `granted*` de
los sets de soporte -> objetivos (Sesion 4); dano plano de Clam, Song y Echoes, y Emblem (25 % de la
recarga) -> cambio 3.4; `res_*` y `shield_` -> Sesion 5.

**Dos hallazgos para otras sesiones:**

1. `evaluar` **no aplica el contexto del tier**; solo `solve` y la fuerza bruta (`optimizer.ts:992`
   y `:2436`). Medido con Marechaussee: 4 piezas y `marechaussee_stacks:1` sin pasar el condicional
   dejan el CR en el base. Influye en la hoja de personaje, no en el ranking. Propuesta pendiente de
   OK: que `evaluar` derive el contexto de los sets equipados igual que `contextoDeConteos`.
2. ~~`apps/web/src/features/optimizer/fixtures/good.json` rompía `check:genres`~~ — **resuelto**: el
   fixture vive en `apps/web/tests/fixtures/good.json`, que la guardia trata como dato
   (`dataDirs`), y `check:genres` pasa (486 archivos). Verificado el 2026-12-10.

---

### Sesion 3 - personajes (pasivas, `declaradas`, `baseProfiles`)

Registro completo: [`docs/sesion-3-personajes.md`](./sesion-3-personajes.md).

Commits: `de40f00`, `b3da6d1`, `fa43b56`, `acdd4e4`. Archivos: `docs/personajes-hallazgos.md`,
`docs/sesion-3-personajes.md`, `tools/passives-inventory.mjs` y la entrada 88 de
`docs/errores-cometidos.md`. **Ningun archivo de la plantilla, de `libs/` ni del dataset.** La
rev. 2 de este bloque entro dentro de `e737ee9` (indice compartido); su contenido es el mismo.

Medido, no heredado:

| | |
|---|---|
| Pasivas en `codex.en.json` (`kind: "passive"`) | **370** en **125** fichas |
| Personajes sin ficha de codex | **0** de 138 (125 nombres: `Traveler` se repite 14 veces) |
| `declaradas` en la plantilla | **2 de 131** (Zhongli, Alhaitham) |
| Pasivas en `characters.json` | **0**: ese archivo no trae efectos, solo stats y curvas |

Reparto de las 370 (`node tools/passives-inventory.mjs`), suma exacta: 84 sin cifra util · 81 dano
condicional · 65 pendientes de gramatica · 61 no dano · 40 stat % · 30 dano estatico · 9 stat plano.

**Bloqueo declarado, no disimulado:** no se pasan las 370 a `declaradas` porque (a) el codex **no
llega al motor** (solo lo leen `CharacterSheetPage.tsx:80` y el editor; el contexto se ata sincrono
en `buildLayout`, `optimizer.ts:536-545`) y (b) no existe una gramatica `etiqueta -> statId`
declarada en la plantilla. Ademas `taste.md` prohibe que la plantilla crezca por personaje. Necesita
sesion 1 para (a) y el mismo patron del extractor de armas para (b).

**Verificado que esta bien:** las `declaradas` de los 2 personajes estan completas (Zhongli: las
tres magnitudes de su A4 y RES -20 %; Alhaitham: su A2), contrastadas con el codex y con GO.

**`AUD-VAR-03` es un falso positivo, no un defecto de datos.** Las 8 claves `*_dmg_` aparecen
exactamente en los personajes cuyo stat de ascension es ese bono (Razor fisico 30; Klee 28,8 /
Yanfei 24; dendro Tighnari y Alhaitham 28,8...), y ausente se lee como **0** (`baseValue`,
`shared-types/src/lib/base.ts:38-40`). Para cumplir la regla habria que escribir 136 ceros: decision
de la **sesion 1** (o la regla distingue "falta" de "cero", o el dataset los emite).

**Tres correcciones propias en este bloque** (entrada 88): "122 no son dano" (Ayaka da DMG y dice
stamina), "112 sin clasificar" (era el patron con el orden invertido, `Max HP is increased by 6%`) y
"40 son un `statId` directo" (ninguna lo es: 23 son de equipo). Regla que queda: un cubo de "no
clasificado" es una pregunta, y toda tabla de reparto se suma antes de publicarse.

**Aplicado (2026-12-10, `46b8e1d`):** las **3 constelaciones declarables** del diff de la sesion 4
estan en `declaradas` con su casilla: Eula C1 `physical_dmg_ 30` (`eulaC1`), Eula C4
`dmg_burst_ 25` (`eulaC4`), Alhaitham C6 `critRate_ 10` + `critDMG_ 70` (`alhaithamC6`). La forma
exacta la fija `constelaciones-declaradas.spec.ts`; sin el condicional el efecto se aplicaria
siempre, y el validador lo caza.

Guardas al cerrar: auditor 51 OK + el fallo `AUD-VAR-03` de arriba (explicado); 20/20 en
`alhaitham-a2`, `alhaitham-a2-tope`, `pasivas-en-finalstats` y `zhongli-parity`; `check:genres`
rojo por `fixtures/good.json`, que es de la sesion 1.

