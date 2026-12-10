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
| Porcentajes en el texto de refinamiento | **251** |
| Efectos recogidos en el catálogo | **192** (76,5 %) |
| Armas con menos catálogo que texto | **61** |

Medido el 2026-12-10 con `node tools/weapon-effects-coverage.mjs`. La primera versión de esta tabla
decia 241 / 192 (79,7 %) / 60: el conteo cambio al añadir reglas al mapa en `ab4dec9` y la tabla no
se actualizo. El numero del mapa (449 evaluados, 208 resueltos) si cuadra con la herramienta.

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

## Segundo hueco: 53 pasivas «por carga» sin cargas

Medido con el mismo catálogo:

```
pasivas totales 192   porCarga 53   con cond 0
```

Reparto por stat (pasivas):

| statId | Pasivas | Ejemplos |
|---|---|---|
| `atk_` | 16 | Prototype Rancour, Blackcliff Longsword, Whiteblind |
| `eleMas` | 8 | The Dockhand's Assistant, Portable Power Saw, The Widsith |
| `allDmg_` | 6 | Iron Sting, Absolution, Serpent Spine |
| `dmg_normal_` | 6 | Haran Geppaku Futsu, Prototype Starglitter |
| `critRate_` | 5 | Royal Longsword, Royal Greatsword, Royal Spear |
| `dmg_charged_` | 4 | Prototype Starglitter, Ballad of the Boundless Blue |
| `dmg_skill_` | 3 | Splendor of Tranquil Waters, Verdict, Kagura's Verity |
| `def_` | 3 | Prototype Rancour, Peak Patrol Song, Whiteblind |
| `dmg_burst_` | 2 | Akuoumaru, Wavebreaker's Fin |

**Las 53 llevan `porCarga: true` y ninguna declara `cond`.** Y el motor hace lo correcto con
eso: en `libs/core-engine/src/lib/optimizer.ts:1600-1619`, si no hay condicional `mult = 1` —
«la pasiva cuenta una vez». Correcto como red de seguridad, pero el resultado es que un arma que
da *+12 % por carga, hasta 3* aporta **12**, no 36.

La cadena, comprobada leyendo el consumidor real y no suponiéndolo:

| Sitio | Qué hace |
|---|---|
| `libs/inventory/src/lib/entries.ts:139-147` | resuelve `values[R-1]` a `value` y arrastra `porCarga` |
| `libs/core-engine/src/lib/optimizer.ts:1613-1618` | busca `cond_<id>` o `ctx_<id>`; sin ninguno, `mult = 1` |
| `apps/` | **no menciona `porCarga`** (0 coincidencias) |

**Por qué no se arregla aquí:** `cond` vive en `catalog.json`, que está en el repo de datasets y
no se modifica. Y declarar una casilla por arma en la plantilla haría crecer la plantilla con el
contenido, que es lo que la arquitectura prohíbe.

Lo resuelve el mismo cambio 3.3: el texto del refinamiento ya dice «Max 3 stacks», así que el
parser puede casar cada pasiva con su contador y declararlo genéricamente en `context.values`.

## Tercer hueco, el grande: 92 armas con pasiva y sin traducir

```
sin pasiva declarada : 108
  con % en el texto  :  92
```

De las 253 armas, **145 tienen entrada de pasiva y 92 más tienen números en el texto pero no
están en ninguna fuente**. Comprobado en los tres archivos antes de decirlo, con un caso concreto:

| Archivo | Mistsplitter Reforged |
|---|---|
| `weapons.json` | *«Gain a 12 % Elemental DMG Bonus … at stack levels 1/2/3 … 8/16/28 %»* |
| `catalog.json` | entrada **sin** campo `passives` (solo `stats` y `requires`) |
| `weapon-passives.json` | **no existe** (0 de 145 claves con «mist») |
| plantilla | solo el icono, `:7645` |

No es un caso aislado. La lista incluye casi todas las firmas de 5★:

`Aquila Favonia` (ATK +20), `Staff of Homa` (HP +20 y ATK por HP), `Mistsplitter Reforged`
(elemental +12 y +8/16/28 por carga), `Key of Khaj-Nisut` (HP +20 y EM), `Redhorn Stonethresher`
(DEF +28 y +40 a normal/cargado), `Skyward Harp` (CD +20), `Freedom-Sworn` (daño +10, +16 y ATK
+20), `Wolf's Gravestone` (ATK +20), `Song of Broken Pines`, `The Unforged` / `Vortex Vanquisher`
(escudo +20, ATK +4 por impacto), `Thundering Pulse`, `Primordial Jade Cutter` (HP +20),
`Skyward Blade` / `Spine` (CR +4 / +8), `Memory of Dust`, `Skyward Atlas`, `Lost Prayer`,
`Tulaytullah's Remembrance`, `Vivid Notions`, `Hymn of the Maelstrom`, `Silvershower Heartstrings`.

Y también las de 3★/4★, donde el texto es en buena parte **proc de daño** («50 % de probabilidad
de infligir 240 % de ATK») y no un stat: `Fillet Blade`, `Debate Club`, `Prototype Archaic`,
`Snow-Tombed Starsilver`, `Eye of Perception`, `Frostbearer`, `Halberd`, `Crescent Pike`,
`Dragonspine Spear`. Esas no se modelan como stat; si acaso, como daño plano (cambio 3.4).

**Cobertura real, con el dominio entero:** 145 de 237 armas con pasiva numérica = **61 %**, no el
79,7 % que sale si solo se miran las que ya tienen entrada.

## `weapon-passives.json` y el catálogo dicen lo mismo

```
weapon-passives.json : 145 armas
  coincide           : 145
  discrepa           : 0
```

No son dos fuentes que puedan contradecirse: el catálogo se deriva de ese archivo. Así que
mantener las dos no compra nada, y el fichero intermedio deja de hacer falta cuando el parser lea
`weapons.json` directamente.

## El mapa: 30 reglas, medido contra las 253

`tools/weapon-label-map.json` traduce el texto a `statId`. Se aplica **en orden** sobre una
ventana local alrededor del número (no sobre la frase entera), y lo que no reconoce lo dice en vez
de inventar. Medido con `node tools/weapon-effects-coverage.mjs`:

| | |
|---|---|
| Porcentajes evaluados (253 armas, texto r1) | 449 |
| Resueltos a un stat | **208 (46,3 %)** |
| Descartados a propósito (proc, escudo, stamina, condición, reacción) | 220 (49,0 %) |
| Sin regla | **21 (4,7 %)** |

Los 21 que quedan son casos de estado propio del arma: `1/2/3 Gimmick stacks`, `Remedy stacks`,
`Evengleam/Afterglow/Dawnblaze`, umbrales de energía. Se listan literalmente cada vez que se corre
la herramienta, así que el mapa se amplía con el residual delante, no de memoria.

Dos reglas que existen por un fallo concreto, no por gusto:

1. **Ventana local.** Con la frase entera, *«Increases CRIT Rate by 8 % and increases Normal ATK
   SPD by 12 %»* mapeaba los dos números a `critRate_` y colaba la velocidad como crítico.
2. **Escalados fuera.** *«increases Charged Attack DMG by 160 % of Elemental Mastery»* no es un
   +160 % de daño: es un bono que depende de la EM. Tomarlo como plano da un número plausible y
   falso, que es el peor modo de fallo. Se descarta y se declara.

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
| Armas en el catálogo | 253 |
| Con pasiva traducida | 145 |
| Con pasiva numérica sin traducir | 92 |
| **Cobertura real** | **145 de 237 (61 %)** |
| `weapon-passives.json` vs catálogo | 145 = 145, 0 discrepancias |
| Medido | Sí, `node tools/weapon-effects-coverage.mjs [--list]` |
| Mapa de etiquetas | `tools/weapon-label-map.json`, 30 reglas, 4,7 % sin clasificar |
| Dataset modificado | No |
| Código de la app tocado | No (`tools/` y `docs/` solo) |
| Bloqueo | Ninguno propio: la implementación es el 3.3 de la Sesión 1 |
