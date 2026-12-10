# Armas: cobertura de efectos, medida

Fecha: 2026-12-10 · Sesión 5 · Fuente: `Zenith_Optimizer_Datasets/genshin` (no se modifica nada).

Comando, reproducible:

```
node tools/weapon-effects-coverage.mjs [--list]
```

## La cifra

| | |
|---|---|
| Armas en `weapons.json` | **253** |
| Armas en el catálogo | **253** (todas tienen entrada) |
| Con pasiva declarada | **145** |
| Porcentajes en el texto de refinamiento | **241** |
| Efectos recogidos en el catálogo | **192** (79,7 %) |
| Armas con menos catálogo que texto | **60** |

El catálogo se queda corto en **49** porcentajes, y como la lista de abajo muestra, la mayoría son
stats reales: HP %, ATK %, CRIT DMG, CRIT Rate, bono elemental y bono al equipo.

El dato estaba delante: `weapons.json:7506` escribe *"HP is increased by 16 % … Charged Attack DMG
will be increased by 14 % … Max 3 stacks"*, y el catálogo solo guarda `dmg_charged_`. El defecto no
está en el dataset, está en cuánto de su texto se interpreta.

## Lo que falta, por stat

Sacado de la lista completa (`--list`), descartando el ruido del extractor (duraciones, "a
maximum", "per second", "stamina consumption", probabilidades de invocar atún).

### HP %

| Arma | Valor |
|---|---|---|
| Tome of the Eternal Flow | 16 |
| Surf's Up | 20 |
| Aqua Simulacra | 16 |
| Beacon of the Reed Sea | 32 |
| Nocturne's Curtain Call | 10 y 14 |
| Serenity's Call | 16 |

### ATK %

| Arma | Valor |
|---|---|
| Finale of the Deep | 12 |
| Verdict | 20 |
| Deathmatch | 16 y 24 |
| Symphonist of Scents | 12 y 12 |
| Azurelight | 24 y 24 |
| Tamayuratei no Ohanashi | 20 |
| Prospector's Drill / Range Gauge | 7 |
| New Bough | 6 |
| The First Great Magic | 16 |
| Astral Vulture's Crimson Plumage | 24 |
| Peak Patrol Song | 8 |

### CRIT DMG

| Arma | Valor |
|---|---|
| Absolution | 20 |
| Beyond the Chrysalis | 56 |
| Bloodsoaked Ruins | 28 |
| A Thousand Blazing Suns | 20 |
| Reliquary of Truth | 8 (CR) y 24 (CD) |
| Nocturne's Curtain Call | 60 |

### CRIT Rate

| Arma | Valor |
|---|---|
| Festering Desire | 6 |
| Fleuve Cendre Ferryman | 8 |
| Wolf-Fang | 2 por carga |
| The Catch | 6 |

### Bono de daño elemental y de reacción

| Arma | Valor |
|---|---|
| Talking Stick | 12 (elemental) |
| Peak Patrol Song | 8 (aliados, elemental) |
| Whishelake Frostfeather | 50 (reacción) |
| A Teaspoon of Transcendence | 16 (reacción) |
| Emberwell | 16 (reacción) |
| Kagura's Verity | 12 (reacción) |
| Nightweaver's Looking Glass | 120 / 80 / 40 (reacciones) |

### Aporte al equipo

| Arma | Valor |
|---|---|
| Fractured Halo | 40 |
| Symphonist of Scents | 32 |
| Peak Patrol Song | 8 |
| Nightweaver's Looking Glass | 120 / 80 / 40 |

## Lo que esto obliga

1. **Un mapa etiqueta → `statId`, declarado en la plantilla.** Las etiquetas del texto son
   variadas (`atk is increased`, `increases atk`, `atk will be increased`, `gain`, …): un mapa de
   sinónimos, no un `if` por arma. Es el patrón del clasificador de talentos — la mecánica en el
   código, el significado en la plantilla.
2. **Un contador por efecto.** "Max 3 stacks" ya está en el texto y multiplica el valor (Tome:
   14 × 3 = 42). El contador va en `context.values`; `context.conditionals` no pasa de 1.
3. **Los efectos de equipo no son del portador.** Fractured Halo, Symphonist y Nightweaver dan el
   bono a los aliados. Se declaran como `granted*` (Sesión 4), no como stat propio.

## Lo que NO se toca

`weapon-passives.json` (en el repo de datasets) **no se modifica**: el texto completo ya está en
`weapons.json` y el arreglo es leerlo. Modificar el dataset para que encaje un caso es lo que dice
la regla del proyecto que no se hace.

Implementa el punto 1 y 2 la Sesión 1 (cambio 3.3 del plan). Esta sesión deja el mapa y la lista.

## Estado

| | |
|---|---|
| Medido | Sí, con el comando de arriba |
| Dataset modificado | No |
| Código de la app tocado | No (`tools/` solo) |
| Bloqueo | Ninguno |
