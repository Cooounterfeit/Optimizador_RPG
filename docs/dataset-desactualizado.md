# El dataset publicado está desactualizado

Fecha: 2026-12-08. Detectado por `tools/check-dataset-pin.mjs`.

## Qué pasa

La plantilla publicada apunta el dataset de personajes a un commit del repo
`Zenith_Optimizer_Datasets`. Ese commit **no es el que hay en disco**, y la diferencia no es
cosmética:

```
campo        disco   CDN     distintos
ascension    138     0       138
```

**El CDN sirve `base.ascension: undefined` para los 138 personajes.**
El disco lo tiene en todos. Todos los demás campos coinciden.

## Por qué importa

`ascension` es exactamente el campo que causaba el error 76: derivar la fase de ascensión del
nivel en vez de leerla del dato. Con la fase mal, Eula a nivel 80 sale con **301,76** de ATK base
en vez de **317,98**, y eso son **~48 % de error en el ATK total** una vez aplicados los
multiplicadores del equipo.

Hoy el producto no se equivoca porque **la app escribe la ascensión de la ficha del jugador**
al importar el GOOD (`ImportPanel`), y eso tapa el hueco. Pero:

- Un personaje elegido a mano, sin importar GOOD, se calcularía sin ascensión.
- Las pruebas leen del disco, así que **verifican un escenario que el usuario no descarga**.
  Ese es el fallo que el candado existe para cazar, y lo ha cazado el primer día.

## Por qué el disco y el CDN divergen

`profile.json` declara `constants.ascension: 0` y `extract-game-data.mjs` lo escribe. El commit
publicado (`c9390cc`) es anterior a que se añadiera esa constante a la receta. No es que el
generador falle: es que el pin quedó atrás.

## Cómo se arregla (requiere tocar el repo de datasets)

Orden fijado, sin invertirlo:

1. En `Zenith_Optimizer_Datasets`: regenerar `genshin/characters.json` con el extractor actual
   (`node tools/extract-game-data.mjs`, que vive en `Optimizador_RPG`), commitear y subir.
2. `node tools/point-template-at.mjs apps/web/public/examples/genshin.zenith.json \
     https://cdn.jsdelivr.net/gh/Cooounterfeit/Zenith_Optimizer_Datasets@<commit-nuevo>/genshin`
3. `node tools/check-dataset-pin.mjs` → tiene que salir en verde **con el CDN incluido**.
4. Comprobar en la app que un personaje sin GOOD importado también sale bien (error 35: hay dos
   puertas, y superar el parseo no dice nada del cálculo).

**Estado: pendiente de tu aprobación.** Regenerar el dataset es tocar el otro repo, y eso no lo
hago sin que lo digas.

## Mientras tanto

El candado no bloquea el trabajo del motor: `--solo-local` compara disco y plantilla, y es lo que
se usa en la suite. Pero **la suite no debe dar el pin por bueno** hasta que esto se cierre. Está
anotado en `docs/state.md`.
