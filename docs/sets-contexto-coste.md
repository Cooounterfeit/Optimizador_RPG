# Sets con contexto: el coste real, medido dos veces

Fecha: 2026-12-08 (rev. 2 — la rev. 1 estaba mal explicada).

## Qué es una casilla

Un set puede dar su bono de dos formas:

- **Fijo.** "ATK +18 %". Se suma. No hay pregunta.
- **Condicional.** "Tras usar la skill, +30 % al ataque cargado". El bono depende de algo que el
  optimizador no puede saber de tu build, así que se declara con un `context`: una casilla que
  el jugador enciende.

## Por qué cuesta, y qué cuesta exactamente

El motor no prueba una vez: **prueba cada estado por separado**. Una casilla son dos mundos
(apagada, encendida); dos casillas, cuatro; k casillas, 2^k.

Ahí hay **dos costes distintos**, y en la rev. 1 los mezclé:

| Coste | Cómo crece | Quién lo paga |
|---|---|---|
| **Enumerar** las combinaciones | 2^k | Una vez, antes de buscar |
| **Buscar** | Por cada combinación *alcanzable* | La optimización entera |

## La medida que corrige la rev. 1

Casillas declaradas en escalones de **4 piezas**, con la plantilla real (6 ranuras):

| Casillas | Producto 2^k | Particiones que se buscan | Tiempo de enumerar |
|---|---|---|---|
| 4 | 16 | 6 | 1 ms |
| 8 | 256 | 10 | 0 ms |
| 12 | 4 096 | 14 | 4 ms |
| 16 | 65 536 | 18 | 16 ms |
| 20 | 1 048 576 | 22 | 218 ms |
| 24 | 16 777 216 | 26 | **> 3 000 ms** |

**El número de búsquedas crece casi de uno en uno** (n + 2), no como 2^k. La razón es de dominio:
dos sets de 4 piezas no caben en 6 ranuras, así que de las 16 millones de combinaciones de 24
casillas solo **26** son alcanzables. El motor descarta el resto.

Lo que crece como 2^k es **recorrer** las combinaciones para descartarlas. Eso es lo que se va a
3 segundos con 24 casillas.

## Qué se había dicho mal

La rev. 1 decía "24 casillas → 4 segundos" y lo presentaba como el coste de optimizar. Era el
coste de **enumerar**, no de buscar. Y concluía un presupuesto de ~8 casillas, que era demasiado
conservador.

**Corregido:** hasta **~16 casillas** el recuento es instantáneo (16 ms) y las búsquedas pasan de
6 a 18. El límite práctico está hacia **20**, y lo que se degrada primero es el recuento, no la
calidad de la búsqueda.

## La excepción: escalones de 2 piezas

Un 2pc condicional sí permite llevar varios a la vez, y ahí la cosa empeora rápido:

| Casillas de 2pc | Particiones |
|---|---|
| 8 | 102 |
| 12 | 312 |
| 16 | 714 |

Con 16 casillas de 2pc son **714 búsquedas**, no 18. Pero **ninguno de los 55 sets pendientes es
un 2pc condicional**: todos los condicionales son de 4 piezas. Hoy no aplica; queda anotado para
cuando alguien proponga uno.

## Conclusión para el plan

- **Se pueden declarar las 7 prioritarias y más, hasta ~16, sin coste perceptible.** No hay que
  elegir entre precisión y velocidad como decía la rev. 1.
- El presupuesto no es "8 casillas": es **"ninguna plantilla con más de ~20 casillas de 4pc"**, y
  el validador ya avisa por encima de 256 particiones (`W_PARTICIONES`).
- Si algún día se proponen casillas de **2 piezas**, ese es otro presupuesto y hay que medirlo
  aparte.
