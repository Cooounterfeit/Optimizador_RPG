# `emTotal` usa un campo que no existe

Fecha: 2026-12-08. Detectado al montar la prueba del tope de la A2 de Alhaitham.

## El hecho, medido

La plantilla deriva el EM total así:

```
emTotal = base_eleMas + eleMas
```

Y `base_eleMas` **no existe en ninguna parte**:

| Dónde | Con `base_eleMas` |
|---|---|
| Perfiles de la plantilla | **0 de 131** |
| Entradas de `characters.json` | **0 de 138** |
| Fórmulas que la usan | 1 (`emTotal`) |

La única fórmula que nombra `base_eleMas` es la que lo necesita, y el dato que debería leer nunca
se escribe. El motor no falla porque `base_eleMas` cae a 0 por defecto.

## Por qué no se ha notado

En Genshin **todos los personajes tienen 0 de EM base**; el EM sale de las piezas y de los bonos.
Así que `base_eleMas = 0` da el resultado correcto por casualidad, no por diseño.

El problema aparecería con:

- un juego donde un personaje tenga EM base distinto de 0;
- el propio Genshin si algún día se modela un buff de EM base (comida, resonancia).

Es el patrón del error 38: **un campo declarado en una fórmula que ningún productor escribe**.
Se ve soportado y no lo está.

## Qué rompió al descubrirlo

La prueba del tope de la A2 de Alhaitham daba **0** de daño: `emTotal = 0`, el bono salía 0 y el
test comparaba ceros. Si no llego a comprobar que el valor era distinto de cero, la prueba habría
pasado midiendo nada.

## Arreglo

Dos opciones, la primera sin tocar el dataset:

### A. Cambiar la fórmula (plantilla)

```
emTotal = eleMas
```

Es lo correcto hoy: `eleMas` es la suma del EM de las piezas y los bonos, y el base es 0 en todos
los personajes del juego. Se pierde la posibilidad de modelar un EM base distinto de 0.

### B. Que el extractor escriba `base_eleMas`

Añadirlo a `characters.json` con 0, y que `hidratarPerfiles` lo copie. Más correcto a largo
plazo, pero toca el dataset y el extractor, y hoy no cambia ningún número.

**Recomendación:** A ahora, y B cuando se regenere el dataset por el motivo de `ascension` (ver
`docs/dataset-desactualizado.md`). Los dos son el mismo trabajo.

## Estado

Anotado como deuda con nombre. No se cambia nada sin decidirlo: la fórmula `emTotal` la usan las
reacciones y el bono de la A2.
