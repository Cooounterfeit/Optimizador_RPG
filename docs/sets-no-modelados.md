# Sets sin modelar

Lista de sets del dataset cuya decisión es **no modelarlos todavía**, con el motivo y el error
que introduce no tenerlos. La lee `apps/web/src/features/optimizer/sets-cobertura.spec.ts`: un set
que no esté declarado en la plantilla ni aquí **rompe el build**, para que nadie se quede sin
decisión en silencio.

Regla para añadir una fila: el motivo tiene que ser una limitación concreta, no "pendiente". Si
el bono cabe en `effects` o en un condicional del contexto, se declara y **no** entra aquí.

Medido el 2026-12-08 con `node tools/sets-from-dataset.mjs`. Reparto de los 55 sets sin 4pc:
41 declarables sin tocar el motor, 6 necesitan mecanismos, 8 requieren lectura (5 de ellos son
de mundo abierto y no afectan al daño).

---

## Mecánica: necesita estado que el motor no tiene

| Set | Motivo |
|---|---|
| Thundering Fury | Reduce el CD de la habilidad al reaccionar. El CD no entra en el cálculo. |
| Husk of Opulent Dreams | Acumulaciones de Curiosity con duración propia; +6 % DEF y +6 % Geo por carga. |
| Vermillion Hereafter | Nascent Light con acumulaciones que caducan y se reinician. |
| Flower of Paradise Lost | 4 acumulaciones con duración independiente sobre el bono de reacciones. |
| Vourukasha's Glow | 5 acumulaciones con duración independiente sobre el bono de skill y burst. |
| Long Night's Oath | Acumulaciones de Radiance Everlasting, cada una con su propio temporizador. |

**Error que introduce no tenerlos:** entre el 10 % y el 40 % de daño en el personaje que los
lleve, según cuántas acumulaciones tenga activas. Es un error declarado, no un cero silencioso.

**Qué haría falta para modelarlos:** un mecanismo de acumulaciones con valor por carga y tope,
que es clase B del plan. Requiere tocar el motor y aprobación aparte.

---

## Mundo abierto: no afectan al daño

Sets cuyo bono solo actúa fuera de combate o sobre recursos del mapa. Modelarlos no cambiaría
ningún número del optimizador.

| Set | Motivo |
|---|---|
| Adventurer | Abrir un cofre regenera HP. Fuera de combate. |
| Lucky Dog | Recoger Mora restaura HP. Fuera de combate. |
| Traveling Doctor | Usar la definitiva restaura HP. Curación, no daño. |
| Gambler | Derrotar a un enemigo quita el CD de la habilidad. No entra en el cálculo. |
| Brave Heart | +30 % de daño contra enemigos por encima del 50 % de HP. Depende del estado del enemigo, que el optimizador no modela ni pregunta. |

---

## Lo que falta de esta lista

Los 8 sets que el clasificador mandó a `revisar` y que **sí** son expresables:

| Set | Qué hay que declarar |
|---|---|
| Resolution of Sojourner | Charged Attack CRIT Rate +30 % → falta el stat `critRate_charged_` o se modela como condicional |
| Thundersoother | +35 % de daño contra enemigos con Electro → depende del estado del enemigo |
| Lavawalker | +35 % de daño contra enemigos con Pyro → igual |

Los tres dependen de un estado del enemigo o de un stat de crítico por tipo de golpe. Se
deciden cuando se aborde la Fase de condiciones, no antes.

---

## Estado de la cobertura

| | |
|---|---|
| Sets en el dataset | 63 |
| Con 4pc declarado en la plantilla | 8 |
| En esta lista (decisión: no modelar) | 11 |
| **Pendientes de declarar** | **44** |
| De esos, declarables sin motor | 41 |
