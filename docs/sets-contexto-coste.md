# Sets con contexto: el coste real medido

Fecha: 2026-12-08. Medido con `particionesDe` del propio repo, no con una estimación.

## El dato

Un set cuyo bono se declara con `context` (una casilla que el jugador enciende) **no es gratis**:
obliga al motor a repetir la búsqueda por cada estado posible. `particionesDe` lo cuenta.

Medido hoy sobre la plantilla real (6 ranuras, 63 sets, **1 set con contexto**):

| Sets con contexto | Particiones | Tiempo del conteo |
|---|---|---|
| 1 (hoy) | 2 | 0 ms |
| 2 | 4 | 1 ms |
| 8 | 10 | 5 ms |
| 16 | 18 | 23 ms |
| 20 | 22 | 238 ms |
| 24 | 26 | **4 134 ms** |

## Lo que significa

El **número** de particiones crece de forma lineal (n + 2), y por eso el tope de 256 parece
holgado. Pero el **tiempo** de calcularlas crece de forma explosiva: entre 20 y 24 sets se pasa de
238 ms a 4 segundos, un factor de 17 al añadir cuatro ejes.

Y `particionesDe` es solo **contar** los estados alcanzables. Cada partición es además una
búsqueda completa del optimizador, que con un inventario real son segundos. O sea:

**Declarar 20 sets con casilla manual multiplicaría por 22 el trabajo de cada optimización.**

## Qué cambia en el plan

La Fase 1 decía "41 de 55 sets se pueden declarar sin tocar el motor, muchos con casilla". Eso
sigue siendo cierto **mecánicamente**, pero no es gratis en rendimiento, y el plan no lo tenía
en cuenta.

Reparto corregido, por coste:

| Forma de declarar | Cuántos | Coste en búsquedas |
|---|---|---|
| `effects` numérico, sin condición | los que casen | **cero** (no crea ejes) |
| Condición que se cumple SIEMPRE para un personaje dado | según el caso | cero si se resuelve en el derivado |
| Casilla manual (`context`) | **pocos** | +1 eje por set |

## Decisión propuesta

1. **Priorizar `effects` puro.** Un bono sin condición no cuesta nada. Es la mayoría del 2pc y
   algunos 4pc.
2. **Las casillas, con presupuesto.** No pasar de **~8 sets con `context`** en total. A partir de
   ahí el coste de cada optimización se nota. Hoy hay 1 (Tenacity).
3. **Lo que necesite casilla y no entre en el presupuesto** va a `docs/sets-no-modelados.md` con
   su error, o se espera a un mecanismo que no cueste un eje por set.

El punto 2 es una decisión de producto, no técnica: dice cuánto rendimiento vale la pena gastar
en precisión. **Necesita tu aprobación antes de declarar sets con casilla en masa.**
