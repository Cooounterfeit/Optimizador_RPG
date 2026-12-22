# Sets sin modelar

Decision explicita sobre cada set del dataset que **no** tiene bono de 4 piezas en la plantilla.
La lee `apps/web/src/features/optimizer/sets-cobertura.spec.ts`: todo set debe tener 4pc declarado
(plantilla) o figurar aqui con su motivo.

Actualizado 2026-12-19: **59 de 63 sets con 4pc en la plantilla (94 %)**; quedan **4** (Prayers, pieza
única sin 4pc en el dataset). Textos de bono desde `artifacts.json` (ambr); formulas Lunar/Stellar
desde `Zenith_Optimizer_Datasets/genshin/reactions.json` (Fandom rev. 2225085, CC BY-SA, contrastado con KQM).

| Set | Motivo |
|---|---|
| Prayers for Illumination | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Destiny | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Wisdom | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers to Springtime | Pieza unica (corona): el dataset no define bono de 4pc |

## Notas

- **Lunar/Stellar (6 sets)**: modelados con `lsEmBonus = 6*EM/(EM+2000)`, `lunarReactionBonusTotal`, `stellarReactionBonusTotal`, contextos `lunar/stellar_base_bonus` y `*_reaction_bonus`, y objetivos `reaction_lunar_charged`, `reaction_lunar_crystallize`, `reaction_stellar_swirl`. Aproximaciones declaradas: objetivo de un solo portador (los pesos 0.6/0.3/0.05/0.05 y el crit del mayor contribuyente no se agregan de equipo); el daño **directo** de LB/LC/Stellar-Conduct no tiene objetivo genérico (usa coeficiente de habilidad, va por hit-objectives en el futuro).
- **Resolution of Sojourner**: modelado con `hitAbilities` en `talentVars` (Charged/Aimed -> `charged`), `sojournerBuff` y derivado `critMult_charged`; `hit-objectives.ts` elige `critMult_<ability>` si la plantilla lo declara.
- **Echoes of an Offering**: `echoesBuff` (proc de Valley Rite) suma `0.7 * totalAtk` en `flatBonus_normal`.
- **Deepwood Memories**: modelado con `deepwoodBuff`; el shred de 30 % se aplica en `enemyResMult` solo con `base_sel_dendro` (hits Dendro).
- **Sets de utilidad** (Gambler, The Exile, Scholar, Adventurer, Lucky Dog, Traveling Doctor): 4pc declarado con etiqueta explicita "sin efecto en dano/stats"; no afectan a ningun objetivo calculado.
- **Viridescent Venerer**: Swirl +60 % con `vvBuff`; RES shred via contexto `char_res_shred`.
- **Maiden Beloved**: `maidenBuff` (+20 % incoming healing) y derivado `incHealTotal`.
- **Ocean-Hued Clam**: `clamHealing` (0-30000) y derivado/objetivo `clamDamage` (90 % de curacion acumulada).
- **Tiny Miracle 4pc** y **Defender's Will 4pc** suman RES en `resTotal`.
- **Vourukasha's Glow**: +10 % base y +8 %/stack (0-5) = 50 % a 5 stacks.
- **Gilded Dreams**: contadores `gildedSame` / `gildedDiff` (0-3).
