# Sets sin modelar

Decision explicita sobre cada set del dataset que **no** tiene bono de 4 piezas en la plantilla.
La lee `apps/web/src/features/optimizer/sets-cobertura.spec.ts`: todo set debe tener 4pc declarado
(plantilla) o figurar aqui con su motivo.

Actualizado 2026-12-19: **43 de 63 sets con 4pc modelado (68 %)**; quedan **20** sin modelar,
todos con un motivo concreto. Los textos de bono salen de `artifacts.json` (ambr).

| Set | Motivo |
|---|---|
| Resolution of Sojourner | +30 % CRIT Rate solo en Charged Attacks; el modelo tiene un unico multiplicador critico por build |
| Echoes of an Offering | 36 % de probabilidad por golpe (Valley Rite); depende de RNG, no de stats |
| Deepwood Memories | Reduce 30 % la RES Dendro del enemigo; `char_res_shred` existe pero no distingue elemento |
| Song of Days Past | Convierte hasta 15.000 de curacion en +8 % de dano en 5 golpes; requiere modelar dano plano acumulado por golpe |
| Night of the Sky's Unveiling | Reacciones Lunar (Gleaming Moon) no modeladas en el motor |
| Silken Moon's Serenade | Reacciones Lunar (Gleaming Moon) no modeladas en el motor |
| Aubade of Morningstar and Moon | Reacciones Lunar; depende de Moonsign y de estar off-field |
| Disenchantment in Deep Shadow | Reacciones Stellar-Conduct no modeladas |
| Scarlet Proof | Reacciones Stellar Swirl no modeladas |
| Heart of the Furnace | Reacciones Stellar Glimmer no modeladas |
| Gambler | Utilidad fuera de dano: elimina CD de Skill al derrotar (sin efecto en el objetivo) |
| The Exile | Utilidad fuera de dano: regenera Energia al usar Burst |
| Scholar | Utilidad fuera de dano: regenera Energia con particulas para arcos/catalizadores |
| Adventurer | Utilidad fuera de combate: cura 30 % al abrir cofres |
| Lucky Dog | Utilidad fuera de combate: cura 300 al recoger Mora |
| Traveling Doctor | Utilidad sin dano: cura 20 % al usar Burst |
| Prayers for Illumination | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Destiny | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers for Wisdom | Pieza unica (corona): el dataset no define bono de 4pc |
| Prayers to Springtime | Pieza unica (corona): el dataset no define bono de 4pc |

## Notas

- **Viridescent Venerer**: su Swirl +60 % si esta modelado (`vvBuff` en `reaction_swirl`); el RES shred de 40 % queda cubierto por el contexto `char_res_shred` (el motor no distingue elemento del shred).
- **Maiden Beloved**: modelado `maidenBuff` (+20 % incoming healing) y derivado `incHealTotal`.
- **Ocean-Hued Clam**: modelado con `clamHealing` (contexto, tope 30.000) y derivado/objetivo `clamDamage` (`90 %` de la curacion acumulada, afectado por DMG bonus y RES del enemigo).
- **Tiny Miracle 4pc** y **Defender's Will 4pc** suman RES en `resTotal` (+30 fijo / +30 por elemento distinto del equipo).
- **Vourukasha's Glow**: interpretado como +10 % base y +8 % por stack (max 5 stacks = 50 %), que coincide con "increased by 80 %" sobre el 10 % base por stack.
- **Gilded Dreams**: `gildedSame` / `gildedDiff` (0-3) controlan los aliados del mismo/distinto elemento.
