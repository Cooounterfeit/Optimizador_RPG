# Constelaciones: inventario medido y diff propuesto

Fecha: 2026-12-09 · Sesión 4 · Destinatario: sesión 3 (dueña de `declaradas`)

## Inventario medido

`node tools/constellations-inventory.mjs` sobre `constellations.json`:

| | |
|---|---|
| Constelaciones en el dataset | **816** en **136** personajes |
| `+3 niveles de talento` (C3/C5) | **267** en la cubeta automática; **269** reales (Varka C3/C5 lo dicen con otra redacción) |
| Marcadores sin constelación (Aloy C3/C5) | 2 |
| Llevan un porcentaje | **256** |
| Energía | 77 |
| Sin número | 93 |
| RES | 31 · Enfriamiento 28 · Escudo 26 · Curación 23 · Probabilidad 15 | 123 |

Los 136 no son los 138 de `characters.json`: faltan **Manekin** y **Manekina**, los mismos dos que
no tienen perfil en la plantilla. No tienen constelaciones porque no son personajes jugables.

**816 − 256 = 560 no son candidatas**, según el reparto automático: 267 nivel de talento + 2 de Varka
(caen en `sinNumero` porque la regex no las reconoce) + 91 sin número + 77 energía + 123 utilidad
(RES, CD, escudo, curación, probabilidad) = 560. El "+3 niveles" no es un
bono: es el nivel de talento que el jugador ya pone en la ficha, y declararlo como stat lo contaría
dos veces.

De esas 560, **269 son en realidad "+3 niveles"**: los 267 de la cubeta más Varka C3 y C5, que lo dicen con otra redacción
("Increases Elemental Skill X Level by 3") y la regex no las reconoce, así que caen en otra cubeta.
Aloy C3 y C5 no son un efecto: son el marcador de un personaje sin constelación ("The time has not
yet come…"). Y Linnea C5 es un efecto real que no es "+3".

**Las cubetas son un primer reparto, no un veredicto**, y por eso la lista se revisa a mano: la
clasificación automática falla justo en los bordes que acabo de enumerar.

Las **256 con porcentaje** son candidatas, no declaradas: el `%` no dice a qué pertenece. "30% of
Physical DMG" es `physical_dmg_`; "50% chance" y "decreases the CD" también llevan número y no son
un bono. Por eso la herramienta reparte en cubetas y escribe la lista completa para revisarla a
mano; no declara nada sola.

## Revisión de los cuatro personajes ya medidos contra GO

| Personaje | Nivel | Efecto del texto | ¿Se puede? | Cómo |
|---|---|---|---|---|
| Eula | C1 | +30 % Physical DMG al consumir cargas, 6 s | **sí** | `stat physical_dmg_ 30` + casilla |
| Eula | C2 | baja el CD del modo mantenido | no | no hay stat de CD |
| Eula | C3/C5 | +3 niveles de talento | no | lo pone el jugador |
| Eula | C4 | las Lightfall Swords hacen +25 % contra enemigos <50 % HP | **sí** | `stat dmg_burst_ 25` + casilla |
| Eula | C6 | cargas de energía iniciales | no | no cambia el daño |
| Alhaitham | C1 | baja el CD 1,2 s | no | no hay stat de CD |
| Alhaitham | C2 | +50 EM, hasta 4 cargas | **bloqueado** | acumulación: hacen falta contadores |
| Alhaitham | C3/C5 | +3 niveles | no | — |
| Alhaitham | C4 | +30 EM a los aliados por espejo · +10 % Dendro por espejo | **bloqueado** | acumulación + bono de equipo |
| Alhaitham | C6 | +10 % CR y +70 % CD al tope de espejos, 6 s | **sí** | dos `stat` + casilla |
| Zhongli | C1 | un estele más | no | no es daño |
| Zhongli | C2 | escudo al caer | no | — |
| Zhongli | C3/C5 | +3 niveles | no | — |
| Zhongli | C4 | +20 % de AoE y +2 s de petrificación | no | el AoE no cambia el daño a un objetivo |
| Zhongli | C6 | 40 % del daño recibido se convierte en HP | no | curación |
| Neuvillette | C1 | resistencia a interrupción | no | — |
| Neuvillette | C2 | +14 % CRIT DMG por carga, tope 42 %, **solo Equitable Judgment** | **bloqueado** | ver abajo |
| Neuvillette | C3/C5 | +3 niveles | no | — |
| Neuvillette | C4 | gotas al recibir curación | no | — |
| Neuvillette | C6 | 2 corrientes cada 2 s de 10 % del HP máximo | **bloqueado** | es una invocación periódica, no un extra por golpe |

## Los dos bloqueos, con la línea que los demuestra

### a) Un efecto `stat` ignora `abilities`

`optimizer.ts:318-339` recorre los efectos y empuja `[statId, value, esPorcentaje]` sin mirar
`e.abilities`. **`libs/core-engine` no tiene una sola referencia a `abilities`**: el filtro vive en
la app, `apps/web/src/features/optimizer/hit-objectives.ts:277-278`, y solo lo aplica a los efectos
`flatDamage` (`planos`) y `dmgBonus` (`bonos`). Los `stat` se consumen antes, en el motor, y allí no
hay habilidad que valga.

Consecuencia: **Neuvillette C2 no se puede declarar**. Un `stat: critDMG_ 42` subiría el crítico de
*todos* los golpes, no solo del cargado, y el número saldría alto sin avisar. Es el peor modo de
fallo: plausible y erróneo.

### b) No hay acumulaciones en `declaradas`

Un efecto es un número fijo. "+50 EM por carga, hasta 4" no cabe: o se escribe 200 (y se miente
para 1, 2 o 3 cargas) o 50 (y se queda corto). Necesita el mismo contador que los sets, y eso es
contrato nuevo, no una declaración.

**Neuvillette C6 no es un bloqueo de contrato sino de modelo**: son 2 corrientes cada 2 s. Meterlo
como `flatDamage` por golpe lo sobrestima; no se declara.

## Aplicado en la plantilla (2026-12-10, commit `46b8e1d`)

Tres entradas, con sus casillas. Las casillas van en `context.conditionals` del mismo cambio; sin
ellas el efecto se aplica siempre (el motor, si el condicional no está declarado, lo deja pasar).
La forma exacta la fija `apps/web/src/features/optimizer/constelaciones-declaradas.spec.ts`.

```json
"conditionals": {
  "eulaC1":     { "label": "Eula C1: cargas de Grimheart consumidas", "default": 0 },
  "eulaC4":     { "label": "Eula C4: enemigo por debajo del 50% de HP", "default": 0 },
  "alhaithamC6":{ "label": "Alhaitham C6: espejos al maximo", "default": 0 }
}
```

```json
"Eula": [
  {
    "id": "c1",
    "name": "Tidal Illusion",
    "source": "Constellation 1",
    "requires": { "constellation": 1 },
    "effects": [
      { "kind": "stat", "statId": "physical_dmg_", "value": 30, "conditional": "eulaC1" }
    ]
  },
  {
    "id": "c4",
    "name": "The Obstinacy of One's Inferiors",
    "source": "Constellation 4",
    "requires": { "constellation": 4 },
    "effects": [
      { "kind": "stat", "statId": "dmg_burst_", "value": 25, "conditional": "eulaC4" }
    ]
  }
],
"Alhaitham": [
  {
    "id": "c6",
    "name": "Structuration",
    "source": "Constellation 6",
    "requires": { "constellation": 6 },
    "effects": [
      { "kind": "stat", "statId": "critRate_", "value": 10, "conditional": "alhaithamC6" },
      { "kind": "stat", "statId": "critDMG_", "value": 70, "conditional": "alhaithamC6" }
    ]
  }
]
```

`declaradas` solo tiene **dos** perfiles: Zhongli y Alhaitham (este con su `a2`). La C6 se añade a
la lista de Alhaitham; **Eula no tiene entrada**, así que su clave es nueva.

## Verificación que debe acompañar la aplicación

1. Con la casilla apagada el daño es **idéntico** al de antes (la entrada no cambia nada).
2. Con la casilla encendida, Eula C1 sube exactamente el bono físico: medir el golpe con y sin
   `physical_dmg_ 30` y comprobar el cociente `(1 + (base+30)/100) / (1 + base/100)`.
3. Alhaitham C6 con la casilla encendida: `critRateEff` sube 10 y `critDmgEff` 70, y el golpe sube
   por `critMult`, no por ATK.
4. `npm run check:genres` y `node tools/audit.mjs` en verde (el auditor ya conoce `stat` con
   `conditional`: `declaradas-stats.spec.ts:103`).

## Lo que queda por revisar

Las **250 candidatas restantes** (256 menos las 6 ya leídas: Eula C1/C4, Alhaitham C2/C6 y
Neuvillette C2/C6). La herramienta las enumera; la declaración se hace leyendo el
texto, una por una, y cada una cae en una de estas tres salidas: se declara, se bloquea con el
motivo (a/b), o no es un efecto (nivel de talento, utilidad, curación).
