# Sets sin modelar

Decision explicita sobre cada set del dataset que **no** tiene bono de 4 piezas en la plantilla.
La lee `apps/web/src/features/optimizer/sets-cobertura.spec.ts`: todo set debe tener 4pc declarado
(plantilla) o figurar aqui con su motivo.

Actualizado 2026-12-19: **53 de 63 sets con 4pc en la plantilla (84 %)**; quedan **10** sin
poder modelar con el contrato actual, todos con su motivo. Textos de bono desde `artifacts.json` (ambr).

| Set | Motivo |
|---|---|
| Night of the Sky's Unveiling | Reacciones Lunar (Gleaming Moon) no modeladas en el motor |
| Silken Moon's Serenade | Reacciones Lunar (Gleaming Moon) no modeladas en el motor |
| Aubade of Morningstar and Moon | Reacciones Lunar; depende de Moonsign y de estar off-field |
| Disenchantment in Deep Shadow | Reacciones Stellar-Conduct no modeladas |
| Scarlet Proof | Reacciones Stellar Swirl no modeladas |
| Heart of the Furnace | Reacciones Stellar Glimmer no modeladas |
| Prayers for Illumination | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Destiny | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Wisdom | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers to Springtime | Pieza unica (corona): el dataset no define bono de 4pc |

## Notas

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
