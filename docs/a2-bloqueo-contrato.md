# Bloqueo: el A2 de Alhaitham no cabe en el contrato actual

Fecha: 2026-12-08. Fase 3 del plan.

## El mecanismo a un subgrupo de golpes: HECHO

`abilities` acepta `"<habilidad>:<subgrupo>"`, y el filtro de
`apps/web/src/features/optimizer/hit-objectives.ts` compara el subgrupo contra el **nombre** del
golpe, normalizado.

```json
{ "kind": "flatDamage", "hpScalePct": 0.01, "abilities": ["skill:projection"] }
```

- El esquema **no cambia**: `abilities` ya era `string[]`.
- El motor **no se toca**: el filtro vive en `apps/`.
- 5 pruebas en `a2-subgrupo-golpes.spec.ts`, con los nombres literales del dataset. Veredicto de
  mutación: volviendo al filtro por habilidad, fallan 3 de 5.

## El problema: el A2 real no es `flatDamage`

Texto literal del codex:

> *"Each point of Alhaitham's Elemental Mastery will increase the DMG dealt by **Projection
> Attacks** and **Particular Field: Fetters of Phenomena** by 0.1%. The DMG of both aforementioned
> abilities can be increased by a maximum of 100% this way."*

Es un **bono de daño en porcentaje** que:

1. Escala con **EM** (0,1 % por punto).
2. Tiene **tope** (100 % → a partir de EM 1000 deja de subir).
3. Aplica a **dos** objetivos distintos: `skill:projection` y `burst`.

Los tres campos de efecto que existen hoy no lo cubren:

| Campo | Qué expresa | Sirve para el A2 |
|---|---|---|
| `stat` | un valor **fijo** sobre una estadística | no: el valor depende del EM |
| `flatDamage` | un valor **plano** sumado al golpe, proporcional al HP | no: no es plano ni es % de daño |
| `resShred` | resta de RES | no |

## Opciones

### A. Extender el contrato (requiere `libs/shared-types`)

Añadir un cuarto `kind: 'dmgBonus'` con:

```ts
kind: 'dmgBonus'
statId: 'dmg_skill_'      // o un selector por subgrupo
perPoint: 0.1             // % por punto de EM
scaleStat: 'eleMas'
cap: 100                  // tope del bono
abilities: ['skill:projection', 'burst']
```

- **Toca** `libs/shared-types/game-template.ts` y `libs/datasets/declaradas.ts`.
- **No toca** `libs/core-engine`: el término que produce es una fórmula
  (`min(0.1 * emTotal, 100)`), que el motor ya sabe evaluar.
- Coste estimado: pequeño, y sirve para cualquier personaje con "bono que escala con un stat".
  Hay varios en el catálogo (Crimson Witch, Gilded Dreams, Emblem).

**Es la opción que recomiendo**, pero necesita tu aprobación porque el plan dice que
`libs/shared-types` no se toca sin ella.

### B. Sin cambios: no declarar el A2

Alhaitham se mediría sin su A2, lo que con EM 400 son **16,3 % de error** (medido). Se queda en
`docs/sets-no-modelados.md` equivalentes, y se dice.

### C. Workaround: casilla + valor fijo

Un `stat` con `conditional` y valor fijo por EM concreto. Es mentira: el valor dependería de la
build del jugador y no de lo que declare la plantilla. **Descartada, es el error 33.**

## Estado

- El mecanismo A2 está **hecho y probado**. Sirve para cualquier efecto que sea `stat` o
  `flatDamage` sobre un subgrupo de golpes.
- El A2 real de Alhaitham queda **bloqueado** hasta que se decida A o B.
- Nada de esto bloquea las Fases 1 y 2, que siguen avanzando.
