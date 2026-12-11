# Sets sin modelar

Decisión explícita sobre cada set del dataset que **no** tiene bono de 4 piezas en la plantilla.
La lee `apps/web/src/features/optimizer/sets-cobertura.spec.ts`: un set que no esté declarado en
la plantilla ni aquí **rompe el build**.

Generado el 2026-12-08 desde `artifacts.json`. Los motivos salen del texto del dataset y de lo que
la plantilla puede expresar hoy; no son estimaciones.

---

## Por qué no se declaran todos

Hay tres límites reales, medidos:

1. **El optimizador calcula un personaje suelto.** Doce sets dan el bono a los *aliados*, no al
   portador. Modelarlos exigiría un contexto de equipo que hoy no existe.
2. **Cada casilla cuesta búsquedas.** Un set con `context` obliga al motor a repetir la búsqueda
   por estado. Medido: pasar de 1 a 24 sets con casilla lleva el cálculo de particiones de 0 ms a
   **4 segundos** (ver `docs/sets-contexto-coste.md`). No se puede tener una casilla por set.
3. **Algunos stats no existen en la plantilla.** Crítico por tipo de golpe, RES defensiva y
   reducción de enfriamiento no tienen variable, y añadirla es tocar el contrato.

---

## Aliados: el bono no es del portador (12)

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Noblesse Oblige | Using an Elemental Burst increases all party members' ATK by 20% for 12s |
| Maiden Beloved | Using an Elemental Skill or Burst increases healing received by all party members by 20% |
| Archaic Petra | ... all party members gain a 35% DMG Bonus for that particular element |
| Gilded Dreams | ... ATK +14% por aliado del mismo elemento, EM +50 por aliado distinto |
| Scroll of the Hero of Cinder City | ... all nearby party members gain a 12% Elemental DMG Bonus |
| Night of the Sky's Unveiling | ... all party members' Lunar Reaction DMG is increased by 10% |
| Silken Moon's Serenade | ... increases all party members' Elemental Mastery by 60/120 |
| Scholar | ... gives 3 Energy to all party members who have a bow or a catalyst |
| Instructor | ... increases all party members' Elemental Mastery by 120 |
| The Exile | ... regenerates 2 Energy for all party members |
| Celestial Gift | ... all nearby party members gain a 20% Elemental DMG Bonus |
| Heart of the Furnace | ... increases Stellar Glimmer reaction DMG dealt by all nearby party members by 50% |

---

## Dependen del estado del enemigo (11)

El optimizador no pregunta cómo está el enemigo, y el plan no contempla esa pregunta.

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Viridescent Venerer | Reduce un 40 % la RES elemental del enemigo tras un Swirl |
| Lavawalker | +35 % de daño contra enemigos afectados por Pyro |
| Thundersoother | +35 % de daño contra enemigos afectados por Electro |
| Brave Heart | +30 % de daño contra enemigos por encima del 50 % de HP |
| Ocean-Hued Clam | Explota la curación acumulada como daño |
| Echoes of an Offering | 36 % de probabilidad por golpe de activar Valley Rite |
| Nymph's Dream | Acumulaciones de Mirrored Nymph según el tipo de golpe que impacta |
| Song of Days Past | Registra la curación y la convierte en daño |
| Unfinished Reverie | Depende de si hay un enemigo ardiendo cerca |
| A Day Carved From Rising Winds | +25 % de ATK durante 6 s tras impactar |
| Disenchantment in Deep Shadow | +16 % de CRIT contra enemigos con Superconduct |

---

## DECLARADOS: casillas ya en la plantilla (4)

Estos ya **no** están sin modelar. Se declararon por el patrón de Tenacity (el tier enciende el
condicional y la fórmula de daño lo lee) y tienen prueba propia en `sets-condicionales.spec.ts`,
verificada por mutación.

| Set | Condicional | Aporte |
|---|---|---|
| Heart of Depth | `depthBuff` | +30 % a normal y cargado |
| Retracing Bolide | `bolideBuff` | +40 % a normal y cargado |
| Martial Artist | `martialBuff` | +25 % a normal y cargado |
| Berserker | `berserkerBuff` | +24 % CRIT Rate |

---

## Necesitan una casilla manual (3 restantes)

Podrían declararse igual que los cuatro de arriba. Se dejan para después porque su condición es
más ambigua o el set se usa menos.

| Set | Bono de 4 piezas (del dataset) | Prioridad |
|---|---|---|
| Nighttime Whispers in the Echoing Woods | +20 % Geo tras la skill, ×2,5 con escudo | media |
| Finale of the Deep Galleries | Con 0 de energía: +60 % a normal y definitiva | media |
| Scarlet Proof | +16 % CRIT tras un Stellar Swirl | baja |

---

## Acumulaciones con duración propia (6)

Requieren estado en el motor: valor por carga, tope y temporizador. Es la clase B del plan.

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Husk of Opulent Dreams | Curiosity: hasta 4 cargas, +6 % DEF y +6 % Geo cada una |
| Vermillion Hereafter | Nascent Light: +8 % ATK, más +10 % por cada bajada de HP |
| Flower of Paradise Lost | Hasta 4 cargas sobre el bono de reacciones |
| Vourukasha's Glow | Hasta 5 cargas sobre skill y definitiva |
| Fragment of Harmonic Whimsy | Hasta 3 cargas al cambiar el Bond of Life |
| Long Night's Oath | Hasta 5 cargas de Radiance Everlasting |

---

## Curación, no daño (3)

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Adventurer | Abrir un cofre regenera HP |
| Lucky Dog | Recoger Mora restaura HP |
| Traveling Doctor | Usar la definitiva restaura HP |

---

## Dependen de estar en campo o no (3)

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Golden Troupe | +25 % de skill, y +25 % más si está fuera de campo |
| Obsidian Codex | +40 % CRIT tras gastar un punto de Nightsoul en campo |
| Aubade of Morningstar and Moon | +20 % a reacciones lunares si está fuera de campo |

---

## Dependen del tipo de arma (2)

Exigirían una casilla por arma (`wt_sword`, …). Es exactamente el tipo de condición que el motor
no puede leer desde un tier de set sin tocar código.

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Gladiator's Finale | +35 % al ataque normal si lleva espada, mandoble o lanza |
| Wanderer's Troupe | +35 % al cargado si lleva catalizador o arco |

---

## RES defensiva y enfriamiento (4)

No alteran el daño calculado y no hay stat para ellos en la plantilla.

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Deepwood Memories | Baja la RES dendro del enemigo un 30 % |
| Defender's Will | Sube la RES elemental del portador |
| Thundering Fury | Reduce el enfriamiento al reaccionar |
| Gambler | Quita el enfriamiento de la skill al derrotar |

---

## Mundo abierto (1)

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Bloodstained Chivalry | Al derrotar: +50 % al cargado y sin coste de resistencia |

---

## Stats que no existen en la plantilla (2)

| Set | Bono de 4 piezas (del dataset) | Qué faltaría |
|---|---|---|
| Resolution of Sojourner | +30 % de CRIT Rate al ataque cargado | un `critRate_charged_`, y `critMult` es global |
| Tiny Miracle | Sube la RES elemental al recibir daño elemental | stat de RES, que no existe |

---

## Los 4 sets sin bono de 4 piezas (4)

Estos no tienen 4pc **en el juego**: son sets de una sola pieza de la serie "Prayers". No falta
nada por declarar, y por eso están aquí en vez de en la plantilla.

| Set | Bono de 4 piezas (del dataset) |
|---|---|
| Prayers for Illumination | el set no tiene bono de 4 piezas |
| Prayers for Destiny | el set no tiene bono de 4 piezas |
| Prayers for Wisdom | el set no tiene bono de 4 piezas |
| Prayers to Springtime | el set no tiene bono de 4 piezas |

---

## Estado

Medido el 2026-12-10 sobre `artifacts.json` y la plantilla publicada:

| | |
|---|---|
| Sets en el dataset | 63 |
| Con 4pc declarado | 12 |
| En esta lista | 51 |
| **Cobertura de 4pc** | **12 de 63 (19 %)** |

La cifra anterior de esta tabla (8 y 55) era de la revisión del 2026-12-08 y ya no describía
el archivo: cinco sets condicionales más entraron en la plantilla. Se mide, no se hereda.

Regla para sacar una fila de aquí: el bono tiene que caber en `effects` numérico sin condición, o
entrar en el presupuesto de casillas. Si no, se queda y se dice por qué.

## El 2pc también estaba mal (corregido el 2026-12-10)

Diez sets declaraban un 2pc que el dataset desmiente. No es cosmético: el bono sumaba a una
estadística que no era la suya.

| Set | Declaraba | El dataset dice |
|---|---|---|
| A Day Carved From Rising Winds | `def_: 18` | ATK +18 % |
| Disenchantment in Deep Shadow | `def_: 18` | ATK +18 % |
| Heart of the Furnace | `def_: 18` | ATK +18 % |
| Scarlet Proof | `def_: 18` | ATK +18 % |
| Celestial Gift | `heal_: 20` | Energy Recharge +20 % |
| Silken Moon's Serenade | `hp_: 20` | Energy Recharge +20 % |
| Night of the Sky's Unveiling | `allDmg_: 12` | Elemental Mastery +80 |
| Aubade of Morningstar and Moon | `hydro_dmg_: 80` | Elemental Mastery +80 |
| Long Night's Oath | `allDmg_: 25` | Plunging Attack DMG +25 % |
| Scroll of the Hero of Cinder City | `allDmg_: 12` | 6 de energía al activarse un Nightsoul Burst (no es una stat: queda `{}`) |

`sets-cobertura.spec.ts` tiene ahora una guarda que coteja cada stat de un 2pc contra el texto del
dataset. Se verificó reintroduciendo el error en Heart of the Furnace: el test se pone rojo con
*"declara `def_` pero el 2pc dice ATK +18 %"*.

Siguen sin poder declararse, porque la stat no existe en la plantilla: Retracing Bolide 2pc
(Shield Strength), Thundersoother y Lavawalker 2pc (RES elemental) y Tiny Miracle 2pc (RES
elemental). No se inventan: se declara el hueco aquí.

## Dos 4pc declaraban otra cosa (corregido el 2026-12-10)

| Set | Declaraba | El dataset dice |
|---|---|---|
| Shimenawa's Reminiscence | `allDmg_: 50` | +50 % a Normal, Charged y Plunging |
| Desert Pavilion Chronicle | `allDmg_: 20` | +40 % a Normal, Charged y Plunging |

En los dos el problema era doble: la amplitud (`allDmg_` incluye skill y definitiva, que no
reciben nada) y, en Desert Pavilion, el número. Ahora van a `dmg_normal_`, `dmg_charged_` y
`dmg_plunge_`.

## Marechaussee: las cargas son seleccionables (2026-12-10)

El 4pc estaba como `critRate_: 36` **fijo**. Acertaba con 3 cargas y regalaba 36 con 0. Ahora:

- El escalón de 4 piezas enciende `marechausseeBuff` y no suma nada por sí mismo.
- `context.values.marechaussee_stacks` es un contador **0..3** con defecto 3, así que la build
  que ya salía bien sigue saliendo igual y bajar a 1 o 2 es una decisión del jugador.
- La fórmula es `if(cond_marechausseeBuff, 12 * ctx_marechaussee_stacks, 0)` en `critRateEff`.

Verificado con `sets-condicionales.spec.ts`: 1/2/3 cargas dan 12/24/36 y con el condicional
apagado las cargas no aportan. Probado por mutación (volviendo al 36 fijo, el test se pone rojo
con `41 - 41`).

## Aproximaciones que siguen, y por qué

Un escalón de set solo admite **números** o **condicionales 0/1**; no admite una fórmula. Eso
bloquea todo bono que dependa de otra estadística o de un contador:

| Set | Hoy | El juego |
|---|---|---|
| Emblem of Severed Fate | `allDmg_: 25` fijo | 25 % de la recarga, tope 75 |
| Crimson Witch of Flames | `pyro_dmg_: 22.5` | daño de reacción, no pyro |
| Blizzard Strayer | `critRate_: 20` fijo | 20 %, +20 % más contra congelado |
| Pale Flame | `atk_: 18` | asume las 2 cargas del 4pc |

Emblem subestima por debajo de 120 % de recarga y nunca pasa de 25; Crimson Witch suma a la
estadística equivocada. Se quedan así hasta que exista el escalón con fórmula (cambio 3.4). No se
cambian por otros números inventados. Un contador sí es expresable, como quedó demostrado con
Marechaussee, pero declararlo obliga a que la sección `context.values` no lo esté tocando otra
sesión.
