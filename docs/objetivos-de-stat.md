# Objetivos de stat: defensa, recarga, maestría y aporte al equipo

Fecha: 2026-12-09 · Sesión 4 · Rama `feat/curva-nivel-real`

## Qué se hizo

Cinco objetivos nuevos en `apps/web/public/examples/genshin.zenith.json`, todos `linear` y
`monotonic`, cada uno leyendo el derivado que ya usan las fórmulas de daño:

| Objetivo | Fórmula | Para qué |
|---|---|---|
| `maxEm` | `emTotal` | un set de reacciones se elige por maestría |
| `maxEr` | `erEff` | un soporte que cambia daño por recarga |
| `maxCr` | `critRateEff` | el mismo derivado con el tope de 100 |
| `maxCd` | `critDmgEff` | ídem |
| `grantedAtkPct` | `if(cond_tenacityBuff, 20, 0)` | lo que el build **da al equipo** |

No se añadió maquinaria al motor: `kind: 'linear'` ya existía (`maxHp`, `maxDef`, `maxAtk`) y
`constrainableStats` ya incluye ER, EM, HP%, DEF% y ATK%. Lo que faltaba era **declarar** los
objetivos, no implementarlos.

## Evidencia medida

`apps/web/src/features/optimizer/objetivos-de-stat.spec.ts`, 6 casos:

1. Cada objetivo existe, es `linear`, es `monotonic` y su fórmula es exactamente el derivado.
2. **Sin equipo**, con la cadena real (dataset → hidratación → motor), los cuatro devuelven las
   base del juego: CRIT Rate 5, CRIT DMG 50, recarga 100, maestría 0. Y `grantedAtkPct` = 0.

**Visto fallar a propósito** (mutación, no confianza): cambiando `erEff` → `enerRech_` y
`critRateEff` → `critRate_` salen **3 rojos** — dos de declaración y uno del cálculo real
(`expected +0 to be close to 5`). Revertido, 6 en verde.

## Guardas

| Guarda | Resultado |
|---|---|
| `npm run check:genres` | OK, 484 archivos |
| `node tools/audit.mjs` | 51 OK, 1 fallo: `AUD-VAR-03` |
| `objetivos-de-stat` | 6/6 |
| `objective-list` + `objective-groups` + `score-breakdown` | 32/32 |
| `nx run web:typecheck` | **no llega a correr** |

**`AUD-VAR-03` no es mío.** Las 8 variables (`physical_dmg_`, `pyro_dmg_`…) son la familia
elemental, que ninguna fórmula mía toca. Comprobado con un `git stash` puntual del fichero: el
auditor da el **mismo fallo sobre HEAD**. Es el dataset publicando cada bono elemental solo en los
personajes de ese elemento (`pyro_dmg_: 2/138`), y le toca a la sesión de personajes/infra.

**El typecheck está bloqueado por otras sesiones**, no por este cambio: `nx run web:typecheck`
falla antes en `@zenith/datasets`, `@zenith/core-engine` y `@zenith/inventory`. Cuando esas ramas
de trabajo se estabilicen, el comando vuelve a ser la puerta.

## Lo que queda bloqueado, y con qué nombre

No se declararon objetivos que hoy devolverían **cero siempre**: un objetivo constante elige una
build al azar y encima parece que funciona.

| Objetivo | Falta | Dueño |
|---|---|---|
| `maxHeal` | la familia `incHeal_` / `heal_` en `stats` | sesión 5 |
| `maxRes` | las familias `res_pyro` … `res_physical` en `stats` | sesión 5 |
| `grantedEm` | un condicional de equipo que dé EM (Instructor, Gilded Dreams) | sesión 2 |
| `grantedDmgPct` | condicionales de equipo que den daño (Noblesse, Archaic Petra, Scroll) | sesión 2 |

### Contrato de nombres para que esto crezca sin romperse

- **Sesión 2**: cada bono de equipo que declare va en `context.conditionals` con un nombre
  `<fuente>Buff` (`noblesseBuff`, `archaicBuff`, `scrollBuff`, `instructorBuff`), como ya están
  `tenacityBuff`, `depthBuff`, `bolideBuff`, `martialBuff` y `berserkerBuff`.
- **Sesión 4** (yo): en el **mismo cambio** que se añade el condicional, se suma su valor a la
  fórmula de `granted*`. Un condicional declarado y no sumado deja el set de soporte invisible,
  que es justo el agujero que este objetivo existe para cerrar.
- **Sesión 5**: al añadir `stats` nuevas (RES, curación), `maxRes` y `maxHeal` se declaran igual
  que los de arriba, leyendo un derivado, nunca una stat cruda.

## Lo que no se tocó

- `3.2` (patrones de golpe en `isHitDamage`) es de la sesión 1: vive en `libs/datasets` y cambia lo
  que cuenta como golpe para **todas** las plantillas.
- `objectives` es mío; `sets`/`derived` de la 2, `declaradas` de la 3, `stats` de la 5.

## Incidente de la sesión compartida

El commit `e737ee9` («fix(sets): el 2pc de 10 sets…», de la sesión 2) **barrió el cambio de
plantilla de este documento** porque las dos sesiones comparten el mismo árbol de trabajo. Ya está
registrado en `docs/errores-cometidos.md`. Consecuencia práctica: el cambio está en `main` de la
rama, pero mezclado con otro dominio, y este spec se commitea aparte.
