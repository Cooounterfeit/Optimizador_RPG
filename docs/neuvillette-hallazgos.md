Neuvillette destapa cuatro defectos, y tres son de datos

PANEL DE REFERENCIA (usuario, 2026-12-09)
-----------------------------------------
Charged Attack: Equitable Judgment = 16054
  14.5% * Total HP 33606 * (1 + 103.6%) * (1 + 269.9%) * 0.487 * 0.9

MEDIDO EN ZO
------------
ATK 1197.14 vs 1197.3  -> 0.014 %   correcto
DEF  618.41 vs 618.08  -> 0.054 %   correcto
HP  31253.62 vs 33606  -> 7.00 %    FALTA el 16 % del arma
dano 57265.68 vs 16054 -> 257 %     y ademas es OTRO golpe

DEFECTO 1: el 16 % de HP del arma no esta en el dataset
------------------------------------------------------
El panel lo dice literal: "HP (Tome of the Eternal Flow) 16%". En catalog.json esa
entrada tiene solo `weaponAtk` y `critDMG_`, y su unica pasiva es
`dmg_charged_ 14 por carga`. El bono de HP no existe en el dato.

=> No se arregla en la plantilla sin inventar. Es el extractor, y necesita regenerar.

DEFECTO 2: "Charged Attack: Equitable Judgment" no se genera como objetivo
-------------------------------------------------------------------------
`isHitDamage` exige que el nombre lleve "DMG" (`if (!/DMG/i.test(id)) return false`).
Ese golpe se llama "...Equitable Judgment", sin "DMG", y queda fuera del selector.
Y es justo el que muestra el panel.

Medido sobre talents.json: 3109 parametros con valores, 1904 aceptados. De los
rechazados, 174 son `percent` y su nombre no menciona DMG. Los frecuentes son
cast legitimos fuera ("Aimed Shot" x21, "Fully-Charged Aimed Shot" x17, DoT x7),
pero tambien hay golpes reales ("Charged Attack" x3 de otros personajes).

=> El criterio "el nombre lleva DMG" no sirve como unico filtro. Hace falta una lista
de patrones de golpe (Aimed Shot, Charged Attack, DoT, ...) o marcar los que no lo son.

DEFECTO 3: "porCarga" sin condicional en la plantilla
----------------------------------------------------
La pasiva trae `porCarga: true` = "se multiplica por el numero de cargas", y segun el
comentario del motor, sin `cond` declarada cuenta UNA vez. La plantilla no declara
ninguna casilla de cargas (`conditionals` solo tiene vsHydroPyro, tenacityBuff,
depthBuff, bolideBuff, martialBuff, berserkerBuff).

=> El 14 % de R1 se aplica una vez; GO aplica 3 * 14 = 42 %. Faltan 28 puntos de bono.
   No es el motor: es una casilla que la plantilla no tiene.

DEFECTO 4 (de medicion, mio): el tool midio "1-Hit DMG"
-------------------------------------------------------
`go-panel.json` pedia el golpe por nombre, pero como ese golpe no existe como objetivo,
el tool cayo al primer golpe normal y comparo peras con manzanas (257 %).

LO QUE ESTO ENSEÑA
------------------
Tres de los cuatro defectos son de DATOS o de CASILLAS, no del motor. Y el de la HP
es exactamente el tipo de cosa que solo aparece midiendo un personaje que escala con
algo distinto del ATK: los tres medidos hasta ahora escalan con ATK.

Eula y Zhongli no podian ver nada de esto.

QUE SIGUE
---------
1. Registrar en `state.md` y en `errores-cometidos.md`.
2. DECIDIR que parte se arregla con lo que hay y que parte necesita al extractor:
   - Defecto 1 (HP del arma): sin el dato, no se arregla. Es del extractor.
   - Defecto 2 (clasificador): se puede arreglar en `libs/datasets`. Es generico (no
     nombra ningun juego), pero amplia que cuenta como golpe para todas las plantillas.
     Requiere aprobacion.
   - Defecto 3 (casilla de cargas): es de la PLANTILLA, y se puede declarar ya.
3. Re-medir Neuvillette con el panel completo, no solo el golpe.

