# Revisión de integración — 2026-12-10

Revisión del árbol después de que las cinco sesiones en paralelo terminaran. Todo lo que sigue se
midió sobre el árbol actual; ningún número está heredado de los documentos de sesión.

## Veredicto

**El árbol integrado está sano salvo la alarma que está roja a propósito.**

| Comprobación | Comando | Resultado |
|---|---|---|
| Suite completa de la app | `npx vitest run` (JSON) | **981 de 982** |
| La única roja | `sets-cobertura.spec.ts` | alarma: 51 de 63 sin 4pc (81 %) > 33 % — **a propósito** |
| Tipo, 5 librerías | `tsc --noEmit` por `tsconfig.lib.json` | **0 errores** (shared-types, datasets, inventory, data-access, core-engine) |
| Tipo, app | `tsc --noEmit -p apps/web/tsconfig.app.json` | **0 errores** |
| Guardia de géneros | `npm run check:genres` | OK, **486** archivos |
| Auditor, disco | `node tools/audit.mjs` | **SIN FALLOS**, 53 comprobaciones OK |
| Auditor, pin | `node tools/audit.mjs <pin>/genshin` | **1 fallo**: `AUD-DOC-02` (ver «deuda») |
| Prueba negativa del auditor | `node tools/audit-selftest.mjs` | **TODO OK** (10 casos) |

## Colisiones entre sesiones

No se perdió trabajo, pero la autoría quedó mezclada:

| Qué | Evidencia | Estado |
|---|---|---|
| `e737ee9` (sets) llevó archivos de personajes | el commit incluye `docs/personajes-hallazgos.md` y `tools/passives-inventory.mjs` | contenido correcto; ya registrado como error |
| Mi bloque de sesión 1 acabó en `cadd828` (sesión 5) | `git log -S "Commits de esta sesion"` | separado en `docs/sesion-1-infra.md` |
| **La plantilla la editaron dos sesiones**: sets (`e737ee9`, `07a7444`, `0bd8713`) y objetivos (`a35f7aa`) | mismo archivo, commits distintos | **sin pérdida**: verifiqué que están las 5 casillas de objetivos, el 2pc corregido, Shimenawa/Desert y Marechaussee |
| `state.md` y `errores-cometidos.md` los tocaron todas | varios commits | esperado; es el punto donde se mezcla la autoría |

## Contradicciones: cuáles eran reales

| # | Lo que decían | Verdad medida | Estado |
|---|---|---|---|
| 1 | «12 y 51 (19 %)» frente a «51 de 63 sin 4pc» | 12/63 = 19 % (con 4pc), 51/63 = 81 % (sin) | **falsa alarma**: la redacción era ambigua; corregida en `sets-hallazgos.md` |
| 2 | 269 «+3 niveles» y una suma que usa 267 | la cubeta automática da **267**; Varka C3/C5 (2) caen en `sinNumero`: 267 + 2 + 91 + 77 + 123 = 560 | **real**: corregido en `constelaciones-diff.md` |
| 3 | «dos con `allDmg_` donde dice EM +80» | uno era `allDmg_:12` y el otro `hydro_dmg_:80` | **real**: corregido en `state.md`; la tabla de `sets-hallazgos.md` ya era correcta |
| 4 | `check:genres`: 486 frente a 484 | **486**; las otras sesiones midieron antes de que existieran `test-rutas.ts` y el fixture | **falsa alarma** (momentos distintos) |
| 5 | `AUD-VAR-03` «es de sesión 3» y «es de sesión 1» | el dato es del dataset y la regla es del auditor; **decidido aquí** (abajo) | **resuelto** |
| 6 | Auditor: 3 fallos frente a 1 | **1 con el disco** (nada) y **1 con el pin** (`AUD-DOC-02`); antes de esta revisión eran 1 y 3 | **real**: faltaba decir contra qué dataset corre |
| 7 | Commits de la sesión 3: `e737ee9` frente a `acdd4e4` | `e737ee9` barrió dos de sus archivos; `acdd4e4` es su propio registro | **ambos ciertos**, impreciso el listado |
| 8 | `declaradas`: 0, 1 o 2 de 131 | **2 de 131** (Zhongli, Alhaitham) — verificado en la plantilla | **real**: las tablas viejas de `state.md` son históricas |
| 9 | Armas: 241 frente a 251 porcentajes | la herramienta imprime **251** (texto) y **192** (catálogo, 76,5 %); 61 armas cortas | **real**: tabla actualizada en `armas-cobertura.md` |
| 10 | «252 candidatas restantes» | 256 − 6 revisadas (Eula C1/C4, Alhaitham C2/C6, Neuvillette C2/C6) = **250** | **real**: corregido |
| 11 | `good.json` en `src/...` y en `tests/...` | el de `src` **ya no existe**; el bueno es `apps/web/tests/fixtures/good.json`; la guardia pasa | **real**: referencia actualizada en `state.md` |

## Lo que corregí en esta revisión

**Auditor** (`tools/audit.mjs`), dos reglas que daban falsos positivos:

1. `AUD-VAR-03`: las 8 variables `*_dmg_` pueden faltar en parte de los perfiles porque un personaje
   de otro elemento vale 0. La excepción es **cerrada** (`PARCIAL_ES_CERO`): cualquier otra variable
   parcial sigue siendo fallo. Fijado por el caso **C3** del test negativo, y el caso **C2**
   (`sel_pyro`) demuestra que la excepción no se come el resto.
2. `AUD-PROF-02`: `curves` se emite aparte y se lee de `map.characters.curves`; no tener bloque en
   `map` no es un huérfano (error 83).

**Prueba negativa del auditor** (`tools/audit-selftest.mjs`): el caso «dataset sano» estaba **en
rojo antes de esta revisión**. La causa era el fixture, no el auditor: declaraba `sha256` donde el
contrato pide `catalogSha256`. Corregido; ahora los 10 casos pasan.

**Documentos**: las cifras de las filas 1, 2, 3, 8, 9, 10 y 11 de la tabla anterior.

## Deuda abierta, con dueño

| Deuda | Dueño | Qué falta |
|---|---|---|
| El pin del dataset va por detrás del disco | sesión 1 | **No se toca**: el dataset no se modifica ni se regenera (rompería las actualizaciones). Tampoco se repinea al commit actual del repo, porque publica `ascension: 0` para los 138. `AUD-DOC-02` seguirá ahí hasta que el dataset publique un commit sano; `check:datasets` no entra al CI mientras tanto |
| `evaluar` no aplica el contexto del tier | sesión 2, **OK** | propuesta escrita en `sets-hallazgos.md`; solo afecta a la hoja, no al ranking |
| 3 constelaciones declarables sin aplicar | sesión 3 | **cerrada el 2026-12-10** (`46b8e1d`): Eula C1/C4 y Alhaitham C6, con su casilla y su guarda |
| 250 constelaciones sin revisar | sesión 4 | lectura una por una |
| 53 armas `porCarga` sin `cond` | sesión 5, bloqueado | depende del 3.3 (leer efectos del texto) |
| 51 sets sin 4pc | sesión 2 | fase 1 del plan; la alarma lo vigila |
| `check:datasets` fuera del CI | sesión 1 | entra cuando el pin y el disco coincidan |

## Lo que no verifiqué

- Que las 3 constelaciones propuestas den el número esperado: **no están aplicadas**, así que no hay
  nada que medir todavía.
- Las 449 reglas del mapa de armas, una por una: la herramienta imprime el reparto y lo reproduje,
  pero no revisé cada etiqueta contra el texto.
