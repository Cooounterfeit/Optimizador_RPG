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
