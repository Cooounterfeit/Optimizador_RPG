# Sesión 2 — Artefactos: qué se hizo y qué queda

Fecha: 2026-12-10 · Rama: `feat/curva-nivel-real` · Dominio: `sets` y `derived` de la plantilla

Este documento existe porque varias sesiones trabajaron en paralelo sobre el **mismo árbol**
(no en worktrees), y el registro se dispersó. Aquí está solo lo de esta línea, con los comandos
que lo demuestran.

---

## Commits de esta sesión

| Commit | Qué contiene |
|---|---|
| `e737ee9` | 2pc de 10 sets corregido + guarda nueva + cifras del documento |
| `a071595` | entrada 89 de `errores-cometidos.md` (commit accidental de archivos ajenos) |
| `07a7444` | Shimenawa y Desert Pavilion pasan a los tres golpes |
| `0bd8713` | Marechaussee con contador 0..3 en vez de 36 fijo |

**Aviso sobre `e737ee9`:** ese commit se llevó **seis** archivos, no tres. El índice estaba
compartido y otras sesiones tenían preparados `docs/errores-cometidos.md`,
`docs/personajes-hallazgos.md` y `tools/passives-inventory.mjs`. Su contenido quedó igual que en
el árbol; solo entró en mi commit. No reescribí la historia en una rama compartida. La regla para
no repetirlo está en la entrada 89: `git commit -m ... -- <rutas>`.

---

## Lo medido (no heredado)

Comando: `node ..\_sets-compare.mjs ..\_sets-report.txt` desde `Optimizador_RPG` (script temporal
fuera del repo). Salida:

```
sets en plantilla: 63
sets en dataset:   63
con escalon de 4:  12  (antes el documento decía 8)
```

El documento `docs/sets-no-modelados.md` afirmaba 8 y 55. Las dos cifras eran de la revisión del
2026-12-08 y ya no describían el archivo. Corregidas a **12 con 4pc (19 %)** y **51 sin 4pc (81 %)**.

---

## Lo corregido

### 2pc que contradecían al dataset (10)

| Set | Declaraba | El dataset dice |
|---|---|---|
| A Day Carved From Rising Winds | `def_: 18` | ATK +18 % |
| Disenchantment in Deep Shadow | `def_: 18` | ATK +18 % |
| Heart of the Furnace | `def_: 18` | ATK +18 % |
| Scarlet Proof | `def_: 18` | ATK +18 % |
| Celestial Gift | `heal_: 20` | Energy Recharge +20 % |
| Silken Moon's Serenade | `hp_: 20` | Energy Recharge +20 % |
| Night of the Sky's Unveiling | `allDmg_: 12` | Elemental Mastery +80 |
| Aubade of Morningstar and Moon | `hydro_dmg_: 80` | Elemental Mastery +80 |
| Long Night's Oath | `allDmg_: 25` | Plunging Attack DMG +25 % |
| Scroll of the Hero of Cinder City | `allDmg_: 12` | 6 de energía al activarse un Nightsoul Burst → `{}` |

Fuente: `Zenith_Optimizer_Datasets/genshin/artifacts.json`, campo `bonuses.two`. No se tocó el
dataset.

### 4pc que declaraban otra cosa (2)

| Set | Declaraba | Ahora |
|---|---|---|
| Shimenawa's Reminiscence | `allDmg_: 50` | `dmg_normal_/charged_/plunge_: 50` |
| Desert Pavilion Chronicle | `allDmg_: 20` | los tres golpes a **40** |

### Marechaussee: cargas seleccionables

- 4pc: `effects: {}` + `context: { marechausseeBuff: 1 }`.
- `context.values.marechaussee_stacks`: `0..3`, defecto **3**.
- `critRateEff`: `... + if(cond_marechausseeBuff, 12 * ctx_marechaussee_stacks, 0)`.

Antes: `critRate_: 36` fijo, que regalaba 36 con 0 cargas.

---

## Lo verificado

| Qué | Cómo | Resultado |
|---|---|---|
| Guarda nueva del 2pc | `npx vitest run apps/web/src/features/optimizer/sets-cobertura.spec.ts -t "cada stat del 2pc"` | verde |
| La guarda **falla** con el bug | se puso `def_: 18` en Heart of the Furnace | rojo: *"declara `def_` pero el 2pc dice ATK +18 %"* |
| Marechaussee 12/24/36 | `sets-condicionales.spec.ts` | verde |
| La prueba **falla** con 36 fijo | se cambió la fórmula a `36` | rojo: `41 - 41` |
| Suites del dominio | `sets-condicionales` + `equipped-from-good` | **23 pasan** |
| Guardia de géneros | `npm run check:genres` | OK, 484 archivos |
| Auditor | `node tools/audit.mjs` | 51 OK + 1 fallo ajeno (abajo) |
| Alarma de cobertura | `sets-cobertura.spec.ts` | **roja a propósito**: 51 de 63 sin 4pc > 33 % |

El motor **sí** aplica el contexto del tier en la búsqueda: `optimizer.ts:992-1035` (particiones)
y `optimizer.ts:2436` (`contextoDeConteos`, fuerza bruta). Por eso la build de Neuvillette con 3
cargas sigue dando 36 de CR.

---

## Lo que no se pudo cerrar, y por qué

| Tema | Bloqueo |
|---|---|
| Golden Troupe, Finale, Nighttime Whispers, Scarlet Proof | nada: son las 4 casillas siguientes, en mi sección |
| Husk, Vermillion, Nymph, Vourukasha, Fragment, Long Night | necesitan contador en `context.values`, sección de la **Sesión 5**. Marechaussee demostró que el mecanismo sirve; falta coordinar el nombre |
| Noblesse, Tenacity, Instructor, Gilded, Silken Moon | `granted*` son objetivos de la **Sesión 4** |
| Ocean-Hued Clam, Song of Days Past, Echoes | daño plano: cambio **3.4**, requiere OK del usuario |
| RETRACING Bolide 2pc, Thundersoother/Lavawalker 2pc, Tiny Miracle 2pc | la stat no existe: `shield_` y `res_*` los añade la **Sesión 5** |
| Emblem 4pc | 25 % de la recarga: un escalón solo admite números o condicionales 0/1 → cambio **3.4** |
| Crimson Witch 4pc, Blizzard 4pc, Pale Flame 4pc | dependen de daño de reacción, condición de enemigo y cargas; se quedan documentadas |

---

## Hallazgo que afecta a otra sesión (motor)

`evaluar` —el camino de la hoja de personaje— **no aplica el contexto del tier**; solo lo hacen
`solve` y la fuerza bruta. Medido: con 4 piezas de Marechaussee y `marechaussee_stacks: 1` sin
pasar `marechausseeBuff`, el CR se queda en 5 (el base).

Consecuencia: en la hoja, Marechaussee muestra 0 de CR hasta que se enciende la casilla. El
**ranking del optimizador no cambia**. Es preexistente para Berserker, Bolide, Heart of Depth y
Martial Artist, pero ahora se nota porque Marechaussee tenía un número fijo que sí se aplicaba.

Propuesta (código compartido, pendiente de OK): que `evaluar` derive el contexto de los sets
equipados igual que `contextoDeConteos`. Sin `tier.context` en la plantilla no cambia nada.

---

## Hallazgo que afecta a la Sesión 1

`apps/web/src/features/optimizer/fixtures/good.json` **rompe `check:genres`**: contiene
`"slotKey": "plume"`, `"sands"`, `"goblet"`. La guardia pide mover ese dato a `demo/` o eximirlo
**por regla, no por archivo**. Yo borré el fixture que había generado; volvió a aparecer, así que
lo está usando la Sesión 1.

---

## Fallo del auditor que no es de sets

`AUD-VAR-03`: 8 variables `*_dmg_` existen solo en parte de los 138 perfiles
(`physical_dmg_: 1/138`, `pyro_dmg_: 2/138`, …). Es de perfiles → **Sesión 3**. Se deja registrado
para que no se confunda con un fallo de sets: no toqué ninguna de esas variables.

---

## Reglas de `errores-cometidos.md` que se aplicaron aquí

1. **Error 1** — cada prueba nueva se vio fallar con el bug reintroducido (dos veces: 2pc y Marechaussee).
2. **Error 15** — antes de decir que la HP de un arma "faltaba", se abrió `weapons.json` y estaba.
3. **Error 32** — no basta con que el set exista: se comprobó el texto del 2pc fila por fila.
4. **Error 36** — orden consumidor → sustituto → verificación antes de tocar cada escalón.
5. **Error 45** — las cifras del documento se midieron sobre los 63, no sobre una muestra.
6. **Error 59** — el "8 de 63" del documento se volvió a medir: eran 12.
7. **Error 73** — el contador de Marechaussee se comprobó consumiéndolo en una fórmula, no declarándolo.
8. **Error 89** — commit por ruta; el primero se llevó archivos ajenos y quedó registrado.
