# Sets sin modelar

Decision explicita sobre cada set del dataset que **no** tiene bono de 4 piezas en la plantilla.
La lee `apps/web/src/features/optimizer/sets-cobertura.spec.ts`: todo set debe tener 4pc declarado
(plantilla) o figurar aqui con su motivo.

Actualizado 2026-12-19: **59 de 59 sets con 4pc en el dataset modelados (100 %)**. Los 4 Prayers
no tienen bono de 4 piezas en el juego/dataset (son de pieza unica; su 1pc si esta modelado con
objetivos de reduccion de afliccion), asi que quedan fuera de la cobertura de 4pc.
Formulas Lunar/Stellar desde `Zenith_Optimizer_Datasets/genshin/reactions.json` (Fandom rev. 2225085, CC BY-SA, contrastado con KQM).

| Set | Motivo |
|---|---|
| Prayers for Illumination | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Destiny | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Wisdom | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers to Springtime | Pieza unica (corona): el dataset no define bono de 4pc |

## Notas

- **Utilitarios y Prayers**: ya tienen objetivos propios (no solo "sin efecto"): The Exile `partyEnergyOnBurst` (6), Scholar `partyEnergyOnParticle` (3), Gambler `skillResetChanceOnKill` (100 %), Traveling Doctor `burstHealPct` (20 %), Adventurer `chestHealPct` (30 %), Lucky Dog `moraHealFlat` (300); Prayers (1pc) `pyro/hydro/electro/cryoAfflictionReduction` (40 %). Sus 4pc/1pc encienden el condicional del set (`exileSet`, `prayerPyro`, ...). 41 objetivos en total.
- **Lunar/Stellar (6 sets)**: modelados con `lsEmBonus = 6*EM/(EM+2000)`, `lunarReactionBonusTotal`, `stellarReactionBonusTotal`, contextos `lunar/stellar_base_bonus`, `*_reaction_bonus`, `stellar_swirl_tier`, `stellar_conduct_hits`, y objetivos `reaction_lunar_charged`, `reaction_lunar_crystallize`, `reaction_stellar_swirl`. El **daño directo** de esos golpes se genera en `hit-objectives.ts` mediante `talentVars.hitKinds`: fórmula directa con coeficiente (LC 3, LB 1, LCrys 1.6, Stellar Swirl 1, Stellar-Conduct 1→1.4+0.05/hasta 2), Reaction Base Bonus, EM+Reaction Bonus, RES y CRIT (sin DEF ni DMG% regular), incluyendo los bonos de TF (+20 Stellar-Conduct/Lunar-Charged), Paradise Lunar-Bloom (+10+2.5×stack), Disenchantment (+40 Stellar-Conduct) y Scarlet (+40 Stellar Swirl). Aproximación declarada: el daño indirecto es de un solo portador (no agrega contribuyentes 0.6/0.3/0.05/0.05 ni crit del mayor).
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
