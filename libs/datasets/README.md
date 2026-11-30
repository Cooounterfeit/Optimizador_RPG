# datasets

Capa 2 del modelo de datos: descarga, valida y cachea el contenido que la plantilla **no** lleva
dentro. La plantilla guarda los números que evalúa el motor y, para el texto largo, solo un puntero.

## Por qué existe

Una plantilla no puede crecer con el texto del juego: medido, el contenido de un juego real pesa
alrededor de diez veces la plantilla entera. Embeberlo obligaría a parsear megabytes al abrir.

Se resuelve en tres capas:

1. **Puntero** en la plantilla (`template.datasets`, ver `DatasetRefSchema` en `shared-types`).
2. **Descarga y validación** aquí (`loadDataset`).
3. **Persistencia local** en `@zenith/data-access` (tabla `datasets`, versión 4 de la base).

La segunda visita no toca la red: sale de IndexedDB.

## Contenido

| Archivo | Qué define |
|---|---|
| `codex.ts` | `CodexSchema`: texto largo por id de plantilla (fichas, pasivas, bonos) |
| `schemas.ts` | Registro `kind → esquema`; decide qué tipos sabe leer la app |
| `load.ts` | `loadDataset`, `datasetsOf` y `DatasetError` |

## Reglas

1. **Todo se indexa por id, nunca por nombre visible.** Es lo que permite añadir una capa de
   traducción después sin tocar los datos ni la plantilla.
2. **Un `kind` desconocido no rompe la plantilla.** El contrato deja `kind` como texto libre a
   propósito; el registro es quien decide qué se puede leer, y un tipo desconocido se reporta como
   ref inválido en `datasetsOf` en lugar de tumbar el juego entero.
3. **El contenido embebido manda sobre la red.** Mismo criterio que el catálogo de inventario: un
   paquete exportado debe funcionar en otra máquina sin depender de una URL que solo existía en la
   del autor.
4. **Los errores se clasifican por causa** (`network`, `http`, `hash`, `schema`). Reintentar sirve
   para el primero y no para el último, y la interfaz necesita distinguirlos para decir algo útil.

## Pruebas

```bash
npx vitest run --config vitest.config.mts libs/datasets
```

Cubren ref inválido, fallo de red, 404, hash distinto, esquema incumplido, versión vieja en caché y
contenido embebido que gana a la red.
