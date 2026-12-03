# Errores cometidos y cómo evitarlos

Registro de fallos **reales** cometidos durante el desarrollo, con el mecanismo que los dejó
pasar. No es una lista de buenas prácticas genéricas: cada entrada ocurrió en este repositorio y
costó tiempo o credibilidad.

Regla: una entrada solo entra aquí si se puede señalar el archivo, el commit o el comando que la
demuestra. Si no hay evidencia, no es un error documentado, es una impresión.

## Obligatorio: consultar esto ANTES de tocar código

No es un archivo para leer una vez. Antes de cualquier cambio, recorrer estas listas:

**Antes de escribir código**

```
[ ] ¿El archivo ya existe con otra extension?          -> glob sin extension   (error 11)
[ ] ¿Ya hay un helper de pruebas para esto?            -> usar el del repo     (error 11)
[ ] ¿Estoy afirmando que algo falta?                   -> abrir el archivo     (error 15)
[ ] ¿Que campo lee de verdad el consumidor?            -> mirar quien lo usa   (error 18)
```

**Antes de escribir un test**

```
[ ] ¿Falla con el bug reintroducido?                   -> romperlo a proposito (errores 1, 14)
[ ] ¿La asercion distingue el caso bueno del malo?
[ ] ¿El fixture hace obvia la conclusion?                                      (error 4)
```

**Antes de decir "esta arreglado"**

```
[ ] ¿Cuantas veces seguidas lo he visto en verde?      -> serie, no una      (error 14)
[ ] ¿Lo he verificado como lo ejecuta el CI?           -> mismo comando      (errores 8, 10)
[ ] ¿Es el numero de la herramienta o el mio?          -> el suyo            (error 12)
```

**Antes de tocar una configuracion o un linter**

```
[ ] ¿Puedo ejecutar la herramienta?                    -> si no, no adivino   (error 17)
[ ] ¿Hay una clave repetida en el archivo?             -> se pisa            (error 17)
[ ] ¿La regla que desactivo la he visto aplicarse?                            (error 2)
```

Y la pregunta que resume todas: **¿esto lo estoy comprobando o lo estoy suponiendo?** Si la
respuesta no es la primera, el cambio no está listo.

## El patrón de fondo

Casi todos los fallos de esta lista tienen la misma forma: **actuar sobre una hipótesis en vez de
sobre una observación**. Se asume que un test prueba algo, que un archivo no existe, que una regla
de configuración funciona, que un campo está vacío. La comprobación que lo habría desmentido
costaba entre diez segundos y un minuto.

Los cuatro hábitos que sí han funcionado, en orden de rendimiento:

1. **Reproducir antes de arreglar.** Los 6 E2E se "diagnosticaron" dos veces mal por no abrir el
   log. Al reproducirlos en local, los 6 se cerraron en una pasada y cada causa era evidente.
2. **Romper el código para validar el test.** Reintroducir el bug y ver el rojo. Es lo único que
   distingue un test de una ilusión (véase el 1 y el 14).
3. **Usar la herramienta que aplica el gate.** El número de Sonar no es el de mi script (véase el 12).
4. **Buscar antes de crear, y abrir antes de afirmar que falta** (véanse el 11 y el 15).

---

## 1. Un test que pasa con el bug reintroducido

**Qué pasó.** `libs/core-engine/src/lib/set-partition-contract.spec.ts` comprobaba
`elapsed < 1100 ms` sobre el reloj de pared. Fallaba de forma intermitente en CI bajo carga, así
que se cambió a `stats.elapsedMs < plazo * 2.5`. El test nuevo **también pasaba con el bug
reintroducido**: con el plazo agotado en la primera partición, el bucle aborta y el reparto de las
demás nunca importa. Se cambió un test intermitente por uno que no probaba nada.

**Cómo se detectó.** Reintroduciendo el bug a propósito en `optimizer.ts` y viendo el verde. Un
revisor externo lo señaló primero; la comprobación confirmó que tenía razón.

**Regla.** Un test de concurrencia o de plazos **no se valida leyendo el código**. Se valida
rompiendo la implementación a propósito y comprobando que el test se pone rojo. Si no se pone rojo,
el test es decoración. Esto se aplica también a los tests que uno mismo acaba de escribir: es
justo cuando más fácil es engañarse.

**Forma correcta.** Extraer la aritmética a una función pura (`repartoDelPlazo`) y probarla
directamente: `expect(repartoDelPlazo(400, 4)).toBe(100)` falla con el bug (`expected 400 to be
100`) y pasa sin él.

---

## 2. Una guardia que dice "OK" sin haber mirado

**Qué pasó, dos veces.** `tools/check-genres.mjs` aplicaba las reglas de elemento/ranura
(`ruleDeny`) **solo** a `libs/inventory/src`, así que el resto del producto solo se comprobaba
contra nombres de juego. Decía "OK, 407 archivos" sin haber mirado el 90 % del código.

Al ampliarlo, la corrección introdujo un agujero **peor**: la lista de excepciones hacía `continue`
sobre el archivo entero para los `*.spec.*`, y con ello se saltaba también `deny`. Un spec con
`'Genshin Impact'` pasaba la guardia.

**Cómo se detectó.** La primera vez, un revisor externo lo señaló. La segunda, comprobando el
agujero con una sonda: un spec temporal que decía `'Genshin Impact'` daba exit 0 en vez de 1.

**Regla.** Una excepción en una guardia se define **por regla, no por archivo**. Si un archivo
necesita saltarse una regla concreta, se salta esa regla; no se salta el archivo entero.

**Y la regla de fondo:** una guardia que no se ha visto fallar nunca no se sabe si funciona. Se
prueba metiendo el error que debería detectar y comprobando que lo detecta.

---

## 3. Filtrar en la salida en vez de en la entrada

**Qué pasó.** Al implementar el principal fijado (`mainStatPin`) había dos sitios donde filtrar:
al construir los candidatos o al recortar el podio. Filtrar el podio da el mismo resultado visible
y el mismo test verde, pero explora lo mismo que sin filtro. Se eligió el sitio correcto
(`optimizer.ts`, al construir `usable`) porque además es el único que sobrevive al reparto por
conjuntos e hilos.

**Regla.** Cuando una restricción puede aplicarse en varios puntos del pipeline, se aplica **lo
antes posible**. Si el test no distingue "filtré al entrar" de "filtré al salir", el test no está
midiendo el rendimiento, solo la corrección. Para eso existe `candidatesPerSlot`.

---

## 4. Números de fixture que no modelan lo que el test afirma

**Qué pasó.** En `main-stat-pin.spec.ts`, el test "fijar el principal peor baja la puntuación"
usaba una corona de crítico con 131 puntos y una de ataque con 200. El "principal peor" puntuaba
**más**, y el test fallaba. El motor estaba bien; el fixture era incoherente con el título.

**Regla.** Si un test compara "mejor" contra "peor", los valores deben hacer la conclusión
obvia y comprobable a mano. Se escribe la cuenta en el comentario. Un fixture que "más o menos
vale" produce tests que se ajustan hasta pasar, que es la antesala del test vacío.

---

## 5. Debilitar una aserción para que pase

**Qué pasó.** `character-filter.spec.ts` fijaba el orden de las facetas con `toEqual([...])`.
Al derivar las facetas de la plantilla el orden cambió, y la aserción se relajó a comparar `Set`.
Eso dejó el comportamiento (el filtro no debe reordenarse entre cargas) sin cobertura. Se
restauró `toEqual` con el orden real y un comentario que explica por qué importa.

**Regla.** Si una aserción falla tras un cambio de diseño, hay dos salidas: arreglar el código o
cambiar el contrato. **Relajar la aserción no es ninguna de las dos**: es dejar de comprobar. Si
el orden ya no importa, se borra el test entero y se dice por qué; si importa, se conserva.

---

## 6. `catch` que no cubre la excepción síncrona

**Qué pasó.** `useAllEquipment` hacía `repo.list(gameId).then(...).catch(...)` y el comentario
prometía "un fallo de lectura no puede dejar la app bloqueada para siempre". Un `.catch()` en una
promesa **no ve** una excepción lanzada de forma síncrona antes de devolverla: `ready` se quedaba
en `false` y la búsqueda quedaba bloqueada para siempre, que es exactamente lo que el comentario
decía evitar.

**Regla.** Si el comentario promete resiliencia, el test tiene que demostrarla con el caso que más
duele, no con el fácil. Y un `try` alrededor de la llamada no es redundante con `.catch()`: cubren
cosas distintas.

---

## 7. Documentación que afirma algo falso

**Qué pasó.** `HANDOFF.md` decía "ningún perfil declara `constellation` (0 de 123)". La realidad
era 123 de 123. Una sesión posterior habría "arreglado" algo que ya estaba bien. También decía
"1289 tests" cuando había 1433.

**Regla.** Un documento de traspaso lleva la fecha y el comando con el que se obtuvo cada cifra.
Si no se puede reproducir, se marca como no verificado en vez de afirmarlo.

---

## 8. Diagnosticar sin reproducir

**Qué pasó.** Se asumió que los E2E fallaban por la caché de Playwright. El error real era
`Executable doesn't exist at ...chromium_headless_shell-1243`: faltaba el binario de la versión
instalada. Un `playwright --version` y un listado de `%LOCALAPPDATA%\ms-playwright` lo habrían
dicho en diez segundos.

**Regla.** Antes de proponer una causa, leer el error literal. Antes de proponer un arreglo,
reproducir el fallo. "Debe ser la caché" no es un diagnóstico.

---

## 9. Confiar en un informe sin comprobarlo

**Qué pasó.** Dos auditorías se contradijeron. Una afirmaba que Nx podía restaurar un `lcov` de
otro commit; era falso (Nx hashea las entradas y da 0 % de acierto al cambiar código, y el job
`sonar` ni siquiera tiene caché cableada). La otra acertó en cuatro puntos y se equivocó en uno.

**Regla.** Un informe, propio o ajeno, vale lo que valga su evidencia. Si una afirmación no viene
con el comando que la demuestra, se comprueba antes de actuar. Esto incluye los informes que
genera un agente: **especialmente** esos, porque suenan seguros.

---

## 10. Cerrar el turno en mitad de una tarea

**Qué pasó.** Varias veces se devolvió el control mientras un proceso largo seguía en segundo
plano. El trabajo quedaba a medias y el usuario tenía que escribir para que continuara.

**Regla.** Si hay un proceso en marcha del que depende la respuesta, se espera **dentro del
turno** (`shell_output` con `wait`). Terminar el turno es una decisión, no un accidente.

---

## 11. Crear un archivo que ya existía con otra extensión

**Qué pasó.** Se creó `apps/web/src/features/optimizer/workspace/testing.ts` con un doble del
workspace, cuando ya existía `testing.tsx` con `renderWorkspace`. Al importar `../workspace/testing`
sin extensión, **20 archivos de test** pasaron a resolver el archivo nuevo en lugar del real y
fallaron con `renderWorkspace is not a function`. El que avisó fue la suite completa, no un test
suelto.

**Cómo se detectó.** `Tests 827 passed | 2 failed` por *suites* que ni se cargaban: el error era
`fakeWorkspace is not a function` el día que se borró el mío y tres specs seguían importándolo.

**Regla.** Antes de crear un archivo, `glob` sobre el nombre sin extensión. Y si el repo ya tiene
un helper de pruebas, **se usa**, no se escribe otro: un doble propio y uno compartido divergen y
el segundo acaba rompiendo a quien no lo escribió.

---

## 12. Medir el gate con mi propia métrica

**Qué pasó.** Se reportó "cobertura de código nuevo: 81.26 %" y después "82.99 %" como si fueran
el número del gate. Sonar leía **79.4 %** y el gate estaba en rojo. Mi script
(`tools/new-code-coverage.mjs`) aproxima el diff, pero Sonar aplica su propia definición de código
nuevo y sus exclusiones; la última vez la diferencia fue de **1,9 puntos**.

**Regla.** El gate lo define la herramienta que lo aplica. Mi script sirve para no subir a ciegas,
no para declarar el resultado. Cuando los dos números no coinciden, el equivocado es el mío, siempre.

---

## 13. `String.Replace` de PowerShell metiendo `\n` literal en el código

**Qué pasó.** Varias ediciones con `$c.Replace("...", "...\n  await ...")` escribieron un `\n` de
dos caracteres dentro de archivos `.ts`/`.tsx`, dejando una línea de comentario con `\n` pegado al
código. Pasó **tres veces** en la misma sesión (selectores de E2E).

**Regla.** Para editar código se usa `edit_file`, no `Replace` de PowerShell: el segundo no
interpreta escapes de JavaScript y escribe literal lo que le des. `Replace` solo para renombrados
mecánicos sin saltos de línea.

---

## 14. Declarar un flake "arreglado" sin la observación que lo contradiga

**Qué pasó.** `votes.spec.tsx` fallaba de forma intermitente con la suite completa. Se afirmó dos
veces que estaba resuelto: la primera reteniendo la promesa (empeoró: se filtraba al siguiente
caso), la segunda con `await` de drenaje (seguía igual), y la tercera con `expect(contestado)
.toBe(false)`, que falló **siempre** porque `await findByRole` ya espera más que el `setTimeout`.

**Cómo se detectó.** Corriendo la carpeta seis veces seguidas en vez de una. La primera corrida en
verde no dice nada sobre un flake.

**Regla.** No se dice "arreglado" hasta tener la serie: N corridas seguidas en verde, y N > 3 para
algo que fallaba 1 de cada 5. Y si una aserción nueva falla siempre, el test está mal, no el código.

---

## 15. Verificar con un `grep` demasiado estrecho y afirmar que algo falta

**Qué pasó.** Tres datos falsos en un solo informe: "objetivos por personaje a medias" (estaba
hecho: busqué `objectivesFor` en `OptimizerPage`, que importa `resolveObjective`), "faltan cartas"
(estaban hechas sobre el `Dialog` existente) y "pestañas pendientes" (había cuatro). Los tres se
dieron por buenos sin abrir el archivo.

**Regla.** Para saber si algo está *usado*, se buscan **todos** los símbolos que exporta su módulo,
no el que uno recuerda. Y antes de decir que falta algo, abrir el componente que lo contendría.

---

## 16. `useState` después de un `return` temprano

**Qué pasó, dos veces.** En `TeamsPage` y en `InventoryEditor`, un `useState` quedó debajo de
`if (!template) return null`. React lanza *"rendered more hooks than during the previous render"*
en cuanto el componente se monta sin plantilla.

**Regla.** Los hooks van **siempre** arriba, antes de cualquier retorno condicional. Es mecánico y
no depende de entender el componente: si hay un `return` arriba, ningún hook puede ir debajo.

---

## 17. Pelear con el patrón de una herramienta en vez de comprobar que funciona

**Qué pasó.** `sonar.issue.ignore.multicriteria` con `resourceKey=tools/*.mjs` no excluía nada:
el análisis seguía marcando 20+ S2083 en `tools/`. Se probaron tres variantes del patrón
(`tools/*.mjs`, `tools/**/*.mjs`, `**/tools/*.mjs`) sin poder ejecutar el escáner en local. Cada
intento era a ciegas.

**Regla.** Si no se puede ejecutar la herramienta, no se adivina su sintaxis: se elige la vía que
no dependa de acertar el patrón (`sonar.exclusions`) y se documenta lo que se pierde. Además:
**una clave repetida en el mismo `.properties` se pisa, no se suma** — se llegó a escribir
`sonar.exclusions` dos veces antes de notarlo.

---

## 18. Dar por no aplicado un dato por mirar el campo equivocado

**Qué pasó.** Se declaró que los stats reales de arma "no estaban aplicados" mirando
`entries[].base`, que estaba vacío. El dato vivía en `entries[].stats.weaponAtk`, y las 122 armas
ya lo tenían. Se escribió `tools/weapon-stats-from-json.mjs`, se comprobó que no cambiaba nada y se
borró.

**Regla.** Antes de escribir un script que arregle datos, comprobar **con el consumidor real** qué
campo lee (`images.ts`, el motor, el validador). Y si el script no produce cambios, se borra: un
script que no hace nada es deuda disfrazada de herramienta.

---

## 19. Descartar un aviso del linter razonando en vez de comprobando

**Qué pasó.** Sonar marcó `.sort()` sin comparador en `mainStatsOf`. Se descartó con el argumento
"son strings, así que el `sort` por defecto vale". **Es falso**: sin comparador, `Array.prototype.sort`
ordena por code units UTF-16, así que toda mayúscula va antes que cualquier minúscula y los acentos
caen donde no toca. Con `critRate` y `critDMG` el desplegable no sale en orden alfabético.

Al arreglar uno aparecieron **tres más** con la misma regla (`SkillCatalog` x2, `CatalogPanel`): el
aviso no se había mirado a fondo, solo en el archivo que Sonar señaló.

**Regla.** Un aviso del linter no se cierra con un razonamiento, se cierra **comprobando el
comportamiento**. Y cuando una regla salta en un sitio, se busca en todo el proyecto antes de
decir que está resuelto: la regla no es de ese archivo, es del código.

---

## 20. "Arreglar" un aviso introduciendo un error de tipos

**Qué pasó.** Al poner `localeCompare` en `CatalogPanel`, el comparador recibía `string | null`
porque `Boolean` como predicado no estrecha el tipo. `tsc` falló con `TS18047: 'a' is possibly
'null'`. El `as string[]` que ya había en la línea ocultaba el problema en el `Set`, pero no en el
comparador nuevo.

**Cómo se detectó.** El typecheck, antes de commitear. No llegó a producción.

**Regla.** Un tipo que se fuerza con `as` deja de proteger justo donde se añade código nuevo.
Cuando un filtro tiene que estrechar el tipo, se usa un predicado de tipo
(`(x): x is string => Boolean(x)`), no un `as` en el resultado. Y el typecheck se corre **después
de cada arreglo**, no al final de la tanda.

---

# Sesión de la plantilla de Genshin (2026-12)

Fallos de la sesión dedicada a completar y verificar la plantilla de Genshin. Se separan del
resto porque **todos tienen la misma forma**: se publicó una conclusión antes de ejecutar la
comprobación que la desmentiría. No son fallos de razonamiento; son fallos de orden.

## 21. Afirmar un bug del motor sin reproducirlo

**Qué pasó.** Se afirmó que el motor contaba el HP base **dos veces** en `totalHp`, y se propuso
modificar `libs/core-engine`. Era falso: `totalHp = base_hp * (1 + hp_/100) + hp`, donde `hp`
lleva solo el aporte de las piezas. La comprobación con los números reales
(`15307 × 3,71 + 5557 = 62.345,97`) coincide al decimal con el resultado del motor.

**Cómo se detectó.** Al intentar justificar el cambio al usuario, ejecutando la aritmética a mano.

**Regla.** Antes de proponer tocar el motor, escribir la cuenta con números reales y comprobar que
el motor se desvía. Si la cuenta coincide, no hay bug: hay una lectura equivocada del código.

## 22. Declarar que un dato "no se aplica" sin mirar al consumidor

**Qué pasó.** Se afirmó que `leveling` no se aplicaba nunca, porque `optimizer.ts` no lo menciona.
`ImportPanel` **sí** proyecta el perfil con `projectProfile` al importar un GOOD, antes de
construir la petición. El motor no necesita el bloque porque la proyección ya se hizo.

**Cómo se detectó.** Buscando usos de `projectProfile` en `apps/` en vez de solo en `libs/`.

**Regla.** Un bloque del esquema puede consumirse **fuera** del motor. Antes de decir que algo no
se usa, buscar en todo el árbol, no en el archivo donde uno espera encontrarlo.

## 23. Perseguir un descuadre numérico que cuadraba

**Qué pasó.** Se afirmó que había "777 de HP sin explicar" comparando el HP mostrado con la suma
de los mainstats, sin los substats. Al pedir las capturas de las cinco piezas y sumar todo
(`4780 + 269 + 508`), el número cuadraba exacto.

**Cómo se detectó.** Solo cuando el usuario aportó las capturas completas de cada pieza.

**Regla.** Un descuadre se declara **después** de tener todas las entradas de la cuenta, no antes
de pedirlas.

## 24. Confundir dos personajes y construir un diagnóstico sobre ello

**Qué pasó.** Se leyó "Faruzan" en una captura donde ponía "Furina", y se comparó Furina (nivel
90) contra Faruzan (nivel 80) durante varios mensajes, atribuyendo la diferencia a bugs.

**Regla.** Antes de comparar dos resultados, verificar que los sujetos son el mismo. Un nombre
leído de una captura no es un dato: se confirma contra el archivo.

## 25. Declarar superior un resultado que desnudaba a otro personaje

**Qué pasó.** Se afirmó "ZO es objetivamente mejor que GO" porque daba 62.346 frente a 55.492.
La build usaba `Key of Khaj-Nisut`, que en el GOOD tiene `location: "Nilou"`. ZO estaba
proponiendo quitarle el arma a Nilou: una build inmontable.

**Cómo se detectó.** Al preguntar de dónde salía la ventaja y comprobar el campo `location`.

**Regla.** Antes de celebrar un resultado mejor, verificar que es **alcanzable**. Con piezas de
inventario, eso significa comprobar `location` y aplicar el filtro de piezas ocupadas.

## 26. Escribir el nombre de un juego en código genérico

**Qué pasó.** Los comentarios de `BuildRow.tsx` y `GameTemplateSchema.displayAs` explicaban el
diseño con "en Genshin, `hp` es...". `check:genres` falló con tres avisos. La guardia tenía razón:
el comentario fija el vocabulario de un juego en la capa que debe ser independiente.

**Cómo se detectó.** `npm run check:genres`, en la pasada final.

**Regla.** Un ejemplo concreto se explica en términos del rol que cumple ("una estadística puede
ser lo que suman las piezas"), no con el nombre del juego que lo inspiró.

## 27. Publicar una tabla transpuesta y darlo por bueno sin verificar

**Qué pasó.** `apply-weapon-curve-stats` publicaba `curves[curva][nivel]`, pero el motor lee
`curves[nivel][curva]`. El multiplicador caía a 1 y todas las armas valían lo mismo: ATK 198 a
nivel 90 en vez de 509,6. Se informó "aplicado" antes de comprobarlo.

**Cómo se detectó.** Una comprobación explícita de `entryItem` a nivel 1 y 90 contra el valor
conocido, después de haber dado el trabajo por terminado.

**Regla.** Una transformación de datos no está hecha cuando el script no falla; está hecha cuando
un valor conocido sale bien en los dos extremos del rango.

## 28. Detectar unidades con un criterio global que siempre falla

**Qué pasó.** El normalizador decidía si los valores venían en fracción mirando el máximo de
**todo el archivo**. Los stats planos (HP 4780) dominan ese máximo y tapaban que los porcentuales
venían como `0.07`. Quince estadísticas se escribieron sin multiplicar por 100.

**Cómo se detectó.** Comparando un valor concreto (`hp_` nivel 20) contra el esperado: daba 0,466
en vez de 46,6.

**Regla.** Un criterio de unidades se aplica **por estadística**, nunca por archivo: una
estadística grande siempre va a enmascarar a una pequeña.

## 29. Dar por terminado un trabajo sin medir la arquitectura

**Qué pasó.** Se completó la plantilla de Genshin embebiendo el codex (684 KB) y el catálogo
(169 KB) dentro del `.zenith.json`, y se informó como terminado. La arquitectura del producto dice
que la plantilla es **configuración**; el contenido va fuera y se enlaza por `id`. Resultado: un
archivo de 970 KB del que solo 117 KB eran configuración.

**Cómo se detectó.** Al medir el peso por bloque por indicación del usuario, no por iniciativa
propia.

**Regla.** Antes de decir que una plantilla está terminada, medir qué porcentaje de su peso es
configuración. Si el contenido supera a las reglas, el trabajo está mal encaminado por muy
completo que sea el dato.

## 30. Dar por hecho un documento sin comprobar que existe

**Qué pasó.** Se pidió un documento de estado en varias intervenciones. Se escribió su contenido
dentro de `arquitectura.md`, se dijo **"anotado en los dos sitios"**, y se siguió trabajando. El
archivo `docs/state.md` **no existía**. Tampoco se revisó `HANDOFF.md`, que estaba en la raíz desde
dos días antes y cumplía exactamente esa función.

**Cómo se detectó.** El usuario preguntó "¿y el state?" y luego "¿lo creaste ahora? te lo había
dicho hace un montón de rato". `Get-Item` confirmó la fecha de creación: la de ese mismo mensaje.

**Regla.** Anotar algo en otro documento **no es crear el que falta**. Cuando se pide un artefacto
concreto, se comprueba que existe antes de decir que está hecho —`Test-Path` o `Get-Item`— y se
busca si ya hay uno que cumpla esa función antes de escribir otro. Es el error 15 (`grep` estrecho)
aplicado a archivos en vez de a contenido.

## 31. Usar otro optimizador como fuente de datos

**Qué pasó.** Durante toda la sesión se trató el clon de Genshin Optimizer como fuente de datos:
de ahí salieron las curvas, los textos y los intentos de extraer talentos. Eso arrastra dos
problemas que solo se ven al medir contra la fuente real:

- **Se heredan sus omisiones.** Se informó "faltan 13 sets" midiendo contra GO. Con el datamine
  son 63 sets y los 13 eran justo los que GO decidió no modelar. No era un hueco nuestro: era
  una copia de su decisión.
- **Se hereda su forma.** Para extraer talentos se llegó a plantear un parser de 138 archivos
  TSX con contadores que no siempre se reinician. Eso es parsear *código de otro producto*
  para reconstruir lo que ya existe como dato.

**Cómo se detectó.** El usuario lo señaló: *"¿podemos dejar de usar GO como fuente de datos?
Nosotros no dependemos de GO. Estamos inspirados en ellos con ligeros cambios"*.

**Regla.** Un producto de referencia se usa para **estudiar comportamiento**, nunca para sacar
datos. Los datos vienen del juego —datamine, API, export oficial—. Si la única forma de obtener
un dato es leer el código de otro optimizador, ese dato no está maduro: se busca la fuente o no se
publica.

## 32. Verificar que los archivos existen en vez de que el contenido es correcto

**Qué pasó.** El extractor escribió cuatro datasets y los cuatro tenían el recuento esperado:
127 talentos, 127 constelaciones, 63 artefactos, 255 armas. Se informó como hecho. Pero el perfil
solo declaraba `map.talents`, así que **constelaciones, artefactos y armas se copiaron crudos**,
sin normalizar: conservaban `effect2Pc` y `r1` de la fuente en lugar de `bonuses` y `refinements`.
Los archivos existían y estaban llenos, con la forma equivocada.

**Cómo se detectó.** Al escribir la verificación de contenido, que falló en la primera carpeta que
miró (`Object.keys(undefined)` sobre `constellations.levels`). Si no se hubiera escrito, el
dataset se habría dado por bueno.

**Regla.** Un recuento no es una verificación. Después de extraer hay que comprobar **una fila
concreta contra la fuente**: el `charged DMG` de un personaje, el `2pc` de un set. Si esa
comprobación no se puede escribir, el dato no está verificado.

## 33. Inventar un requisito y decidir con él

**Qué pasó.** Al evaluar dónde debían vivir los `baseProfiles`, se puntuaron las opciones con el
criterio **"el equipo funciona sin red"**. Ese criterio no lo puso el usuario: lo introdujo el
asistente en el análisis y se usó después como si fuera un requisito del producto. Con esa vara,
la opción de mover los datos quedaba mal y la de no tocar nada bien — que era la conclusión de
partida, no la que salía de las reglas.

El requisito real, fijado por el usuario y ya escrito en `state.md`, era **"tolerar y avisar"**:
si un dataset falla, el juego sigue y el usuario se entera. Es una cosa distinta de "funcionar
sin red", y las opciones puntuadas cambian según cuál se use.

**Cómo se detectó.** El usuario preguntó: *"¿cuándo dije eso y qué crees que significa?"*. Al
buscar la cita, no existía.

**Regla.** Antes de evaluar opciones, escribir de dónde sale cada criterio: una cita del usuario,
una regla del documento o una decisión anterior. Un criterio sin origen es una preferencia del
asistente, y usarlo para descartar opciones es decidir por el usuario sin decírselo. Si el
análisis necesita un criterio nuevo, se propone como criterio y se pide confirmación, no se
desliza en una tabla de pros y contras.

## 34. Borrar un dato antes de comprobar que el sustituto lo cubre

**Qué pasó.** Se quitaron los `base` de los 123 perfiles de la plantilla para que los aportara
`characters.json`, y se dio por hecho que el dataset "los tenía". No los tenía todos.

| | |
|---|---|
| Campos que llevaba `base` en la plantilla | **28**: `hp`, `atk`, `def`, `critRate_`, `critDMG_`, `eleMas`, `enerRech_`, `level`, `constellation`, `sel_*`, `wt_*`, `talent_*`, `curve_*` |
| Campos que trae `characters.json` | **6**: `hp`, `atk`, `def`, `curve_hp`, `curve_atk`, `curve_def` |

Se perdieron 22 por personaje, incluidos **el elemento** (`sel_pyro`…), **el tipo de arma**
(`wt_sword`…) y **el crítico base**. El síntoma: el equipo dejó de aportar buffs con
`Variable desconocida "base_sel_physical"`, y las autopruebas de la plantilla cayeron de 4/4 a 0/4.

**Cómo se detectó.** Al ejecutar la verificación del equipo, no al editar. La plantilla ya estaba
guardada sin los datos; se restauró desde una copia.

**Regla.** Antes de quitar un dato de su sitio, **enumerar sus campos y comprobar uno a uno que el
destino los tiene**. No basta con que el destino exista y traiga "los principales": los campos que
no se comprobaron son exactamente los que se pierden. La comprobación es una resta de conjuntos de
claves, no una lectura por encima.

## 35. Dar por válido un cambio porque parsea

**Qué pasó.** Tras quitar los `base`, `parsePackage` aceptaba la plantilla y se informó de que
"validaba". Pero `validateTemplate` reventaba con `Cannot read properties of undefined (reading
'level')` en `leveling.ts:131`, porque el validador hacía `p.base[key]` sin comprobar que `base`
existiera.

**Cómo se detectó.** Al ejecutar el validador, que no es lo mismo que el parseador.

**Regla.** En este proyecto hay **dos** puertas: `parsePackage` comprueba la forma del contrato y
`validateTemplate` comprueba que el juego se pueda calcular. Superar la primera no dice nada de la
segunda. Un cambio en la plantilla está verificado cuando pasan las dos **y** las autopruebas
siguen en verde.

## 36. Trabajar por orden de entusiasmo en vez de por orden de dependencia

**Qué pasó.** La sesión acumuló un patrón que el usuario señaló explícitamente:
*"estás cometiendo errores y perdemos el tiempo"*.

Casos del mismo tipo:

- Se **borraron** los `base` de la plantilla antes de comprobar que el dataset los cubría.
- Se declaró `characters` en la plantilla y se dijo "hidratación lista" **cuando la app todavía no
  lo descargaba ni lo usaba**.
- Se afirmó "todo valida" con `parsePackage`, que no valida el cálculo.
- Se midió "61 KB de 294, el 21%" comparando tamaños con y sin indentación.
- Se dio por terminada la migración de fuente con la app consumiendo solo uno de los seis datasets.

Todos comparten la forma: **se hizo el paso llamativo (borrar, declarar, informar) antes que el
paso que lo hace seguro (comprobar, comparar, verificar)**.

**Cómo se detectó.** Porque el usuario lo dijo, no porque el trabajo lo revelara.

**Regla.** Antes de tocar un dato, escribir las tres cosas en este orden y **no invertirlas**:

1. **¿Quién lo usa?** (el consumidor real, comprobado en el código, no el que uno supone).
2. **¿Quién lo sustituye, campo por campo?** (resta de conjuntos de claves, no impresión).
3. **¿Cómo se comprueba que no se rompió?** (la verificación concreta, escrita antes del cambio).

Si la tercera no se puede escribir, el cambio no está listo. Y si el usuario pregunta "¿por qué
seguimos viendo esto?", la respuesta suele ser que se hizo el paso 1 sin el 2.
