# Errores cometidos y cómo evitarlos

Registro de fallos **reales** cometidos durante el desarrollo, con el mecanismo que los dejó
pasar. No es una lista de buenas prácticas genéricas: cada entrada ocurrió en este repositorio y
costó tiempo o credibilidad.

Regla: una entrada solo entra aquí si se puede señalar el archivo, el commit o el comando que la
demuestra. Si no hay evidencia, no es un error documentado, es una impresión.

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
