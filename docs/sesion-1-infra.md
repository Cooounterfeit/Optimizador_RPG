# Sesión 1 — infraestructura y explicación

Fecha: 2026-12-09. Rama: `feat/curva-nivel-real`.

Este documento existe porque el árbol se comparte entre varias sesiones y un bloque dentro de
`state.md` puede acabar dentro del commit de otra. Aquí está lo de esta sesión, con sus hashes y su
evidencia, para que no dependa de quién commiteó qué.

## Commits

| Commit | Qué cierra |
|---|---|
| `1770edd` | El CI deja de depender de archivos fuera del repo |
| `c0bc24d` | `explainBuild` recibe `talentValues`; el desglose deja de dar ceros |

> El bloque de `state.md` de esta sesión se commiteó dentro de `cadd828` (otra sesión commiteó el
> archivo entero). El contenido es correcto; la autoría quedó mezclada. No se reescribe historia.

## 1. El CI estaba rojo por diseño

**Qué pasaba.** Ocho specs leían archivos que solo existen en la máquina del autor:

```
../GOOD_solicitado.json
../Zenith_Optimizer_Datasets/genshin/*.json
```

En CI no existen, así que `readFileSync` lanzaba y el job fallaba siempre. No era un defecto de
cálculo: era una dependencia que nadie traía.

**Qué se hizo.**

- Fixture del GOOD en `apps/web/tests/fixtures/good.json` (12,1 KB, Eula/Zhongli/Alhaitham),
  generado por `tools/make-parity-fixture.mjs`. Lo leen los 4 specs afectados.
- `ci.yml` clona el dataset al lado del repo, en **el mismo commit que fija la plantilla**
  (`c9390cc…`), no en `main`.
- Las rutas de las pruebas ya no salen de `process.cwd()`: `vite.config.mts` publica
  `ZENITH_REPO_ROOT` en `test.env` y `apps/web/src/test-rutas.ts` lo expone. Antes el mismo spec
  fallaba lanzado desde `apps/web` y pasaba desde la raíz.
- `check-dataset-pin --solo-local` añadido al CI.

**Verificado.**

```
sha256 de characters.json en el commit clonado = d6d5ed57…  (= el declarado en la plantilla)
check:genres                                   OK (486 archivos)
check-dataset-pin --solo-local                 verde contra el pin
```

**Bloqueo declarado.** `check:datasets` (audit) contra ese mismo commit da **3 fallos**:

```
AUD-VAR-03   8 variables *_dmg_ solo en parte de los perfiles
AUD-PROF-02  fetch declara `curves` sin mapeo
AUD-DOC-02   cifras de state.md que no cuadran con los archivos
```

No se añade al CI hasta cerrarlos: un gate rojo desde el primer día no se mira.

## 2. El desglose explicaba el número con ceros

**Qué pasaba.** `evaluar` calculaba el score con los coeficientes reales y llamaba a
`explainBuild` sin `talentValues`. `buildLayout` resuelve cada `ctx_<talento>` desde ahí y, sin
ellos, cae al `default` (0). Medido en Alhaitham: score 10315,14 y desglose
`ctx_t_skill_param1 = 0`, donde el dataset da 3,2912.

**Qué se hizo.** `explainBuild` acepta `talentValues` como séptimo parámetro y lo pasa al layout;
`evaluar` se lo pasa; `evalGraph` también lo acepta. No cambia el score ni el ranking: cambia la
explicación.

**Verificado como manda el registro de errores.**

- Test unitario en `calculator-context.spec.ts`: con el paso de `talentValues` comentado, sale
  `expected +0 to be close to 3.2912`. Restaurado, verde.
- Test de punta a punta en `alhaitham-parity.spec.ts`: el flujo real expone 3,2912 y 2,63296.
- `core-engine`: 401 pruebas en verde (3 skipped distintas).
- Typecheck de `core-engine` y de `apps/web`: limpio.

## 3. El clasificador exigía "DMG" para llamar golpe a algo (commit `d3a0cc2`)

**Qué pasaba.** `isHitDamage` (`libs/datasets/src/lib/talent-classify.ts:94`) devolvía `false` si el
nombre del parámetro no llevaba "DMG". En el dataset hay familias enteras de daño que no lo dicen:
`Aimed Shot` (42), `DoT` (10), `Charged Attack` y el cargado de un personaje concreto (9) y
`Riptide Slash`. Quedaban fuera del selector: el golpe principal de Neuvillette no se podía
optimizar.

**Alcance: lo definió GO, los valores salen del dataset.** GO modela `charged.aimShot` y
`Equitable Judgment` como fórmulas de daño (`libs/gi/sheets/.../data.test.ts`), así que excluirlas
era una omisión nuestra, no una decisión.

**Qué se hizo (cambio de contrato, aditivo y opcional).**

- `shared-types`: `talentVars.hitPatterns?: string[]`.
- `libs/datasets`: `isHitDamage(parametro, aceptar?)`. El patrón abre la puerta al nombre; la lista
  de exclusiones sigue mandando.
- Plantilla: `Aimed Shot`, `DoT`, `Charged Attack`, `Riptide Slash`, `Equitable Judgment`.

**Medido** con la función real sobre el dataset: **1904 → 1966 golpes (+62)**.

**Verificado.** Unitarias con y sin patrón; negativo del `Charged Attack Stamina Cost` que está al
lado; negativo de `DMG Absorption` con un patrón que intenta rescatarlo; punta a punta con
Neuvillette, Ganyu y Diluc. Quitando los patrones de la plantilla, la prueba sale roja (3 de 4);
restaurados, verde. `datasets` 152 pruebas, tipo limpio en 6 proyectos, `check:genres` OK (487).

## Propiedad de archivos

Las otras sesiones no tocan estos; si ven un fallo ahí, lo apuntan y lo arregla esta:

```
apps/web/src/test-rutas.ts
apps/web/tests/fixtures/good.json
tools/make-parity-fixture.mjs
apps/web/vite.config.mts
apps/web/src/features/optimizer/referencia.ts
.github/workflows/ci.yml
libs/datasets/src/lib/talent-classify.ts
libs/datasets/src/lib/talent-vars.ts
libs/shared-types/src/lib/game-template.ts (bloque talentVars)
apps/web/src/features/optimizer/hits-declarados.spec.ts
```

## Lo que sigue

- **3.3** (efectos de arma desde `weapons.json`) y **3.4** (`SetTier` con efectos): siguen esperando
  aprobación, con alternativas e impacto en las otras plantillas.
- Coordinación: `ab4dec9` (otra sesión) ya empezó el mapa etiqueta → `statId` del arma, que es la
  mitad del 3.3. No duplicar.
