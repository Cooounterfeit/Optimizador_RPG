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

## 37. Afirmar que algo "toca el motor" sin leer el motor

**Qué pasó.** Al evaluar cómo hacer que un personaje nuevo aparezca solo, se dijo:
*"la opción B toca el motor"*. El usuario pidió verificarlo. Al leerlo, era **falso**.

Las tres únicas lecturas de `baseProfiles` en `optimizer.ts` son:

| Línea | Código |
|---|---|
| `316` | `template.baseProfiles.find((p) => p.id === profileId)` |
| `852` | idéntico |
| `2155` | idéntico |

`evaluar.ts:51,59` hace `.map()` para sustituir el `base` de **uno**. `validate.ts:136` solo exige
`length > 0`. **El motor nunca recorre la lista**: busca por id. Hidratar los perfiles desde el
dataset es el mismo patrón que ya se aplicó a `base`, y no toca una línea de `libs/core-engine`.

**Cómo se detectó.** Porque el usuario dijo "verifícalo".

**Regla.** "Toca el motor" es una afirmación sobre código concreto: se cita archivo y línea, o no se
dice. Un coste inventado sesga la decisión igual que un requisito inventado (error 33).

## 38. Declarar una capacidad en la configuración y no implementarla

**Qué pasó.** `profile.json` declara `"noElement": "sel_physical"` desde que se escribió el mapeo.
El extractor **nunca lo lee**: `grep noElement tools/extract-game-data.mjs` no devuelve nada.

Consecuencia medida:

| | |
|---|---|
| Perfiles con `sel_physical` en la plantilla | **123 / 123** |
| Entradas con `sel_physical` en el dataset | **0 / 138** |

Y no es cosmético: `sel_physical` lo usan las fórmulas (`physical_dmg_ * base_sel_physical`) y lo
activan 4 personajes reales (Eula, Freminet, Razor, Xinyan).

**Cómo se detectó.** Comparando las claves de `base` entre plantilla y dataset campo por campo.

**Regla.** Un campo en la configuración que ningún consumidor lee es una promesa falsa: se ve
soportado y no lo está. Al añadir una clave al perfil, escribir **la línea del código que la lee**.
Si no existe, la clave sobra.

## 39. Dar por hecho que el dataset cubre lo que la plantilla usa

**Qué pasó.** Se dijo que hidratar los perfiles desde el dataset era equivalente a lo que hay hoy.
Al comprobarlo con las fórmulas reales, **faltaban 4 variables**:

```
AUSENTES en el perfil hidratado desde el dataset:
  sel_physical, curve_hp, curve_atk, curve_def
```

- `sel_physical`: no la genera el extractor (error 38).
- `curve_*`: el dataset trae el **nombre** de la curva (`GROW_CURVE_HP_S5`), no el **número**
  (`11.845945`) que la plantilla usa en `leveling.growth` → `base_hp * base_curve_hp / 89`.

Y afectan al cálculo: `curve_*` interviene al subir de nivel.

**Cómo se detectó.** Extrayendo las variables `base_*` de todas las fórmulas con
`formulaVariables()` y restándoles las claves del perfil hidratado.

**Regla.** Que un dataset sea "más completo" (138 entradas frente a 123) no significa que cubra
**lo que las fórmulas piden**. La comprobación es cruzar las variables que usan las fórmulas contra
las claves disponibles, no contar entradas.

## 40. Confundir "calcula mal" con "revienta", y suponer que el validador lo detecta

**Qué pasó.** Al evaluar quitar los `base` de la plantilla se dijo que el cálculo "cambiaría". Al
ejecutarlo de verdad, con la plantilla hidratada desde el dataset:

```
projectProfile({ leveling }, eulaHidratada, 90)
  -> LANZA: Variable desconocida "base_curve_hp"
```

**No calcula mal: lanza.** `compileGrowth` (`leveling.ts:59`) compila `base_hp * base_curve_hp / 89`
contra las claves del perfil, y `curve_hp` no está porque el dataset la trae como **nombre de
curva** (`"GROW_CURVE_HP_S5"`, string) y `hidratarPerfiles` solo copia valores `typeof === 'number'`.

Y lo peor, medido:

```
validateTemplate(plantillaHidratada) -> 0 errores
```

**El validador no lo detecta.** Aceptaría una plantilla que revienta al subir de nivel. Solo se ve
al ejecutar la proyección, que es justo el camino de `ImportPanel`.

**Cómo se detectó.** Ejecutando la proyección en vez de razonar sobre ella.

**Regla.** Distinguir tres fallos distintos al comprobar un cambio: **da otro número**, **lanza**, o
**el validador calla**. Los tres hay que probarlos por separado. Y un validador en verde no prueba
que el cálculo funcione: solo que el contrato se cumple.

## 41. Volver a decir "el dataset cubre" sin ejecutar el cálculo

**Qué pasó.** Dos veces se afirmó que el dataset estaba "casi completo" (27 de 28 campos) y que
solo faltaba `sel_physical`. Al ejecutarlo, el bono físico no solo falta: desaparece en los 4
personajes que lo usan.

```
plantilla:  Eula, Freminet, Razor, Xinyan con sel_physical = 1
hidratada:  los 4 con sel_physical AUSENTE
```

Una clave con valor `0` y una clave ausente **no son lo mismo para una fórmula** si algún día se
usa `?? ` de otra forma, y desde luego no lo son para quien lee el dataset.

**Regla.** Un recuento de claves no dice nada. Hay que **ejecutar el caso real** (un personaje de
cada tipo) y comparar el resultado numérico, no la forma del objeto.

## 42. Documentar una explicación técnica sin haberla comprobado

**Qué pasó.** `state.md` afirmaba que las curvas de crecimiento "no se pueden sacar de ambr" y
proponía reusar la tabla `catalog.curves`. Las dos partes eran falsas:

**a) `catalog.curves` no sirve.** Contiene `GROW_CURVE_ATTACK_101..305` y `CRITICAL_*`; los
personajes usan `GROW_CURVE_HP_S4/S5` y `ATTACK_S4/S5`. Verificado: `en la tabla: false` para las
cuatro. Cero solape.

**b) Sí es derivable.** `curve_hp` no es una tabla de curvas: es

```
curve_hp = (stat a nivel 90 / stat a nivel 1) - 1
```

Comprobado en 6 personajes: `hp1 * (1 + curve_hp)` da entero exacto (Furina 15307, Albedo 13226,
Ganyu 9797). Y ambr da `hp1` y `promote[].addProps` con el acumulado por fase, así que el HP a 90
se reconstruye.

**Lo que queda sin resolver** (y así hay que decirlo, no rellenarlo): `curve_atk` solo cuadra en
24 de 123 con esa fórmula, mientras `curve_def` cuadra en 120 de 123. Hay algo distinto en el ATK
que todavía no está entendido.

**Cómo se detectó.** Al releer el documento con la intención de "revisar otra vez", que es lo que
el usuario pidió cuatro veces.

**Regla.** Un documento de estado con una explicación técnica es una **afirmación**, no un
resumen: se comprueba igual que el código. Y si una parte no está resuelta, se escribe "no
resuelto" en vez de rellenar el hueco con lo que suena razonable.

## 43. Barrer enumerando de memoria en vez de recorriendo la estructura

**Qué pasó.** Para saber qué variables `base_*` usa la plantilla, se hizo un barrido con una lista
escrita a mano: `derived`, `objectives`, `leveling.growth`, `sets[].tiers[].formula`. Decía "18
variables, faltan 4".

Al recorrer **el árbol entero** en vez de esa lista, aparecieron **47 fórmulas** (no las que cabían
en mi enumeración). Existe un bloque `damageCalculator` con `fields` y `outputs[].formula` que **no
estaba en mi lista**, y curvas con `curve.input`.

Resultado: la conclusión aguantó (18 variables, las mismas 4 faltantes), pero **por suerte, no por
método**. Si el bloque olvidado hubiera usado una variable más, el análisis estaba incompleto y se
habría publicado igual.

**Cómo se detectó.** Leyendo `game-template.ts` en busca de `formula`, que devolvió tipos que no
estaban en mi enumeración (`DamageCalculatorOutputSchema`).

**Regla.** Para inventariar algo de una estructura, **recorrerla entera** (recursivo sobre el
objeto), no enumerar de memoria los sitios donde uno cree que está. Una lista a mano solo es
fiable si hay un test que falle cuando aparezca un sitio nuevo.

## 44. Cambiar la clave de emparejamiento sin comprobar cuántos casan

**Qué pasó.** Los bonos de pasiva venían de GO indexados por su clave (`AmosBow`) y las armas de
ambr por nombre visible (`Amos' Bow`). El catálogo se regeneró y salió con **12 pasivas de 145**.
Nadie miró el número: se dijo "el catálogo ya tiene pasivas".

Al normalizar los dos lados (sin espacios, apóstrofes ni mayúsculas) casan **145 de 145**. Pero
entonces salió **147 de 145**, imposible — y eso destapó un segundo problema:

```
weapons.json: 279 entradas, 277 nombres únicos
  "Exaiphanes Blade" x3   ids: 11521, 390002, 390003
```

El catálogo usa el **nombre** como clave y no deduplicaba, así que esa arma aparecía 3 veces.

**Cómo se detectó.** Porque el contador decía 147 sobre un total de 145. Un número imposible es
siempre un hallazgo, no un redondeo.

**Regla.** Al cambiar cómo se emparejan dos conjuntos, contar **cuántos casan y cuántos no**, y
compararlo con el total. Después mirar si el resultado **puede ser mayor que el total**: si lo es,
la clave no es única.

## 45. Medir sobre una muestra y escribir la conclusión sobre el total

**Qué pasó.** En `auditoria.md` se afirmó:

> "`curve_hp = (stat90/stat1) - 1`. Comprobado en 6 personajes."

Y la sección de bloqueo venía a decir que las curvas cuadraban. Al medirlo sobre los **123
perfiles**:

| Curva | Cuadra | De |
|---|---|---|
| `curve_hp` | **120** | 123 |
| `curve_def` | **120** | 123 |
| `curve_atk` | **24** | 123 |

La fórmula es correcta, pero **"comprobado en 6" no era una verificación, era una anécdota**. Con
6 casos no se ven 3 excepciones.

**Cómo se detectó.** Al verificar las cifras del documento contra los archivos después de
escribirlo.

**Regla.** El tamaño de la muestra va en la frase. Si se midió en 6, se escribe "en 6"; no se
escribe el total. Y antes de dar una fórmula por buena, aplicarla a **todos** los casos y contar
cuántos fallan.

## 46. Redactar una auditoría sin recontar lo que la propia auditoría afirma

**Qué pasó.** `auditoria.md` decía dos cifras incompatibles del mismo directorio:

```
§1  "tools/  25 scripts + 17 en migrations/"
§8  "Herramientas (43 archivos)" ... "Huérfanas: 26 de 43" ... "las 9 de tools/"
```

25 + 17 = 42, no 43. Y el número real, contado, es **40 (23 + 17)**. Las cifras estaban infladas
por los scripts temporales `_aud*.mjs` que el propio proceso de auditoría creaba y no borraba a
tiempo: el auditor contaba su propia basura.

**Cómo se detectó.** Un sub-agente independiente lo señaló como inconsistencia aritmética interna.

**Regla.** Una auditoría se audita: si el documento da dos recuentos del mismo conjunto, tienen que
sumar. Y los scripts temporales se borran **antes** de medir, no después de escribir.

## 47. Petar dos veces la misma afirmación sin que el documento lo delate

**Qué pasó.** Se afirmó dos veces que "el dataset tiene 138 y la plantilla 123, faltan 15". La
resta es correcta pero la conclusión no: de las 138, **14 son `Traveler`** (variantes por elemento).
Los personajes realmente ausentes son **2**: `Manekin` y `Manekina`. Una resta de totales presentada
como una lista de ausentes.

**Regla.** Una diferencia entre dos totales **no es una lista**. Hay que enumerar los elementos que
faltan, no restar contadores. Y si una de las partes agrupa variantes (14 Traveler en 14 líneas, 1
en la plantilla), la resta no significa nada sin normalizar antes.

## 48. Atribuir una afirmación a un documento sin buscar la frase

**Qué pasó.** Al redactar la auditoría se escribió:

> "Dato que contradice a `state.md`: ese documento dice que la migración corrige los cuatro sets
> Prayers que tenían el bonus de 2pc vacío."

Al comprobarlo, la palabra "Prayers" **no aparece en `state.md`**. La afirmación no existía: se la
atribuí a un documento propio para dar peso a un hallazgo real (los 4pc vacíos sí existen).

Es el error 33 otra vez, con otra ropa: inventar algo y usarlo como argumento.

**Cómo se detectó.** Al buscar la cita para incluirla con número de línea.

**Regla.** Para decir "el documento X afirma Y", se busca la cadena y se cita `archivo:línea`. Si el
`grep` no la encuentra, la afirmación no existe y no se escribe. Una auditoría que inventa citas es
peor que no tener auditoría, porque da apariencia de rigor.

## 49. Dejar tres archivos sin medir en una auditoría que se llama completa

**Qué pasó.** La primera versión de `auditoria.md` decía auditar los 9 archivos, pero **nunca midió**
`talents.json`, `constellations.json` ni `artifacts.json`: solo comprobó que existían y eran JSON
válidos. Al medirlos aparecieron defectos reales:

```
13 sets del dataset NO estan en la plantilla    (50 en plantilla vs 63 en ambr)
4 sets con el bono de 4pc vacio
1 personaje sin `burst` en talents.json
```

Los 13 sets son el mismo hueco que los personajes nuevos: ambr los conoce y el optimizador no los
puede equipar.

**Cómo se detectó.** Al revisar qué había quedado sin comprobar en el informe del sub-agente, que
lo listó honestamente en "no pude verificar".

**Regla.** Una auditoría enumera al principio **qué archivos va a medir** y tacha cada uno. "Existe
y es JSON válido" no es auditar: es comprobar que el archivo está ahí.

## 50. Contar valores como si fueran claves

**Qué pasó.** Para auditar si `profile.json` declara algo que nadie lee, se recorrió el objeto
entero y se buscó cada clave en el extractor. Resultado: "66 claves no se leen".

De esas 66, la mayoría eran **valores**, no claves:

```
map.characters.element.Fire        <- "Fire" es un VALOR de la fuente
map.characters.ascension.FIGHT_PROP_CRITICAL   <- idem
map.characters.base.hp             <- "hp" es el destino, no la clave del bloque
```

Al contar solo los **bloques de configuración** (`map.<seccion>.<bloque>`), son **2 de 33** los que
no se leen: `noElement` y `codex.about`.

El instrumento estaba mal, no el archivo. Un informe con 66 defectos falsos es peor que uno con 2,
porque entierra los 2 que importan.

**Cómo se detectó.** Al leer la lista de "66 no leídas" y ver que contenía `Fire`, `Water` y
`FIGHT_PROP_CRITICAL`: eso no son claves de configuración.

**Regla.** Al recorrer una estructura para inventariar **claves**, hay que distinguir clave de
valor. Si la lista de "no usadas" contiene cosas que claramente sí se usan, el instrumento está mal.
Comprobarlo antes de escribirlo en un informe.

## 51. Llamar "cobertura" a una tabla sin rellenarla de verdad

**Qué pasó.** Se añadió a `auditoria.md` una tabla de cobertura con una columna "Medido: Sí/No".
En la primera versión, `profile.json` figuraba como "Sí, claves declaradas vs claves leídas por el
extractor" — **cuando esa comprobación todavía no se había hecho**. Se escribió la fila porque
sonaba a que se haría.

Al hacerla de verdad aparecieron dos cosas: `noElement` (ya conocido) y que `map` y `fetch` no
coinciden (correcto por diseño, pero no documentado).

**Cómo se detectó.** Porque el usuario pidió revisar otra vez y lo primero que se miro fue la fila
que decía "Sí".

**Regla.** La columna "Medido" se rellena **después** de medir, nunca antes. Si se escribe al
revés, la tabla se convierte en otra afirmación sin evidencia: exactamente lo que la tabla existía
para evitar.

## 52. Escribir un auditor y no probarlo con datos rotos

**Qué pasó.** Se escribió `tools/audit.mjs` y se dio por bueno porque **encontraba** defectos en
los datos reales. Pero nunca se probó lo contrario: que **dejara de encontrar** un defecto que se
le quita. Un auditor con falsos negativos es peor que no tenerlo, porque da apariencia de rigor.

Al escribir `tools/audit-selftest.mjs` (dataset sano → sin fallos; dataset roto → el código
esperado) aparecieron dos cosas:

**a) Un falso negativo real.** El auditor comparaba las variables que usan las fórmulas contra
`chars.entries[0]` **solo**. Si el primer personaje tiene la clave y otro no, el defecto se escapa.
Corregido: ahora se comprueba contra **todas** las entradas y se avisa también de las
**parciales** (`AUD-VAR-03`).

**b) El auditor imprimía la cabecera `FALLOS` aunque no hubiera ninguno.** Cualquier test que
buscara esa palabra para saber si el archivo está sano se confundía con la cabecera vacía. Corregido:
ahora imprime `SIN FALLOS`.

**Cómo se detectó.** El propio test negativo: el caso C ("variable ausente") daba NO cuando debía
dar SÍ, con la variable quitada solo del segundo personaje.

**Regla.** Todo auditor lleva su test negativo, y ese test se escribe **antes** de confiar en él. Lo
que hay que probar no es que encuentre lo que ya está mal, sino que **deje de callar** cuando algo
se rompe.

## 53. Un test roto que acusa al código que prueba

**Qué pasó.** Al arreglar lo anterior, el caso A del test seguía en rojo. El auditor estaba bien:
`exit 0`, `SIN FALLOS`. El test buscaba la palabra con

```js
salida.split('====')[1]   // no encuentra nada: el separador son 64 '='
```

y daba por fallido un auditor correcto.

**Cómo se detectó.** Imprimiendo el `exit code` y el booleano de cada condición por separado, en vez
de la frase "hay fallos inesperados" a secas.

**Regla.** Cuando un test falla, primero se comprueba **el test**. Un mensaje de fallo que no dice
qué condición falló obliga a adivinar, y adivinar suele acabar culpando al código correcto. Un test
imprime `exit`, `contiene X`, `dice Y` — no una conclusión.

## 54. Inferir el stat de escalado con una exclusión incompleta

**Qué pasó.** Para saber con qué estadística escala cada golpe escribí un detector por texto:
si el parámetro mencionaba "HP", escalaba con HP. Sobre el dataset real marcó **38** perfiles,
y siete eran falsos: `Inherited HP` (Amber, Ganyu, Ningguang), `Life Drain` y
`Current HP Per Second` (Xiao), `Grin-Malkin Hat Inherited HP` (Lyney), `Bond of Life Gain`
(Clorinde). Ninguno de esos seis es daño.

El efecto no es un error visible: esos personajes se habrían calculado con **HP en vez de
ATK**, dando un número plausible y equivocado. Es el peor modo de fallo de este proyecto.

**Cómo se detectó.** Comparando la lista de 38 contra lo que el juego dice. Los sospechosos
(Amber, Ganyu, Xiao, Ningguang escalan con ATK) no cuadraban, y se imprimió el `id` y el
`template` literal de cada parámetro que mencionaba HP. Los seis textos salieron a la vista.

**Corregido.** Ampliada la exclusión con las palabras exactas encontradas
(`Inherited|Drain|Gain|Per Second|Bond of Life|Current HP`). La medición bajó a **31 perfiles**
y coincidió con el juego. Los siete casos quedaron como tests de regresión con su texto literal.

**Regla.** Una inferencia sobre datos ajenos no se da por buena porque dé una cifra redonda:
se imprime la lista completa, se contrasta con el dominio, y **cada falso positivo encontrado se
convierte en un test**. Una regex que acierta el 95 % es un fallo silencioso en el 5 % restante.

## 55. Dar por hecho que faltaba un dato sin medir cuánto se infería

**Qué pasó.** El plan de daño daba por sentado que habría que escribir a mano una lista de
`stat-scaling.json` para los personajes que escalan fuera de ATK, porque el dataset "no tiene"
el campo. Era cierto que no existe el campo; era falso que no hubiera información. El texto de
cada parámetro lo dice, y con las exclusiones correctas acierta los 31 perfiles.

**Cómo se detectó.** Antes de escribir la lista, medir cuántos detectaba el texto y comparar.

**Regla.** Antes de fabricar datos a mano, medir cuánto se puede deducir de lo que ya hay. La
lista manual sigue existiendo como escape (`statScaling`), pero **no como paso previo obligatorio**.

## 56. Diagnosticar "0 builds" en la fórmula cuando el problema era el inventario

**Qué pasó.** La prueba de extremo a extremo devolvía `0 builds` y el contexto de talentos
resolvía bien. Supuse un fallo de fórmula. En realidad: (a) el perfil estaba a nivel 1 y no
cumplía el `requires` de ninguna pieza, y (b) la plantilla declara ranura `weapon` y el
inventario de prueba no traía armas. `posible: 0` lo decía.

**Cómo se detectó.** Imprimir `evaluadas` **y** `totalCombinations` por separado, más el conteo
de items por ranura. `posible: 0` con `evaluadas: 0` apunta al conjunto de entrada, no al motor.

**Regla.** Con `0 builds`, el orden de sospecha es: inventario incompleto → perfil sin proyectar
→ condiciones → fórmula. El motor casi nunca es el culpable, y `possible: 0` lo distingue de
`evaluated: 0`.

## 57. Revisar la lista de excluidos y no la de aceptados

**Qué pasó.** El clasificador de "qué es un golpe" filtraba por una lista de palabras que
desmienten (`Bonus`, `Shield`, `Cost`…). Revisé los 1.148 excluidos uno a uno y todos eran
correctos. Daba la fase por buena. El error estaba en **el otro lado**: entre los 1.798
aceptados había uno que su propio nombre desmentía, `DMG Absorption` (el escudo de Noelle:
160 % de DEF + 769). Se colaba porque no lleva la palabra "Shield".

Se encontró con un **control inverso**: recorrer lo aceptado y buscar nombres que deberían
haber sido rechazados. La primera vez que lo corrí salió ese único caso; tras añadir
`Absorption`, quedó vacío.

**Corregido.** `Absorption` a la lista de exclusiones, con su test. El auditor tiene ahora la
comprobación 14, que repite el control inverso sobre el dataset real en cada corrida.

**Regla.** Una lista de exclusión se valida por **los dos lados**. Revisar solo lo excluido
confirma que no se come golpes; no dice nada de lo que deja pasar. Un clasificador sin control
inverso es una lista de palabras que nadie ha probado al revés.

## 58. Medir sobre la plantilla cruda y creer que el código estaba roto

**Qué pasó.** Al implementar el elemento por golpe, la medición dio **1.798 golpes, todos
físicos**. El código parecía correcto, así que el primer impulso fue buscar el fallo en
`hitElement`. No estaba ahí: la plantilla publicada **no lleva `base`** —los flags `sel_*` y
`wt_*` viven en `characters.json` y se hidratan al cargar—, y mi script leía el perfil crudo.
Sin flags, `elementoDelPerfil` devuelve `null` y todo cae a físico.

Hidratando primero: **954 físicos y 844 elementales**, con los 356 golpes de catalizador en su
elemento. El código era correcto; la medición estaba mal.

**Cómo se detectó.** Al ver "todos físicos" con 30 catalizadores en el dataset. Un catalizador
no puede tener golpes físicos, así que la cifra era imposible: el fallo tenía que estar en la
entrada, no en la salida.

**Corregido.** Además de la medición, dos tests fijan la diferencia entre plantilla cruda y
hidratada: sin `base` el burst de Eula sale físico, con `base` sale criogénico.

**Regla.** Cuando una medición da un resultado **imposible por el dominio** (todos físicos con
catalizadores delante), el fallo está en los datos de entrada antes que en el código. Y si un
módulo depende de que un dato esté hidratado, eso se fija con un test que compare los dos
estados — si no, la próxima lectura del perfil crudo vuelve a dar una cifra plausible y falsa.

## 59. Dar una fase por bloqueada sin medir el archivo que se tiene delante

**Qué pasó.** La fase de verificación contra GO se documentó como **bloqueada** "porque hace
falta un GOOD con `characters` completo". Al ir a cerrarla, la medición del archivo que está en
el repo dio lo contrario:

```
personajes en GOOD_solicitado.json: 106
con level          106/106
con ascension      106/106
con talent         106/106
con constellation  106/106
con artefactos     94
```

Eula, por ejemplo: nivel 80, ascensión 6, talentos 8/8/9. Había datos de sobra para comparar.

**Cómo se detectó.** Antes de escribir el script de comparación, contar los campos del GOOD en
vez de repetir el aviso heredado.

**De dónde venía.** El aviso era cierto para **otro** GOOD —el que no traía la ficha de Furina,
medido en una sesión anterior—. Se arrastró de documento en documento como si describiera el
archivo actual.

**Regla.** Un aviso de "bloqueado" caduca como cualquier otro dato: se vuelve a medir el
artefacto concreto antes de repetirlo. Un bloqueo heredado sin fecha ni nombre de archivo es
una suposición, y una suposición que impide trabajar es de las caras.

## 60. Un script que replica la fórmula en vez de llamar al motor

**Qué pasó.** El primer `tools/compare-go.mjs` calculaba el daño él mismo:
`atk × critMult × (1 + bono/100) × multiplicador`. Eso no mide el producto, mide el script. Si
el motor cambia —una fórmula, un derivado, el orden de una operación— el script sigue dando el
número viejo y la comparación contra GO parece correcta.

**Cómo se detectó.** Al ir a usarlo: el resultado no podía validarse contra nada, porque no
había pasado por `solve()`.

**Corregido.** Reescrito para llamar a `evaluar()`, el mismo camino que usa la app.

**Regla.** Un script de verificación llama al código que verifica. Duplicar la fórmula en el
script garantiza que los dos se desvíen sin que nadie lo note: se prueba a sí mismo.

## 61. `evaluar()` sin los talentos: los golpes daban cero en la hoja de personaje

**Qué pasó.** Al conectar el script, el daño salía **0** con la fórmula correcta y el contexto
bien resuelto. La causa: `evaluar()` no recibía `talentValues` ni `context`, así que todo
`ctx_` con `from` caía a su `default` (0).

**Y no era cosa del script.** La hoja de personaje llama a `evaluar()` por el worker, y el
worker tampoco los pasaba. Cualquier objetivo con `from` daba 0 en esa pantalla, sin ningún
error visible.

**Corregido.** `evaluar()` acepta un `extra` opcional; el worker pasa `talentValues` y
`context`, que ya viajaban en la petición.

**Regla.** Cuando una función del motor tiene una variante (`solve` / `evaluar`), comprobar que
recibe **los mismos datos**. Un parámetro que falta no da error: da cero, y cero es un número
que parece una respuesta.

## 62. Heredar el stat de la habilidad y heredar el de la curación

**Qué pasó.** El escalado de Hu Tao no se podía inferir de su propio parámetro: la señal
(`Max HP`) estaba en el de al lado. Añadí herencia desde la habilidad entera, y funcionó para
Hu Tao. Pero pasó de **31 a 45** perfiles fuera de ATK, y entre los nuevos aparecieron
**Bennett, Barbara, Diona y Baizhu**: todos pegan con ATK.

Lo que heredaban era el HP de su **curación** o de su **escudo** — el mismo error que
"Inherited HP", pero a nivel de habilidad en vez de parámetro.

**Cómo se detectó.** Imprimiendo los parámetros que daban la señal y los golpes que la
recibían, para los diez personajes nuevos. En cinco de ellos la señal era `Healing` o `Shield
DMG Absorption`.

**Corregido.** Excluidas las magnitudes no dañinas (`Heal|Shield|Regen|Absorption|Cost|Drain`).
Resultado: **30 perfiles**, y de paso **Arataki Itto y Arlecchino dejaron de escalar con HP**
porque su HP venía también de una curación.

**Regla.** Al ampliar una herencia o una inferencia, listar **lo que ha cambiado** y revisarlo
por nombre, no solo contar cuántos son. Un salto de 31 a 45 es la señal de que se ha heredado
demasiado, no de que se ha encontrado más.

## 63. 28 errores de typecheck conviviendo y usándose como excusa

**Qué pasó.** `apps/web` llevaba **28 errores** de `tsc` sin arreglar. Venían de una decisión
correcta —`base` es opcional en el esquema, porque los números viven en el dataset— que el
código no acompañó: medio centenar de sitios leían `perfil.base.hp` como si siempre estuviera.

El daño no era solo el ruido. Tres cosas concretas salieron de ahí:

1. `core-engine` **no compilaba**, así que su `dist` quedó congelado, y eso producía dos errores
   falsos en `apps/web` ("Expected 5 arguments, but got 6") que parecían de tipo y eran de
   caché.
2. Cualquier error nuevo se perdía entre los 28.
3. `evaluar()` y el worker llamaban a `solve()` con una firma vieja sin que nada avisara.

**Cómo se detectó.** Al intentar decir "el build está limpio" y no poder.

**Corregido.** Un helper `baseOf()` / `baseValue()` en `@zenith/shared-types` —donde vive el
tipo—, usado en los ~45 sitios: motor, app y editor. **0 errores** en las cuatro piezas.
Verificado que el comportamiento no cambia: `compare-go.mjs` da exactamente el mismo número
antes y después (1115,5111674338195), y las suites siguen en 886 + 369 + 131 + 123.

**Regla.** El typecheck en rojo no es deuda neutra: deja sin compilar lo que otros dependen,
congela artefactos y tapa los errores nuevos. Si un tipo opcional obliga a 45 defensas, la
respuesta es un helper, no 45 `?? {}` repartidos — y desde luego no `!` para callar al
compilador.

## 64. Un porcentaje que podía pasar de 100

**Qué pasó.** Implementé el roll value dividiendo `value / initialValue` sin redondear. Sobre
el inventario real salieron piezas con **114 %** de RV: más valor útil que tiradas tiene la
pieza, que es imposible.

La causa: el GOOD guarda un decimal, pero una tirada cae en un escalón exacto. `atk_` de 5★ son
5,3 y tres tiradas son 15,9; el archivo escribe 15,7. Dividir daba 2,96 tiradas donde hay 3, y
el error se acumulaba.

**Cómo se detectó.** Pintando la distribución de los 2.594 RV: el máximo tenía que haber sido
100 y era 114.

**Corregido.** `round(value / initialValue)`, con un mínimo de 1 por línea, y el techo es
`max(suma de tiradas, totalRolls)`. Ahora el máximo es exactamente 100.

**Regla.** Un porcentaje necesita un techo que no se pueda superar, y hay que comprobarlo con
datos reales, no con un caso ideal. Si un ratio puede dar más de 1, el modelo está mal — o falta
un redondeo que el formato de origen ya hizo.

## 65. Elegir el techo de un ratio antes de saber qué significa el dato

**Qué pasó.** Antes de arreglar el redondeo, el techo del RV era el **número de líneas** de la
pieza. Con eso, una pieza de 4 líneas con 9 tiradas daba 225 %. Después probé `totalRolls`, y
tampoco: resultó que **sí incluye** las tiradas iniciales (una pieza de nivel 0 con 3 líneas
tiene `totalRolls: 3`), así que el techo y el numerador medían lo mismo por caminos distintos.

**Cómo se detectó.** Contando la relación entre la suma de tiradas y `totalRolls` sobre las
2.594 piezas: `suma - totalRolls` daba **0 en 2.454**, ±1 en el resto. Ese dato dijo qué era
`totalRolls` exactamente, y con eso el techo correcto salió solo.

**Regla.** Antes de dividir por un campo, medir qué contiene frente a lo que ya calculas. Un
`totalRolls` que "parece el máximo" puede ser el máximo **y** el numerador, y entonces el
cociente no significa nada. La distribución de la diferencia lo dice en un minuto.

## 66. Una columna nueva que descuadra toda la tabla

**Qué pasó.** Al añadir la columna de RV, la cabecera y las filas tenían la última columna en
`auto`. La cabecera contiene "Actions" (una palabra) y la fila dos botones ("Edit"/"Delete"),
así que `auto` resolvía distinto en cada una: **51,7 px** frente a **101,9 px**. Ese medio
centenar de píxeles corría todas las columnas intermedias ~28 px, y el resultado se veía como
"RV STATS" pegados y los valores desalineados de su cabecera.

**Cómo se detectó.** Midiendo `gridTemplateColumns` de la cabecera y de la fila en el DOM. Las
dos cadenas no eran iguales, y eso es comprobable — a ojo se veía "un poco raro" y nada más.

**Corregido.** Ancho fijo (`104px`) en la última columna de ambas rejillas. Ahora los dos
`gridTemplateColumns` coinciden exactamente y el borde derecho de la celda de RV cae en el
mismo píxel que el de su cabecera.

**Regla.** Una columna de tabla con `auto` une el ancho al CONTENIDO de cada celda. Si la
cabecera y la fila no tienen el mismo contenido —y no lo tienen nunca—, la rejilla se descuadra
y todas las demás columnas se mueven con ella. Anchos fijos, y se verifica comparando los dos
`gridTemplateColumns`, no mirando la captura.

## 67. Concluir la causa antes de tener el modelo entero

**Qué pasó.** Al comparar ZO contra GO (Nahida nivel 12) salió un 28,4 % de diferencia. Encontré
que el juego usa una **tabla de curvas por nivel** y ZO una recta, y escribí la causa en un
documento. Hasta ahí bien.

Lo que hice mal fue el paso siguiente: al comprobarlo a nivel 90 me salió 12858 para Ayaka contra
13859 de ambr, y **di por hecho que GO estaba mal**. Escribí que había "una contradicción real" y
especulé con índices y off-by-one. Y después me equivoqué en la dirección contraria: llegué a
afirmar que el 15307 de Furina estaba mal.

**La causa real de tanto vaivén: dos números que se confunden.**

```
characters.json → curve_hp = 11.845476107   (el INCREMENTO)
profile.json    → ratio    = 12.845476107   (el MULTIPLICADOR)
```

Usé el incremento donde tocaba el multiplicador, y comparé cada personaje con la curva de otro.
La identidad que lo cierra:

```
curva[90] + ascensión[6]/base = 12,845540511
ratio de ambr                 = 12,845476107
```

Son el mismo número. Las dos convenciones coinciden a nivel 90 y discrepan a nivel 12, que es
justo el defecto que buscaba.

**Cómo se detectó.** Imprimiendo, para seis personajes, el valor de ambr y el de GO **en la misma
tabla**, en vez de compararlos de memoria contra un tercero.

**Regla.** Cuando dos fuentes parecen contradecirse, ponerlas en la misma tabla y con la misma
unidad antes de acusar a ninguna. Y antes de declarar que un dato "verificado" del proyecto está
mal, reproducirlo desde el archivo que lo produjo: `11.845` y `12.845` se parecen demasiado, y
tres horas de análisis salieron de ahí.

---

## 68. Di por buena una fuente equivocada y me fui a `genshin-db`

**Qué pasó.** Al buscar la tabla de curvas, la primera búsqueda devolvió `genshin-db` y
empecé a implementar con ese `curves/characters.json`. El usuario me paró: *"no en
genshin_db, busca en ambr"*. Tenía razón: **ambr es la fuente declarada del proyecto**
(`profile.json → source.name`), y el `note` de ese archivo dice literalmente que se eligió
ambr "porque da los stats base y las curvas de crecimiento directamente". Una regla ya
escrita que no leí antes de salir a buscar fuera.

**La consecuencia si no me para.** Habría metido datos de una segunda fuente en un dataset
que declara una sola, con lo que la auditoría de procedencia del proyecto deja de ser
verificable.

**Y ambr lo tenía.** `/api/v2/static/avatarCurve`, 13 KB, 100 niveles, indexado por nivel.
Los valores coinciden al decimal con los de `genshin-db` —lo cual no es casualidad, ambos
salen del datamine— pero importa cuál se usa: la fuente declarada.

**Regla.** Antes de buscar una fuente nueva, leer `source` y `note` del `profile.json` del
dataset. La respuesta suele estar ahí.

---

## 69. Implementé el plan al pie de la letra y rompía el nivel 90

**Qué pasó.** El plan decía `stat(nivel) = base * curva[nivel]`. Lo implementé, y a nivel 12
daba **1547,6902**, exacto contra GO. Un éxito aparente.

**El problema.** A nivel 90 daba **7048** donde el dataset verificado dice **10360**: un
**32 % corto**. La curva sola no basta; el juego suma la **ascensión** de la fase. Con el
plan tal cual, habría arreglado el nivel 12 y roto el 90, que es el nivel al que se optimiza.

**Cómo se detectó.** Porque la prueba se escribió para **los dos extremos**, no solo para el
que motivaba el cambio. Si hubiera probado solo el nivel 12 —el caso que estaba mal y que
por tanto "arreglé"— habría dado el trabajo por cerrado.

**Regla.** Una curva se verifica en los dos extremos **y** en el medio. Arreglar el punto
que falla no es lo mismo que no romper los demás.

---

## 70. Elegí la tabla equivocada por comparar en el nivel equivocado

**Qué pasó.** El motor tiene que decidir, por personaje, si usa la curva S4 o la S5, y el
dataset solo guarda un número (`curve_hp`). Lo deduje comparando ese número con el **último
valor de la tabla**. La tabla tiene **100 niveles** y el personaje llega a **90**: comparaba
contra el nivel 100 (`9,652`) en vez del 90 (`8,739`). Ninguna tabla coincidía y todos los
personajes caían a la recta vieja.

**Agravante.** Además comparaba contra la curva **sin** ascensión, cuando el ratio del
dataset **es** curva + ascensión (`8,739 + 4,1065 = 12,845`). Dos errores en la misma
comparación, y el síntoma era el mismo: "no encuentra tabla" y sigue con el método anterior,
sin error.

**Cómo se detectó.** La prueba "la tabla se elige por el ratio" afirmaba que había tabla y
falló diciendo que no. A partir de ahí, imprimir el cálculo a mano mostró los dos fallos.

**Regla.** Al comparar un valor contra una tabla, comprobar **en qué índice** está el valor
comparable. Un array de 100 para un dominio de 90 invita a este error.

---

## 71. `"ATK"` no está dentro de `"ATTACK"`: el ATK se cayó a la fórmula vieja en silencio

**Qué pasó.** Para no elegir la tabla de HP cuando tocaba ATK, filtraba las tablas por
`nombre.includes(stat)`. Se llamaba con `'atk'`, y el nombre real es `GROW_CURVE_ATTACK_S5`.
**`atk` no es subcadena de `attack`** —falta la C— así que el ATK no encontraba tabla y caía
a `growth`. Daba **57,35** en vez de **44,66**: un 28 % alto, **sin ningún error**.

**Por qué no se vio.** El HP sí funcionaba (su nombre y su tabla coinciden), y el HP era el
único campo que comparaba contra GO. El fallo vivía en el campo que no estaba mirando.

**Cómo se detectó.** La prueba "el ATK crece con su propia curva, no con la de HP" se escribió
como **control cruzado** justo para esto: comprobar el stat que *no* motivaba el cambio.

**Regla.** Una selección por subcadena de nombres se prueba con **todos** los casos, no con el
primero que pasa. Y todo cambio en un cálculo se verifica también en los stats vecinos: el
que no se está mirando es donde se esconde el fallo.

---

## 72. Escribí en la documentación que una función no se usaba, sin buscarla

**Qué pasó.** `docs/contraste-plan-dano.md` decía: *"`projectProfile` no está en el camino de
la app, solo en mis mediciones"*. Lo escribí sin hacer una búsqueda, y lo heredé como cierto
en cada sesión posterior.

**La realidad.** Lo usan **tres pantallas**: `ImportPanel.tsx:238`, `useSetLevel.ts:48` y
`LevelHistoryPanel.tsx:55,137,149`. Es decir, justo la función que el usuario ve al importar,
al subir de nivel y en el historial.

**Por qué importa.** Si hubiera sido cierto, arreglar la curva habría sido un ejercicio
teórico. Al ser falso, este bloque cambia lo que ve el usuario en tres sitios. Y la nota
habría seguido ahí, desactivando la prioridad de la curva, indefinidamente.

**Regla.** Una afirmación sobre el código se escribe **después** de buscarla, no antes. Y una
frase de "esto no se usa" en la documentación es una aserción fuerte: merece un `grep` y el
número de línea.

---

## 73. Escribi un derivado que nadie consumia y lo di por hecho

**Que paso.** La plantilla declaraba `enemyDefMult` desde hacia tiempo, con su nombre, su
formula y su sitio entre los derivados. La formule de golpe, sin embargo, no lo usaba:

```
stat * critMult * (1 + bono/100) * multiplicador        <- sin defensa ni resistencia
```

`enemyDefMult` aparecia **una sola vez en toda la plantilla**: en su propia definicion. Las
11 reacciones si lo usaban; los golpes de personaje, ninguno.

**Por que no se vio.** El numero seguia siendo plausible —un 12 % alto— y las pruebas
comprobaban la *forma* del derivado, no que alguien lo consumiera. Un derivado bien escrito
y bien probado que no entra en ninguna formula es un derivado que no existe.

**Como se detecto.** Ejecutando GO en el navegador y leyendo su desglose, que lista los
factores uno a uno.

**Regla.** Un derivado se comprueba **consumiendolo**, no definiendolo: la prueba tiene que
afirmar que la formula final lo contiene.

---

## 74. Un `default` de contexto que parecia un dato y era una hipotesis

**Que paso.** `char_level` se declaraba con `default: 90` y **nada lo rellenaba**. El nivel
real vive en `profile.base[levelKey]`; el motor no tiene un dato llamado asi.

Consecuencia: **todo se calculaba como si el personaje fuera nivel 90**. Eula a nivel 80
usaba 90, y un personaje a nivel 1 tambien. El factor de defensa salia 0,4872 en vez de
0,4737: un 2,7 % de desvio en todos los personajes, sin ningun error.

**Como se detecto.** El panel de GO dice "Char. Level 12" y el fixture es nivel 12. Si ZO
hubiera usado 90, el numero no habria cuadrado ni de lejos.

**Regla.** Un `default` en el contexto es una hipotesis sobre el dato, no el dato. Cuando
el valor existe en el perfil, hay que inyectarlo; el `default` solo debe cubrir lo que
nadie declaro.

---

## 75. Mi propia medicion estaba mal planteada dos veces

**Que paso.** Para cerrar la Fase 8 intente comparar el `normal_0 = 88,86` del fixture de GO
con el `GOOD_solicitado.json`. **No eran comparables**: el fixture es Nahida nivel 12 con
una Tulaytullah R2, y el GOOD la tiene a nivel 90 con Solar Pearl. Dos diferencias, no una.

Antes de eso, mi primer test de la formula paso por tres formas equivocadas de invocar al
motor (`compileFormula` no se exporta en el indice, los `exports` del paquete bloquean rutas
internas, `solve()` devuelve `score` y no `objetivos`).

**Regla.** Antes de comparar dos numeros, comprobar que miden **lo mismo con la misma
configuracion**. Y para probar el motor, llamar al motor: cada intento de reimplementar o
de adivinar su API costo una vuelta.

---

## 76. Derive la fase de ascension del nivel, y no se deriva

**Que paso.** Para calcular un stat usaba `faseDeNivel(nivel)`: nivel 80 -> fase 5. Un
personaje puede estar a nivel 80 **y ascendido a 90** (fase 6). El dato real esta en
`base.ascension`, y lo trae el GOOD.

Medido contra GO, Eula nivel 80: Char. ATK 301.76 (fase 5) frente a 317.98 (fase 6). Con los
multiplicadores del equipo, **48 % de error en el ATK total**.

**Por que no se vio antes.** A nivel 90 la derivacion acierta por casualidad (el 90 es el
ultimo corte), y todas las comprobaciones anteriores eran a nivel 90 o a nivel 1 con ascension
0. El defecto vivia justo en el tramo intermedio.

**Como se detecto.** Comparando `Char. ATK` del panel de GO con el del motor: 317.98 contra
301.76. La diferencia, 16.22, es exactamente `base1 * (asc6 - asc5)`.

**Regla.** La fase de ascension es un DATO, no una funcion del nivel. Un juego puede
perfectamente permitir subir a 80 sin ascender; derivarlo es adivinar.

---

## 77. La hidratacion dejaba que el catalogo pisara la ficha del jugador

**Que paso.** `hidratarPerfiles` hacia `{...perfil, ...dataset}`, asi que el catalogo ganaba.
El dataset publica a TODOS los personajes a nivel 1, ascension 0, C0 y talentos 1 (es un
catalogo), y eso sobreescribia la ficha real: ascension 6 -> 0, talentos 8 -> 1.

Encadenado con el error 76, el resultado fue un ATK base de 301.76 y un multiplicador de
talento del 89.7 % en vez del 153.4 %.

**Regla.** Cuando dos fuentes describen al mismo objeto, hay que decir **campo por campo**
cual manda. "El dataset gana" y "el perfil gana" son ambos incorrectos: aqui el catalogo manda
en los stats base y las curvas, y el jugador manda en nivel, ascension, constelacion y
talentos.

---

## 78. Cambie el orden de la cadena y rompi lo que ya funcionaba

**Que paso.** Al escribir la ficha del jugador en el perfil ANTES de hidratar, el perfil
quedaba ya a nivel 80 y `projectProfile` lo rechazaba: *"Elige un nivel superior al actual"*.
El HP y la DEF cayeron a los valores de nivel 1 (5152 y 58) y el dano bajo a 2091.

Lo peor: **el error no era visible como error**. El golpe salia 2091 en vez de 3575, un numero
plausible, y solo se detecto porque habia un valor de referencia con el que comparar.

**Regla.** `projectProfile` SUBE de nivel y rechaza el mismo. El nivel del jugador no puede
estar escrito antes de proyectar; lo que si se escribe antes es todo lo que NO depende del
nivel (ascension, talentos, constelacion).

---

## 79. Declare una deuda que no existia, por comparar la variable equivocada

**Que paso.** Reporte un **3,78 % de diferencia en HP** contra GO (16418,87 frente a 17064) y
lo anote como deuda sin explicar. El defecto no existia: compare `finalStats.hp`, que es la
suma de las aportaciones **planas** (`base 12295,87 + 4123 = 16418,87`), contra el "Total HP"
de GO, que incluye los porcentuales.

La cuenta correcta ya la daba el motor:

```
totalHp = 12295,87 * (1 + 5,3/100) + 4123 = 17070,55        GO: 17064   ->  0,038 %
```

**Como se detecto.** El usuario paso el desglose de GO, que dice literalmente de que se
compone: `Total HP = Char. HP * (100% + Art. HP 5.3%) + Art. HP 4123`. Con los tres sumandos
delante, se ve el termino que faltaba.

**Por que es grave aunque el numero fuera pequeno.** Lo declare como deuda del PRODUCTO
cuando era un error de mi medicion. Una deuda falsa cuesta igual que un defecto: alguien la
investiga, no la encuentra y deja de fiarse del resto del documento.

**Regla.** En esta plantilla, `finalStats` **no es el total de nada**: es la suma de las
aportaciones planas por stat. Los totales son los derivados (`totalHp`, `totalAtk`,
`totalDef`), que es lo que el panel de GO muestra. Antes de reportar una diferencia, comprobar
que las dos cifras son de la misma familia.

---

## 80. Escribí el shred de RES en la app y salió `NaN`

**Qué pasó.** Puse el RES shred del personaje en `withHitObjectives`, como valor del contexto
que se pasa al motor. La plantilla lo declaraba, la fórmula lo restaba... y `ctx_char_res_shred`
llegaba **`NaN`**, con el golpe entero a `undefined`.

**La causa.** El motor no recibe el contexto que construye la app: **solo indexa las claves
declaradas en `template.context.values`** (`optimizer.ts:302`) y las rellena con el valor pedido
o su `default`. Un valor escrito después de ese bucle no existe para el compilador de fórmulas.

**El arreglo.** Que lo resuelva el motor desde `declaradas`, igual que `char_level` desde el
perfil. Así hay una sola fuente y la app no puede discrepar.

**Regla.** El contexto tiene dos partes, y no son intercambiables: lo que el jugador elige
(`request.context`) y lo que se deriva del perfil. Si un valor se calcula, va al motor; si se
elige, va a la petición. Mezclarlos da `NaN` silencioso, porque `ctx_<x>` de una clave no
declarada no falla, devuelve indeterminado.

---

## 81. Mi aserto de la mutación estaba mal, no el código

**Qué pasó.** Afirmé que el 4-piece de Tenacity (+20 % ATK) subía el daño de Zhongli un
**11,5 %**. La prueba falló con **1,052**.

**Quién tenía razón.** El código. El ATK **sí** sube un 11,5 % (1417,17 → 1580,36), pero el
**daño solo un 5,2 %**: el término plano de la A4 (568,86) **no depende del ATK**, así que se
queda igual y diluye el efecto relativo.

**Cómo lo detecté.** La prueba falló con el número exacto, lo reproduje a mano y vi que mi
1,115 salía de dividir el ATK consigo mismo, no el daño.

**Regla.** Cuando una prueba falla contra un número que creía correcto, lo primero es
recalcular el número, no tocar el código. Un aserto es una hipótesis más.

---

## 82. Declaré uno de los tres porcentajes y marqué como «sin verificar» uno que lo estaba

**Qué pasó.** La A4 de Zhongli dice, en un solo párrafo, **tres** magnitudes distintas:

```
Ataque Normal/Cargado/Descendente .... 1.39 % de la Vida Max
resonancia y mantener pulsado ........ 1.90 % de la Vida Max
Lluvia estelar (definitiva) .......... 33 %   de la Vida Max
```

Declaré **solo la primera**. Y la segunda la anoté como «no verificada», cuando la captura de
GO la mostraba en su lista: `Ele. Skill DMG Increase 777.57`. La tercera no la vi.

**El impacto.** De los tres efectos, el que faltaba era **el más grande de todos**: el 33 % del
HP máximo para la definitiva. Con solo el 1,39 % declarado, el daño de skill y definitiva salía
alrededor de un 30 % corto.

**Cómo se detectó.** Al ir a «arreglar» el 1,9 % pendiente: en vez de declararlo, lo comprobé
contra el número de GO. `40925 * 0.019 = 777.57`. Cuadraba exacto, así que la etiqueta «sin
verificar» era falsa. Y al buscar el resto del texto apareció el 33 %.

**Regla.** Al leer una pasiva, **contar cuántas magnitudes distintas declara** antes de
transcribir ninguna. Un párrafo con tres porcentajes no es un efecto: son tres. Y una etiqueta
de «sin verificar» es una afirmación fuerte — si el dato está delante, es peor que no ponerla,
porque desactiva la comprobación.

---

## 83. El auditor marcaba mis tipos nuevos como ids mal escritos

**Qué pasó.** Tras añadir `flatDamage` y `resShred`, el auditor reportó cuatro veces
`Zhongli.a4:undefined`. Lo leí como un id mal escrito — el formato del mensaje lo sugiere — y
fui a buscarlo en la plantilla, donde no había nada malo.

**La causa.** El auditor validaba **todo** efecto como si tuviera `statId`. Los tipos nuevos no
lo tienen: `flatDamage` cuelga de `hpScalePct` y `resShred` de `resShredPct`. Y en
`declaradas.ts` pasaba lo mismo: `resShred` caía en la rama de `stat`.

**Y un síntoma encadenado.** Al arreglar `map.curves` añadí `source`/`path`/`minLevel`, y el
auditor pasó a quejarse de que el extractor no los lee. **Tenía razón:** esa tabla se emite
aparte y se lee de `map.characters.curves`. Cambié un fallo por tres, y el segundo era *más
ruidoso* que el primero.

**Regla.** Cuando una herramienta de validación crece con el esquema, la herramienta también
hay que extenderla. Y un mensaje como `algo:undefined` no dice "el valor es undefined": dice
"el validador no conoce esta forma". Antes de buscar el dato, mirar si el que lo busca sabe
qué está mirando.

**Estado final:** auditor **sin fallos, 52 comprobaciones**.

---

## 84. El instrumento de medición medía otra cosa que la app

**Qué pasó.** `tools/compare-go-batch.mjs` daba **Eula 3018,00** mientras el spec de
paridad daba **3574,80**: un **18 %** entre dos formas de medir el mismo producto. El
state publicaba el número del spec, así que el script contradecía al documento y
cualquiera que lo corriera veía otra cifra.

**La causa.** El script proyectaba el perfil **del catálogo** (`ascension: 0`) en vez de la
ficha del jugador. `projectProfile` lee `base.ascension` para sumar la constante de
ascensión, así que Eula a nivel 80 salía con 208,65 de ATK base en vez de 317,98:
**34,38 % abajo**, sin ningún error.

Y encima `tools/go-panel.json` tenía **los diez personajes vacíos** (`"Eula": {}`), así que
el script no podía comparar nada. Dos averías en el mismo instrumento.

**Cómo se detectó.** Corriendo el script, que llevaba sin ejecutarse desde que se escribió.
El state decía 3574,80; el script decía 3018. La contradicción saltó sola al ponerlos
delante.

**Regla.** Un script de comparación es parte del producto, no un accesorio: se corre al
cerrar el bloque, igual que el typecheck. Y su número tiene que coincidir con el del test
que verifica lo mismo — si divergen, uno de los dos miente, y el que se ejecutó menos
veces suele ser el que miente.

**Cómo queda.** Un test (`comparacion-sincronizada.spec.ts`) lanza el script real y exige
que reproduzca el número que el spec ya verifica contra GO. Verificado por mutación:
proyectando el perfil crudo, el test sale rojo con 3018 vs 3575,7.

---

## 85. `evaluar` daba el contexto al objetivo y no a las variables

**Qué pasó.** Zhongli salía con daño **1145,26** (correcto) y `totalAtk` **1417,16** (sin
el +20 % del 4-piece de Tenacity). El golpe se había calculado **con otro contexto** que
las estadísticas que se mostraban al lado.

**La causa.** `evaluar` llamaba así:

```ts
solve({ ..., context: extra.context })                        // sí lo recibe
explainBuild(tpl, profileId, id, primera.finalStats, skills)  // no lo recibe
```

`explainBuild` **ya aceptaba** un `context` como sexto parámetro, y su propio comentario
explica por qué: *"sin esto el diagrama explica el número con los valores por defecto
aunque la búsqueda usara otros"*. El parámetro existía y nadie se lo pasaba.

Medido: con `tenacityBuff: 1`, `cond_tenacityBuff` valía **0**.

**Cómo se detectó.** Al intentar que el script de comparación reprodujera el ATK de GO:
el script daba 10,34 % abajo y el sospechoso no era la fórmula, sino que el condicional no
llegaba.

**Regla.** Cuando una función del motor tiene un parámetro que explica su propio propósito
en un comentario, hay que comprobar **quién se lo pasa**. Un parámetro opcional que nadie
usa es una capacidad declarada y no implementada, como el `noElement` del error 38.

**Deuda que destapó.** `finalStats` sigue siendo el mismo objeto en las dos ramas, así que
el reparto de qué se calcula con contexto y qué sin él merece revisarse entero.

---

## 86. Escribí un clasificador que acertaba de boquilla

**Qué pasó.** El primer `tools/sets-from-dataset.mjs`, que reparte los 55 sets sin 4pc en
cubetas, devolvió dos cubetas con **CERO** (`estatica` y `golpe`). Pero en la lista apareció
"Noblesse Oblige 4pc" clasificado como `mecanica`, cuando su texto dice *"increases all party
members' ATK by 20%"*: es un bono de equipo, no una mecánica.

**Por qué es el error 54 otra vez.** Un clasificador sobre prosa que acierta la mayoría deja el
resto en silencio. Y peor: yo lo iba a usar para decidir el alcance real de la fase ("41 se
pueden sin motor"), que es exactamente el número que iba a darte.

**Cómo se detectó.** Por los dos ceros. Un reparto de 55 sets sin un solo set estático es
imposible por dominio: `atk_`+18 y `hp_`+20 son la mitad del catálogo.

**Corregido.** Reescrito con dos cambios de diseño:
1. `revisar` es una cubeta propia, no un cajón que se llama `mecanica`. "No reconocido" no se
   disfraza de diagnóstico.
2. Cada cubeta se decide por el patrón **y** por lo que el texto dice que afecta (aliado vs
   portador), no solo por números.

Resultado: 41 declarables / 6 con mecánica / 8 por leer, y los tres casos que motivaron el
cambio caen donde deben.

**Regla.** Un clasificador se juzga por las entradas que deja **sin clasificar**, no por las que
acierta. Si un reparto por cubetas devuelve un cero donde el dominio dice que no puede haberlo,
el clasificador está mal, no el dato.

---

## 87. Di dos veces por muerta una suite que estaba compilando

**Qué pasó.** Lancé `npx playwright test` en segundo plano con `| tail -40`. El pipe bufferiza
todo hasta el final, así que el log quedaba en **0 bytes**. A los 20 minutos supuse que estaba
colgada, la maté, y la relancé. Al ejecutarla en primer plano: **27 pasan en 2 minutos**, después
de una compilación de Nx que es lo que tardaba.

**Cómo se detectó.** Redirigiendo a un archivo en vez de a un pipe y leyendo al terminar.

**Regla.** Un proceso en segundo plano se redirige a un **archivo**, no a un pipe: con un pipe no
hay forma de ver el progreso, y la ausencia de salida se confunde con un cuelgue. Y antes de
declarar algo colgado, mirar si el proceso hijo está trabajando (aquí: el servidor de preview
compilando) en vez de solo el reloj.

---

## 88. Un clasificador que saca un dato de daño a la cubeta de "no daño"

**Qué pasó.** Para medir cuántas pasivas de personaje se pueden declarar escribí
`tools/passives-inventory.mjs`, que reparte las 370 pasivas del codex por palabras clave. La
primera versión dio **122 "no daño"** y **44 "estáticas"**, y esas cifras iban a decidir el alcance
de la fase.

Eran falsas. El reparto miraba el párrafo entero con una lista de exclusión (`stamina`, `sprint`,
`cooking`…) y dejaba ganar esa señal sobre cualquier otra. La pasiva `Kanten Senmyou Blessing` de
**Ayaka da 18 % de Cryo DMG** y caía en "no daño" porque el mismo párrafo dice *"Restores 10
Stamina"*. Lo mismo `Pounding Surprise` (Klee), `Pupillary Variance` (Kirara) y `There Shall Be a
Plea for Justice` (Wriothesley).

**Cómo se detectó.** Con el **control inverso** que el propio error 57 exige: recorrer lo aceptado
buscando textos que deberían estar en la otra cubeta. Salió el caso de Ayaka a la primera.

**Corregido, en dos pasadas, y la segunda también fue un fallo.** La primera (la señal positiva de
daño manda sobre la de no-daño) bajó las "no daño" de 122 a 61. Pero publicó **112 dudosas** y lo
atribuyó a que el texto no se puede clasificar: **falso otra vez**. 34 de esas 112 tenían una frase
de bonus de stat, y casi todas las demás eran **el mismo patrón con el orden de palabras
invertido** (`Max HP is increased by 6%`, `DEF is increased by 25%`). Con los dos órdenes cubiertos,
el reparto final es:

```
93 sin numeros · 81 dano condicional · 30 dano estatico · 40 bonus de stat
61 no dano · 65 pendientes de gramatica
```

Y la conclusión cambia de signo por tercera vez: las 65 no son ambiguas, son huecos de mi regex. El
dominio **sigue** sin cerrarse a mano, pero por el motivo correcto —el codex no llega al motor y no
hay gramática declarada—, no porque el texto sea ilegible. Está en `docs/personajes-hallazgos.md`.

**Tercera revisión, tercer defecto en la misma conclusión.** El documento decía "40 son un `statId`
directo". Al abrir las 40, **ninguna** lo es: 23 son bonos de equipo, 5 condicionados, 4 por cargas,
3 escalados, 2 al enemigo y 3 sin marca (y de esas 3, una es escalado que el patrón no ve). Además la
tabla de reparto no sumaba 40. El cubo describía *qué menciona el texto*, no *qué se puede declarar*,
y yo lo usé como lo segundo.

**Regla (la que faltaba).** Un cubo de "no clasificado" no es un resultado: es una pregunta
pendiente. Antes de usarlo como conclusión se mira **por qué** cayó ahí cada entrada —y si la
mayoría comparte forma, el defecto es el patrón, no el dato—. Y una cifra publicada en una
conclusión se vuelve a medir cuando la herramienta cambia: aquí el mismo fenómeno dio 122, luego
112 y luego 65. Y **toda tabla de reparto se suma antes de publicarse**: si no da el total, falta
una fila o una entrada está contada dos veces.

**Regla.** Una lista de exclusión nunca va sola: siempre con su control inverso, y la señal
positiva (lo que el texto dice que *hace*) manda sobre la negativa (lo que menciona de pasada). Un
párrafo de pasiva suele describir **dos efectos a la vez**; clasificarlo por una sola palabra
convierte un bono de daño en ruido sin que nada falle.

---

## 89. Commitear los archivos que otra sesión tenía preparados en el índice

**Qué pasó.** Con varias sesiones trabajando en el **mismo árbol** (no en worktrees separados),
hice `git add` de mis tres archivos y `git commit`. El commit se llevó **seis**: dos sesiones
paralelas habían dejado `docs/errores-cometidos.md`, `docs/personajes-hallazgos.md` y
`tools/passives-inventory.mjs` en el índice entre mi `git status` y mi `git add`. Su trabajo en
curso quedó dentro de mi commit, con mi mensaje.

**Agravante.** Ejecuté `git diff --cached --name-only` **antes** de commitear e imprimió los seis
archivos. No los leí: lo lancé para "ver qué había" y seguí adelante. Imprimir una comprobación no
es hacerla.

**Por qué duele.** El árbol compartido hace que el índice sea un recurso común, no una zona
privada. Un `git add` seguido de un `git commit` sin pathspec commitea **todo** lo que esté
preparado, sea de quien sea.

**Regla.** En un árbol compartido se commitea **por ruta**, que ignora el resto del índice:

```
git commit -- ruta/a/mi/archivo ruta/a/otro -F mensaje.txt
```

Y si se usa `git add`, la lista de `--cached` se **lee** antes del commit: si aparece un archivo
que uno no ha tocado, se para. La forma correcta de trabajar en paralelo es un worktree por
sesión; mientras se comparta el árbol, el pathspec no es opcional.

---

## 90. Un test que pasa o falla según cómo se lance

**Qué pasó.** No lo introduje yo, pero lo destapé al correr la suite desde otro sitio. Ocho specs
leían archivos del repo a partir de `process.cwd()`:

```
sets-cobertura.spec.ts:60    resolve(process.cwd(), 'docs', 'sets-no-modelados.md')
comparacion-sincronizada.ts:29  const RAIZ = resolve(process.cwd(), '..')
example-catalog.spec.ts:34    sube directorios hasta encontrar `apps/web/public/examples`
builtin-games.spec.ts:16      sube directorios hasta encontrar la semilla
```

Desde la raíz daban verde y desde `apps/web` fallaban con
`ENOENT: ...\apps\web\apps\web\public\examples`. **El mismo código, dos resultados**: eso no es
un test, es una moneda al aire. Y el comentario de `sets-cobertura` afirmaba que el cwd es la
raíz, mientras el de `comparacion-sincronizada` afirmaba que es `apps/web` — los dos escritos
como hechos, y como mucho uno podía serlo.

**Cómo se detectó.** Corriendo `npx vitest run <spec>` desde `apps/web` en vez de desde la raíz:
donde el state decía que pasaba, fallaba.

**Corregido.** La ruta la publica `vite.config.mts` en `test.env.ZENITH_REPO_ROOT`, que sí sabe
dónde está porque es el archivo de configuración. `apps/web/src/test-rutas.ts` lo expone y los
specs usan `enRepo(...)` / `juntoAlRepo(...)`.

**Regla.** Una prueba que lee un archivo del repo **no** deriva su ruta de `process.cwd()`: el cwd
depende de si se lanza desde la raíz, desde el proyecto o desde nx. La raíz se toma de la
configuración de la herramienta, que es la única que no se mueve. Y si dos comentarios del mismo
repo afirman cosas opuestas sobre el cwd, ninguno se cree: se mide.

---

## 91. Dar por hechos dos archivos que ya no estaban en disco

**Qué pasó.** Creé `tools/make-parity-fixture.mjs`, lo ejecuté y el propio script leyó de vuelta
el fixture de 12,1 KB: existía. Después de una corrida de `vitest`, el fallo fue
`ENOENT ... fixtures/good.json`. Comprobé con `Test-Path`: **no estaba, y el script tampoco**.
Seguí trabajando sobre la suposición de que el archivo seguía ahí —de hecho, ya había escrito
cuatro ediciones de specs que lo daban por bueno—.

**Por qué importa.** Un artefacto del que dependen los tests y que no está en disco no es "un
archivo que se creó": es el mismo error 30 (dar por hecho un documento sin comprobar que existe),
con una capa de herramienta encima. Y el mensaje de éxito de una herramienta no es una observación
del sistema de archivos.

**Corregido.** Se regeneró, se comprobó con `Test-Path`, se verificó la ruta que reportaba el
propio fallo (`apps\web\apps\web\...`, que delataba el cwd) y solo después se volvió a correr.
Además el fixture se **commitea**, no queda como archivo suelto.

**Regla.** Un archivo que un test necesita se comprueba **con una lectura**, no con el mensaje de
la herramienta que lo escribió, y se versiona en el mismo commit. Si aparece un `ENOENT` de una
ruta que yo creé, la primera pregunta no es "¿por qué no lo encuentra?" sino "¿está ahí?".

---

## 92. Tres cifras publicadas que no cuadraban con sus partes

**Qué pasó.** En `docs/constelaciones-diff.md` (commit `a72e865`) publiqué tres afirmaciones falsas
en el mismo documento:

1. "**267 + 123** no son efectos declarables". Las cubetas eran 267 talento, 93 sin número, 77
   energía y 123 de utilidad: los no candidatos son **560**, no 390. Dos cubetas se quedaron fuera
   de la suma y el total publicado no cuadraba con **816**.
2. "La única lectura de `abilities` en el motor es para `flatDamage` (`declaradas-stats.spec.ts:116`)".
   **`libs/core-engine` no tiene una sola referencia a `abilities`** en producción: el filtro está
   en `apps/web/.../hit-objectives.ts:277-278` y cubre `flatDamage` **y** `dmgBonus`. El spec que
   cité pasa el campo, no prueba que lo lea nadie.
3. "**267** son `+3 niveles de talento`". Varka C3/C5 lo dicen con otra redacción
   ("Increases Elemental Skill X Level by 3") y la regex no las ve: son **269**. Y Aloy C3/C5 no
   son un efecto, son el marcador de un personaje sin constelación.

**Cómo se detectó.** Revisando el propio documento con comandos, no leyéndolo: contar C3/C5 fuera
de la regex, buscar `abilities` en `libs/core-engine`, y comparar el conjunto de personajes de
`characters.json` con el de `constellations.json` (los 2 que faltan son Manekin y Manekina).

**Regla.** Una cifra que se publica con partes tiene que **sumar**: si el total es 816 y las cubetas
son 267/93/77/123/256, la resta se escribe y se comprueba. Y "X se lee en Y" se demuestra con el
archivo que lo lee, no con un test que pasa el campo: un spec que no falla al quitar la lectura no
prueba la lectura.

---

## 93. Clasificador de texto: dos numeros al mismo stat, y un escalado tomado por bono plano

Sesion 5 (armas). Los tres fallos estan en `tools/weapon-effects-coverage.mjs` y
`tools/weapon-label-map.json`.

**Que paso.**

1. **Dos numeros de la misma frase caian en el mismo stat.** El mapa se aplicaba a la clausula
   entera, asi que *«Increases CRIT Rate by 8 % and increases Normal ATK SPD by 12 %»* mapeaba los
   **dos** a `critRate_`: un +8 % de critico y un +12 % de velocidad convertidos en +12 % de
   critico. Se vio al imprimir las asignaciones (`--mapped`), no por el porcentaje agregado, que
   seguia pareciendo razonable.

2. **Un escalado tomado por bono plano.** *«increases Charged Attack DMG by 160 % of Elemental
   Mastery»* y *«gains 52 % of their Elemental Mastery as bonus ATK»* entraban como `dmg_charged_:
   160` y `atk_: 52`. No son bonos: son funciones de otro stat. Es el peor modo de fallo del
   proyecto, un numero plausible y equivocado, y estaba a punto de quedar en el mapa.

3. **Una cifra publicada que no sumaba.** `docs/armas-cobertura.md` (commit `ab4dec9`) decia
   «251 evaluados» en la tabla del mapa, tomando el contador de **otra** seccion; el total real es
   **449** (208 + 220 + 21). Es el error 46 otra vez, y esta vez salio commiteado.

**Como se detecto.** Los dos primeros, leyendo la salida literal de `--mapped` antes de commitear.
El tercero, releyendo el documento con la intencion de anotar el avance, no al escribirlo.

**Corregido.** El mapa usa una **ventana local** alrededor del numero (con la palabra clave tambien
detras: «40 % chance»), los efectos con `% of HP/ATK/EM/DEF` tienen su propia regla de descarte, y
el recuento corregido va en `cadd828`.

**Regla.** Un clasificador de texto se valida **imprimiendo sus asignaciones una por una**, nunca
por el porcentaje de acierto: el agregado esconde el caso cruzado. Y cualquier efecto que diga
«X % de HP/ATK/EM/DEF» es una escala, no un bono: si se suma como plano, el resultado es creible y
falso, que es peor que un cero.

---

## 94. Copiar el mapeo de iconos de sets desde GO

Sesion 2026-12-19. Evidencia: `a2e4192` relleno `template.assets.artifacts` para los 19 sets que
faltaban leyendo `genshin-optimizer/libs/gi/assets/src/gen/artifacts/<Set>/index.ts`; revertido en
`887dc03` y regenerado con `tools/gen-assets.mjs` (Enka API-docs, 677/677 iconos verificados).
El usuario lo rechazo en cuanto lo vio: "no es correcto sacar la informacion de GO... todo debe
sacarse de una fuente como ambr".

**Regla.** GO se usa como referencia de comportamiento/contraste, no como fuente de datos. Un
mapeo de datos (iconos, tablas, valores) se saca de la fuente primaria (ambr/Enka/dataset) o se
declara bloqueado; nunca de otro optimizador aunque el resultado coincida (Enka dio los mismos
`UI_RelicIcon_15043_*`, pero por la fuente correcta).

---

## 95. Medir cobertura de 4pc sobre sets que no tienen 4pc

Sesion 2026-12-19. Evidencia: `docs/sets-no-modelados.md`/`sets-cobertura.spec.ts` reportaban
59/63 (94 %) contando los 4 Prayers, que en `artifacts.json` tienen `bonuses.four` vacio (son sets
de una pieza). Corregido en `84219b6`: el denominador son los entries con `bonuses.four` no vacio
(59/59 = 100 %). El usuario lo corrigio en seco: "si esos no tiene set de 4 entonces no es 59/63,
es 59/59".

**Regla.** Una cobertura se mide sobre las entidades que **pueden** tener lo que se cuenta, no
sobre el total de filas del dataset. Lo que el juego no define se declara fuera de la cobertura,
no como deuda. Lo mismo aplica a "declarado" vs "funcionando": tener un tier vacio no es modelar.

---

## 96. Decenas de sets con `tier.context` multiplicaban las particiones del solver

Sesion 2026-12-19. Evidencia: tras modelar ~40 sets condicionales, las specs de paridad
(`eula`/`zhongli`/`alhaitham`) y `sets-condicionales` excedian el timeout (300 s) y el test
`set-context-validate.spec.ts` fallo al cambiar `partitionBySets`. Causa: `partitionBySets`
creaba un eje por cada set del template con contexto, aunque no hubiera piezas de ese set en el
inventario, multiplicando busquedas identicas. Corregido en `44b64da` filtrando a sets con piezas
en `req.items`; sets-condicionales+hit-objectives pasaron a 40 tests en 18 s. Fixture del spec
actualizado para incluir piezas de ambos sets.

**Regla.** Antes de declarar un condicional de set (`tier.context`), medir el coste de particiones
con el pool real: un set ausente del inventario no debe añadir una particion. Cuando una suite
empeora tras un cambio de plantilla, mirar el numero de particiones antes de culpar a Vitest.

---

## 97. `Cards` y `Compact` se veian iguales por un breakpoint en px asumido

Sesion 2026-12-19. Evidencia: captura del usuario con el selector Cards/Compact sin diferencia;
`InventoryPage.tsx` usaba `min-[1400px]` pero con escalado de Windows el viewport CSS era ~1280 px,
asi que ambas caian en `grid-cols-2`. Corregido en `795b5ab`: 3 cols Cards / 4 cols Compact desde
1080 px.

**Regla.** Un breakpoint responsive se comprueba con el ancho CSS real (no el de la pantalla
fisica) o con un layout que se distinga por número de columnas fijo; no asumir que un portatil
escalado alcanza 1400 px.

---

## 98. Decir "~100 objetivos" sin contar los del template

Sesion 2026-12-19. Evidencia: en las explicaciones de rendimiento se citaba que Genshin tiene
~100 objetivos; el probe real (`_perf-probe.spec.ts`, ya borrado) imprimio **22 objetivos / 23
derivados** en la plantilla, y `evaluateObjectives` filtraba a 14. La cifra inflada justificaba
un "7x" que no era el real y ocultaba que `solve` por objetivo ya costaba 67-175 ms.

**Regla.** Toda cifra que salga en una explicacion se mide primero en el archivo/herramienta
actual (`node -e` sobre el JSON o el probe) y se cita el numero medido; no se hereda una
estimacion de memoria.

---

## 99. Diagnosticar "spec colgada" a partir de un timeout de suite

Sesion 2026-12-19. Evidencia: `nx run @zenith/web:test` excedio 600 s y se anuncio "hay una spec
colgada"; el biseado por carpetas (`components/ui..lib`, `editor`, `teams`, `features/optimizer`)
paso todo con 78+78 archivos/573+603 tests y `features/optimizer` 425 tests en 405 s. No habia
spec colgada: la suite suma ~13-15 min por los solves de paridad. Los shards en primer plano
(`vitest run --shard=1/2` y `2/2`) terminaron verdes en 2-4 min cada uno (shard 2 solo con el
aviso de infra `Timeout calling "onTaskUpdate"`).

**Regla.** Un timeout de proceso no demuestra un test colgado. Antes de decirlo: correr por
carpetas con timeout corto o por shards; si tarda, usar mas timeout/sharding, no mas workers.
La solucion practica del repo es `--shard=1/2` + `--shard=2/2`.

---

## 100. `useEquipment.save` pisaba su propio estado optimista al releer

Sesion 2026-12-19. Evidencia: `OptimizerPage.spec.tsx` ("equipa una build por ranura") y
`CharacterSheetPage.spec.tsx` ("elegir una pieza en una ranura") fallaron: tras guardar el
equipo, el worker recibia `{}` y la fila seguia mostrando el boton Equip. Causa: `save()` hacia
`setState` optimista, `notifyEquipmentChanged()` incrementaba la revision y el `useEffect`
releia del repositorio; con un repo que aun no refleja la escritura (mock/lento) esa lectura
pisaba el estado nuevo. Corregido en `287d1ad` (`selfRevision` consume la revision propia).

**Regla.** Una escritura propia no debe dispararse a si misma una relectura destructiva: el
estado optimista se conserva hasta que otro origen notifique; el efecto de revision solo aplica
a notificaciones ajenas.

---
