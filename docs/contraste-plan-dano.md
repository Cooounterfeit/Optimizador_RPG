# Contraste plan ↔ ejecución: daño completo como GO

**Qué es este documento:** el registro de qué se planeó, qué se hizo de verdad y qué se
encontró por el camino. Se escribe al cerrar cada fase. Donde el plan y la realidad
difieren, **manda la medición**, y la diferencia se anota aquí en vez de disimularse.

- **Plan:** `~/.commandcode/plans/dano-completo-como-go.md`
- **Última fase cerrada:** 2 (stat de escalado)
- **Empezó:** 2026-12-04

---

## Auditoría de los 17 objetivos (2026-12-08)

Revisión de las constantes de reacción contra el juego. Dos defectos, los dos del mismo tipo:
**usar la constante de una familia de reacción en otra**.

| Objetivo | Familia | Constante que usa | Veredicto |
|---|---|---|---|
| `reaction_overloaded` | transformativa | 2.78 / 1400 | correcto |
| `reaction_superconduct` | transformativa | 2.78 / 1400 | correcto |
| `reaction_electrocharged` | transformativa | 2.78 / 1400 | correcto |
| `reaction_shattered` | transformativa | 2.78 / 1400 | correcto |
| `reaction_swirl` | transformativa | 2.78 / 1400 | correcto |
| `reaction_burning` | transformativa | 2.78 / 1400 | correcto |
| `reaction_bloom` | transformativa | 2.78 / 1400 | correcto |
| `reaction_burgeon` | transformativa | 2.78 / 1400 | correcto |
| `reaction_hyperbloom` | transformativa | 2.78 / 1400 | correcto |
| `reaction_aggravate` | **catalítica** | usaba 2.78 / 1400 | **corregido → `catalyzeBonus` (5 / 1200)** |
| `reaction_spread` | **catalítica** | usaba 2.78 / 1400 | **corregido → `catalyzeBonus`** |
| `dpsReaction` | **amplificadora** | usaba `reactionMult` | **corregido → `reactionBonus`** |
| `reactionMult` | transformativa | 2.78 / 1400 | correcto, pero **no era el que tocaba** en `dpsReaction` |
| `reactionFactor` | factor 1,5 / 2 | — | correcto |
| `reactionBonus` | amplificadora | factor × curva | correcto; ahora sí se usa |
| `transReactionDamage` | transformativa genérica | 2.78 / 1400 | correcto |
| `dps`, `hitPhysical`, `maxHp/Atk/Def` | — | — | no son reacciones |

**Error medido antes de corregir:** Aggravate 28,1 % corto con EM 400 (−34 % con EM 1000); el
selector de Melt/Vaporize no cambiaba el número.

**Cómo se detectó:** clasificar cada objetivo por familia de reacción y comprobar que la
constante de la fórmula es la de SU familia. El mismo patrón que destapó el error de los sets
con `allDmg_` en vez de `dmg_burst_`.

**Lo que esta auditoría NO verifica:** que los multiplicadores base (2, 0,5, 1,2, 1,5, 0,6,
0,25, 3, 1,15, 1,25) sean los oficiales del juego. Se heredaron del fixture y no se han
contrastado uno a uno contra una fuente primaria. **Declarado como no verificado**, no como
correcto.

---

## Resumen del avance

| Fase | Plan | Estado | Diferencia con lo planeado |
|---|---|---|---|
| 1 | Multiplicadores de talento como variables | **cerrada** | El mecanismo ya existía y estaba probado: solo hubo que alimentarlo |
| 2 | Stat de escalado | **cerrada** | La lista a mano que preveía **no hizo falta**: el texto del dataset acierta |
| 3 | Un objetivo por golpe, generado | **cerrada** | Se generaban 2.946 objetivos; el clasificador bajó a **1.798 golpes** reales |
| 4 | Infusión y variantes | **cerrada** | Apareció un defecto mayor: el bono se elegía por el elemento del **personaje**, no del **golpe** |
| 5 | Pasivas | **cerrada (mecanismo)** | El dato no existe más que en prosa: se declara, y la cobertura es **0 de 131** (curaduría pendiente) |
| 6 | Constelaciones | **cerrada (mecanismo)** | Mismo formato que las pasivas; mismo estado de cobertura |
| 7 | UI del selector | **cerrada** | Agrupado por habilidad con `optgroup`; por id, sin campo nuevo |
| 8 | Verificación contra GO | **medida** | Referencia real obtenida del repo de GO. Aparece un defecto: ZO solo es correcto a nivel 90 |

---

## Fase 1 — Multiplicadores de talento como variables

### Lo que decía el plan

Crear un bloque `talentVars` en la plantilla y materializar un contexto por parámetro
en hidratación. Se preveía escribir el mecanismo.

### Lo que había de verdad

El mecanismo **ya existía y tenía 8 tests**:

| Pieza | Dónde | Estado previo |
|---|---|---|
| `from` en un contexto | `context.ts:38-46` | hecho |
| Resolución por nivel | `optimizer.ts:265-289` | hecho |
| Desfase 1-based cubierto | `talent-context.spec.ts` | probado |
| UI pasando `talentValues` | `OptimizerPage.tsx:127-130` | hecho |

El plan sobreestimó el trabajo del motor. Lo que faltaba era **el generador**.

### Lo que se hizo

| Archivo | Qué |
|---|---|
| `libs/datasets/src/lib/talent-vars.ts` (nuevo) | `talentVarsOf`, `talentContextValues` |
| `libs/datasets/src/lib/talent-vars.spec.ts` (nuevo) | 11 tests |
| `game-template.ts` | `TalentVarsSchema` + campo `talentVars` |
| `OptimizerWorkspaceProvider.tsx` | carga el dataset y expone `talentVarsOfProfile` |
| `hit-objectives.ts` (nuevo) | objetivo por golpe, con `scope` |
| `hit-damage.spec.ts` (nuevo, motor real) | 4 tests de extremo a extremo |

### Medición

```
perfiles: 131/131 con variables
golpes:   2.946  (22,5 por personaje)
máximo:   Varka 39 · Raiden 36 · Tartaglia 36
mínimo:   Ningguang 13
```

Prueba con el motor real, Ayaka `4-Hit DMG`:

```
totalAtk 399,069436946 × critMult 1,0442 × (1 + 0/100) × 0,447661 = 186,54405699868389
```

`0,447661` es el nivel 10 de `4-Hit DMG` en `talents.json`. Cuadra al decimal.

### Tres fallos que solo aparecieron midiendo

1. **`atk` en el motor es la suma de piezas, no el total.** El perfil se lee como
   `base_atk`. El primer test daba 0 y la fórmula era mía la que estaba mal.
2. **El dataset da los stats a nivel 1.** Sin `projectProfile`, el perfil no cumple el
   `requires` de ninguna pieza y la búsqueda devuelve **0 builds**. Diagnosticado con
   `posible: 0`, no con una suposición.
3. **La plantilla declara ranura `weapon` y el seed no trae armas.** Un inventario
   incompleto no falla: devuelve cero. Se resolvió añadiendo un arma al inventario de
   prueba.

**Regla que sale de esto:** cuando el motor devuelve 0 builds, el problema suele estar
en el inventario o en el perfil, no en la fórmula.

---

## Fase 2 — Stat de escalado

### Lo que decía el plan

El dato no existe en el dataset; preveía una lista explícita en `stat-scaling.json`, con
el texto como pista y ATK por defecto. Daba por hecho que **habría que escribir la lista a
mano para los personajes que escalan fuera de ATK**.

### Lo que se encontró

El texto del dataset **acierta solo**. Sobre 2.946 golpes:

| Stat | Golpes | % |
|---|---|---|
| ATK | 2.804 | 95,2 % |
| HP | 60 | 2,0 % |
| DEF | 41 | 1,4 % |
| EM | 41 | 1,4 % |

**31 perfiles** con algún golpe fuera de ATK, y la lista es la correcta: Hu Tao, Yelan,
Neuvillette, Furina, Kokomi, Nilou (HP); Noelle, Albedo, Chiori, Xilonen, YunJin (DEF);
Nahida, Alhaitham, Sethos (EM).

**La lista a mano no hizo falta.** El campo `statScaling` existe como escape para cuando el
autor sepa más que el texto, pero hoy la plantilla no lo declara y la cobertura es la del
dataset.

### Los falsos positivos, que sí fueron reales

La primera medición dio **38** perfiles fuera de ATK, y siete eran falsos:

| Personaje | Texto que engañó | Qué era en realidad |
|---|---|---|
| Amber, Ganyu, Ningguang | `Inherited HP` | un atributo heredado, no daño |
| Xiao | `Life Drain` + `Current HP Per Second` | coste de vida, no daño |
| Lyney | `Grin-Malkin Hat Inherited HP` | atributo del sombrero |
| Clorinde | `Bond of Life Gain` | ganancia de vida, no daño |

Sin ampliar la exclusión, **siete personajes que escalan con ATK se habrían calculado con
HP**: un número plausible y equivocado, que es el peor fallo posible aquí.

Ampliada la lista (`Inherited|Drain|Gain|Per Second|Bond of Life|Current HP`), la medición
bajó a **31 perfiles** y coincidió con el juego.

Los siete casos están en `talent-scaling.spec.ts` como tests de regresión con el texto
literal que los provocó.

### Lo que se hizo

| Archivo | Qué |
|---|---|
| `libs/datasets/src/lib/talent-scaling.ts` (nuevo) | `scalingFromText`, `resolveScaling`, `revisarConfig` |
| `libs/datasets/src/lib/talent-scaling.spec.ts` (nuevo) | 23 tests, 7 de ellos casos reales del dataset |
| `talent-vars.ts` | `TalentVar.scaling`; el stat se resuelve al generar |
| `game-template.ts` | `StatScalingSchema` + campo `statScaling` |
| `hit-objectives.ts` | la fórmula usa el stat de la variable, no un ATK fijo |
| `tools/audit.mjs` | comprobación 13: `statScaling` no puede nombrar perfiles fantasma ni stats inválidos |

### Por qué el stat se resuelve en la variable y no en el objetivo

Si `hit-objectives.ts` recalculara el stat, habría **dos sitios** decidiendo lo mismo y uno
se quedaría atrás. Ahora la variable llega con `scaling` ya resuelto y el generador solo lo
traduce a `totalAtk` / `totalHp` / `totalDef` / `emTotal`.

---

## Fase 3 — Objetivos por golpe: qué es daño

### Lo que decía el plan

Clasificar los parámetros con una lista de exclusiones, y quedarse con ~1.927 golpes de
los 3.109 parámetros.

### Lo que se hizo

| Archivo | Qué |
|---|---|
| `libs/datasets/src/lib/talent-classify.ts` (nuevo) | `isHitDamage`, `motivoDeExclusion` |
| `libs/datasets/src/lib/talent-classify.spec.ts` (nuevo) | 14 tests |
| `talent-vars.ts` | `TalentVar.isHit` y `unit`; el clasificador corre al generar |
| `hit-objectives.ts` | filtra por `isHit`; el contexto sigue con **todas** las variables |
| `tools/audit.mjs` | comprobación 14: control inverso de la clasificación |

### Medición

```
variables totales: 2.946
golpes ofrecidos:  1.798
excluidos:         1.148
```

Motivos de exclusión, contados:

| Motivo | Cuántos |
|---|---|
| no menciona DMG | 1.051 |
| `Bonus` | 41 |
| `Shield` | 40 |
| `Increase` | 9 |
| `Interval` | 3 |
| `Absorption` | 2 |
| `Reduction` | 1 |
| `Consumption` | 1 |

Los **1.051** que no mencionan DMG son enfriamientos, costes de energía, radios y
duraciones: no son algo que se optimice.

### El control inverso, que encontró un falso positivo

No basta con revisar lo excluido: hay que revisar **lo aceptado**. Se buscó entre los
1.798 golpes aceptados cual tenía un nombre que su propio texto desmentía, y salió uno:

```
Noelle [skill]  "DMG Absorption (1/2)"
                template: {param1:P} DEF+{param7:I}
                valores: 1.6, 1.72, 1.84, 2
```

Es el **escudo** de Noelle: 160 % de DEF + 769 plano. Absorber daño no es hacer daño. Se
colaba porque no llevaba la palabra "Shield". Añadido `Absorption` a la exclusión, y el
control inverso quedó **vacío**.

### Por qué el contexto NO se filtra

Se filtró la lista de **objetivos**, no las variables. `CD` no se ofrece como objetivo,
pero su variable sigue declarada: si una fórmula la nombrara, el motor no compilaría y la
búsqueda reventaría. Hay un test que fija exactamente eso.

### Un golpe que escala con HP, con el motor real

```
base_hp 200 × multiplicador 1.0 (nivel 10) = 200
```

Con `atk: 0` en el perfil. Si la fórmula usara ATK, el resultado sería 0 y el fallo sería
silencioso. Ahora sería un test en rojo.

**Decisión que se tomó:** filtrar al generar, en vez de generar todo y agrupar en la UI. La
segunda opción habría dejado el selector con 2.946 entradas, y encontrar "Burst DMG" entre
enfriamientos no es una mejora de agrupación: es ruido. El autor que necesite un parámetro
no-golpe en una fórmula lo tiene igual, porque las variables no se filtran.

---

## Fase 4 — Elemento del golpe

### Lo que decía el plan

"Infusión y variantes: no cambia el multiplicador, cambia qué `dmgBonus` aplica."

### Lo que apareció al mirarlo

El defecto era **más grande** que la infusión. La plantilla elegía el bono de daño por el
elemento del **personaje**, con `base_sel_pyro`, `base_sel_cryo`…, y lo aplicaba a **todos**
sus golpes. Dos consecuencias, una medida y una de modelo:

1. **Suma doble en 4 personajes.** Eula, Razor, Xinyan y Freminet tienen **dos** flags `sel_`
   activos (`sel_cryo + sel_physical`, etc.). La fórmula suma todos los que estén a 1, así
   que su bono era `cryo_dmg_ + physical_dmg_` a la vez. En el juego son excluyentes: el
   normal de Eula es físico y su burst criogénico.

   ```
   Eula     sel_cryo + sel_physical
   Razor    sel_electro + sel_physical
   Xinyan   sel_pyro + sel_physical
   Freminet sel_cryo + sel_physical
   ```

2. **Los golpes físicos de un personaje elemental recibían su bono elemental.** El normal de
   Hu Tao es físico, pero se calculaba con el bono piro.

Y el caso extremo: **un catalizador nunca pega físico**. Sus 30 personajes no tienen ningún
golpe físico, ni el normal.

### Lo que se hizo

| Archivo | Qué |
|---|---|
| `libs/datasets/src/lib/hit-element.ts` (nuevo) | `hitElement`, `dmgBonusFormula`, `infusionDe` |
| `libs/datasets/src/lib/hit-element.spec.ts` (nuevo) | 17 tests |
| `talent-vars.ts` | `TalentVar.element`; el elemento se resuelve al generar |
| `game-template.ts` | `InfusionsSchema` + campo `infusions` |
| `hit-objectives.ts` | la fórmula escribe el bono **del golpe**, no el del personaje |
| `tools/audit.mjs` | comprobación 15: infusión no puede apuntar a perfiles fantasma |

La regla que se codifica:

- **Catalizador**: todo elemental, nunca físico.
- **Resto**: normal, cargado y caída son físicos; habilidad y burst son del elemento.
- **Infusión**: declarada por el autor, porque es una decisión del jugador (Ayaka puede pegar
  físico si no usa su dash).

### Medición

```
golpes: 1.798   ·   de catalizadores: 356

physical  954     anemo     164     electro  151     cryo  138
hydro     125     pyro      108     dendro    92     geo    66
```

Los cuatro que sumaban dos bonos, ahora separados:

| Personaje | Reparto por golpe |
|---|---|
| Eula | 12 físico · 6 criogénico |
| Razor | 9 físico · 4 electro |
| Xinyan | 9 físico · 2 piro |
| Freminet | 9 físico · 12 criogénico |

### El fallo que encontré al medir

La primera medición dio **1.798 golpes, todos físicos**. El código parecía bien. La causa: la
plantilla publicada **no lleva `base`** — los flags `sel_*` y `wt_*` viven en
`characters.json` y se hidratan al cargar. Mi script leía el perfil crudo, sin flags, así que
`elementoDelPerfil` devolvía `null` y todo caía a físico.

No había ningún error: había 1.798 objetivos con el bono equivocado. Corregido el script
(hidratar primero), y añadidos dos tests que fijan la diferencia entre plantilla cruda y
hidratada, para que el fallo no pueda volver en silencio.

---

## Fases 5 y 6 — Pasivas y constelaciones

### Lo que decía el plan

"Fichero declarativo, curaduría incremental y honesta. El auditor reporta N de 138."

### Lo que hay en el dataset, medido

| Qué | Cuánto |
|---|---|
| Entradas `passive` en `codex.en.json` | **370** |
| Entradas `constellation` | **738** |
| `abilities.passive` en `talents.json` | **0 de 138** |

Las pasivas **solo existen como prosa**, y no toda prosa con un porcentaje sirve:

| Texto real | ¿Es daño? |
|---|---|
| `"deal 30% increased DMG for 6s"` (Ayaka) | sí |
| `"12% chance to obtain double the product"` (Jean) | **no**, es cocina |
| `"20% chance to refund a portion of the crafting materials"` (Lisa) | **no**, es alquimia |
| `"DEF decreased by 15% for 10s"` (Lisa) | sí, pero **debuff al enemigo** |

277 de las 370 mencionan un porcentaje. Extraerlas por regex daría una pasiva de cocina
aplicándose al daño de un personaje: un número plausible y falso, que es el fallo que este
plan existe para evitar.

### Lo que se hizo

| Archivo | Qué |
|---|---|
| `libs/datasets/src/lib/declaradas.ts` (nuevo) | tipos, `revisarDeclaradas`, `formulasDe` |
| `libs/datasets/src/lib/declaradas.spec.ts` (nuevo) | 10 tests |
| `game-template.ts` | `DeclaradaSchema` + campo `declaradas` |
| `tools/audit.mjs` | comprobación 16: coherencia y **cobertura visible** |

El formato cubre las dos fases con un solo esquema, porque son lo mismo con otro requisito:

```json
{ "KamisatoAyaka": [
    { "id": "a1", "name": "Amatsumi Kunitsumi Sanctification",
      "requires": { "ascension": 1 },
      "effects": [{ "statId": "normal_dmg_", "value": 30, "conditional": "afterSkill" }] },
    { "id": "c2", "name": "...", "requires": { "constellation": 2 },
      "effects": [{ "statId": "cryo_dmg_", "value": 20 }] } ] }
```

`formulasDe` convierte cada efecto en fórmula: con condicional, `cond_afterSkill * 30`; sin
él, el valor directo. Así la regla de "esta pasiva solo aplica cuando está encendida" se
escribe una vez.

### Cobertura: 0 de 131, y dicho

El fichero está vacío a propósito. Rellenarlo exige revisar cada pasiva **contra el juego**
—qué estadística, qué valor, con qué condición— y eso no se hace por volumen desde aquí. El
auditor lo dice con la cifra delante:

```
pasivas declaradas: 0 de 131 perfiles (curaduria pendiente)
```

Es la diferencia entre "el mecanismo está" y "el contenido está". Lo primero sí; lo segundo
no, y no se disfraza.

### Por qué no se intentó la extracción automática

Porque el daño de un fallo aquí **no es visible**: una pasiva de cocina aplicada como bono de
daño produce un número creíble. El plan ya lo advertía: *"un número inventado es peor que un
hueco"*. Con 277 candidatos y varios falsos positivos confirmados en una muestra de ocho, la
tasa de error habría sido inaceptable sin revisión humana de todos modos.

---

## Fase 7 — Selector de objetivos

### Lo que decía el plan

"Selector agrupado: Normal (por golpe) · Charged · Plunge · Skill · Burst · Reacción."

### Lo que se hizo

`objective-groups.ts` + `objective-groups.spec.ts` (10 tests), y `SetupBar.tsx` pasa de un
`<select>` plano a `<optgroup>` por habilidad.

La agrupación sale del **id**, que ya lleva la habilidad (`hit_t_normal_param1`). No se añadió
un campo al esquema por algo que solo usa la UI: si algún día hace falta más información que
el id, se añade entonces.

```tsx
{agruparObjetivos(objetivos).map(({ grupo, etiqueta, objetivos }) => (
  <optgroup key={grupo} label={etiqueta}> … </optgroup>
))}
```

### Lo que no se hizo, y por qué

El plan listaba también **Charged** y **Plunge** como grupos propios. Hoy caen en Normal,
porque el dataset no los separa: `Charged Attack DMG` es un parámetro más de la habilidad
`normal`, y `hit_t_normal_param8` es tan "normal" como `param1`. Separarlos exigiría leer el
texto del golpe en la UI, que es justo lo que el clasificador hace en la capa de datos.

Se prefirió un grupo menos y correcto que cinco con dos mal puestos.

### Verificación

`267/267` en todo `src/features/optimizer`, sin cambios en los specs que ya existían — el
marcado nuevo no rompió ninguna prueba de la barra.

---

## Fase 8 — Comparación contra GO

### Lo que decía el plan

"Bloqueada: hace falta un GOOD con `characters` completo."

### La premisa era falsa, y se comprobó

| Qué | Cuánto |
|---|---|
| Personajes en `GOOD_solicitado.json` | **106** |
| Con `level` | **106/106** |
| Con `ascension` | **106/106** |
| Con `talent` (auto/skill/burst) | **106/106** |
| Con `constellation` | **106/106** |
| Con artefactos equipados | **94** |

Ejemplo real, `Eula`: nivel 80, ascensión 6, talentos 8/8/9, constelación 0.

**No estaba bloqueada.** El documento la daba por bloqueada citando una medición anterior sobre
*otro* GOOD —el que no traía la ficha de Furina—, y se arrastró como si fuera de este.

### Lo que se hizo

`tools/compare-go.mjs`: mide el lado ZO con el personaje y el golpe que se le pida, y deja el
lado GO con **la forma exacta del dato que falta**.

```
personaje:  Eula
ficha:      nivel 80, ascension 6, constelacion 0
talento:    normal = nivel 8
multiplicadores que ZO usaria:
  1-Hit DMG    1.533798
  2-Hit DMG    1.599066
  ...
```

### Lo que NO se hizo

**No se inventó el número de GO.** GO no está ejecutado; no hay proceso que devuelva su
resultado. El script acepta `GO_DANO=1234` y entonces calcula la diferencia, pero sin ese
número dice exactamente eso: *"sin ese número no se puede afirmar nada sobre la diferencia"*.

Es la regla del plan aplicada a sí mismo: una cifra que no se ha medido no se escribe.

### Lo que queda para cerrarla de verdad

1. Ejecutar GO con el mismo GOOD y **el mismo golpe**, y anotar su número.
2. Comparar: tolerancia < 0,1 % en el score del golpe.
3. Repetir con 10 personajes que cubran HP, DEF, EM y catalizador.

El script ya tiene el lado ZO; falta el otro lado, y eso es trabajo de ejecución, no de código.

### Intento de ejecutar GO (2026-12-05): no salió

Se intentó sacar el número real de GO con su propio motor, no reimplementándolo:
`libs/gi/pando-parity/src/harness.ts` expone `buildPando()` y `readPandoFinal()`,
que calculan con el calculador de GO. Se escribió un spec que monta 10 personajes
y escribe sus stats finales.

**No se pudo ejecutar.** Lo que se probó, en orden:

| Intento | Resultado |
|---|---|
| `nx test gi-pando-parity` | colgado 10 min, 0 s de CPU, sin escribir nada |
| `npx vitest run` desde la carpeta del proyecto | colgado igual |
| `npx vitest run src/relDiff.spec.ts` (un spec trivial que ya existía) | colgado igual |
| `NX_DAEMON=false nx test --skip-nx-cache` | colgado igual |
| `node node_modules/vitest/vitest.mjs run <archivo>` | **arranca** (imprime cabecera y avisos) pero sale 0 sin ejecutar ni un test |
| con `--config libs/gi/pando-parity/vitest.config.mts` | igual: exit 0, log vacío |

El último caso es el más revelador: el runner arranca y termina **sin decir que no
encontró el archivo**, que es justo lo que hace difícil diagnosticarlo. Un spec
trivial del propio repo falla igual, así que **no es el spec nuevo ni el código de
ZO**: es el entorno de test de ese monorepo en esta máquina.

**Lo que NO se hizo: inventar el número.** Un `GO_DANO` estimado habría convertido
la comparación en una medición de mi suposición. El script sigue pidiéndolo por
parámetro y diciendo que falta.

**Qué haría falta para cerrarlo:** `docs/comparacion-zo-go.md` recoge la alternativa A (tabla
real, 2,4 KB, sin nombres de personaje) con su error medido: **0 %**. La B está descartada con
datos (20 % de error en el tramo 1–20). La decisión de dónde salen las cuatro tablas queda
abierta porque no es técnica.

### Corrección: el defecto real que apareció

La comparación no solo midió: **encontró un fallo**. ZO reparte la curva de nivel en línea recta
y el juego usa una tabla de 101 valores por tipo de curva. A nivel 90 coinciden por construcción
—que es donde se hacían todas las comprobaciones— y a nivel 12 ZO da **28,4 % de más**.

No es un fallo del motor: es que la plantilla aproxima con una recta lo que es una tabla.
Detalle, alternativas medidas y coste en `docs/comparacion-zo-go.md`.

### Segunda pasada de la Fase 8: el lado ZO, con el motor real

El primer `compare-go.mjs` **replicaba la fórmula** (`atk × crit × bono × multiplicador`). Eso
mide la fórmula del script, no la del producto: si el motor cambia, el script sigue dando el
número viejo y la comparación parece correcta. Reescrito para llamar a `evaluar()`, el mismo
camino que usa la app.

**Y apareció un defecto de producción:**

`evaluar()` no recibía `talentValues` ni `context`, así que **cualquier objetivo con `from`
daba 0**. No era el script: la hoja de personaje llama a `evaluar` y tampoco los pasaba. El
multiplicador caía a su `default` (0) sin ningún error visible.

Corregido en `evaluar.ts` (parámetro `extra` opcional) y en `optimizer.worker.ts` (los pasa,
porque ya viajaban en la petición).

Resultado, Eula con el motor real:

```
golpe:  1-Hit DMG   (normal, nivel 8)
formula: totalAtk * critMult * (1 + (allDmg_ + physical_dmg_ + dmg_normal_)/100) * ctx_t_normal_param1
dano:   1115,5111674338195
sets:   2x Bloodstained Chivalry
```

### Y un segundo defecto: el escalado por parámetro no bastaba

Con Hu Tao salió `totalAtk` para `Blood Blossom DMG`, y su skill **escala con HP**. La causa:

```
param2 "ATK Increase"      -> "{param2:F2P} Max HP"    <- la señal, en el parámetro de al lado
param3 "Blood Blossom DMG" -> "{param3:P}"             <- el golpe, sin señal propia
```

Añadido `scalingFromAbility`: si el golpe no declara su stat, se mira la habilidad entera.

**Pero la primera versión heredó demasiado.** Pasó de 31 a 45 perfiles fuera de ATK, y entre
los nuevos estaban **Bennett, Barbara, Diona y Baizhu**, que pegan con ATK: lo que heredaban era
el HP de su **curación** o de su **escudo**. Es el mismo error que "Inherited HP", pero a nivel
de habilidad.

Corregido excluyendo las magnitudes no dañinas (`Heal|Shield|Regen|Absorption|Cost|Drain`).
Resultado final: **30 perfiles**, y con dos correcciones que no estaban buscadas —
**Arataki Itto y Arlecchino dejan de escalar con HP**, porque su HP era también de una curación.

```
atk 1657 · hp 60 · def 41 · em 40   (1.798 golpes)
```

Hu Tao ahora:

```
formula: totalHp * critMult * (1 + (allDmg_ + pyro_dmg_ + dmg_skill_)/100) * ctx_t_skill_param3
dano:    58527,30904755653
```

---

## Estado de las comprobaciones (última corrida)

| Qué | Resultado |
|---|---|
| `@zenith/datasets` (10 archivos) | **123/123** |
| `src/features/optimizer` (completo) | **267/267** |
| `hit-damage.spec.ts` (motor real) | **6/6** |
| `talent-context.spec.ts` (previo) | **8/8** |
| auditor | **SIN FALLOS · 52 comprobaciones** (antes 48) |
| typecheck `apps/web` | **27 errores, todos previos** (deuda de `base` opcional) |

---

## Deuda conocida, no oculta

- **El typecheck de `apps/web` no pasa limpio:** 27 errores, todos de la deuda de
  `base` opcional, **anteriores a este trabajo**. No se tocaron: están fuera del alcance
  del plan y arreglarlos merece su propio cambio. *(Resuelto despues: typecheck a 0.)*
- ~~**`projectProfile` no está en el camino de la app**, solo en mis mediciones.~~
  **CORREGIDO el 2026-12-04: era falso.** `projectProfile` lo usan tres pantallas:
  `ImportPanel.tsx:238` (proyectar al importar), `useSetLevel.ts:48` (subir de nivel) y
  `LevelHistoryPanel.tsx:55,137,149` (historial). La afirmacion se escribio sin buscar y
  habria dejado sin corregir justo la funcion que el usuario ve.
- **No hay verificación contra GO todavía.** Sin un GOOD que traiga `characters`, toda
  comparación se hace a nivel 1 y mide la proyección, no el motor.

---

## Reglas que este trabajo dejó

1. **Antes de dar por hecho que falta un dato, medir cuánto se infiere.** La lista a mano
   de la fase 2 no era necesaria; suponerla habría sido trabajo inventado.
2. **Un stat mal puesto no da error, da un número plausible.** Por eso cada inferencia
   automática necesita su lista de exclusión con los casos reales que fallaron.
3. **Cuando el motor devuelve 0, mirar el inventario y el perfil antes que la fórmula.**
4. **La clave de un parámetro es `param`, nunca `index`.** Ayaka tiene `5-Hit DMG` en
   `param7`; usar el índice habría roto el desfase que ya documentaba un test.

---

# LA CURVA DE NIVEL: LO PLANEADO VS LO HECHO

Cierre del bloque de la curva real. Mismo formato que el resto: que se dijo que se haria,
que se hizo, y donde el plan estaba equivocado.

## Lo que se planeo

Sustituir la recta `base_hp * base_curva / 89` por el modelo del juego, con las tablas de
crecimiento por nivel. Se evaluaron tres rutas para que `formula.ts` consumiera una tabla
(no puede indexar arrays), y se eligio **la opcion A**: declarar las tablas en la plantilla.

## Lo que se hizo, y en que orden

| Paso | Planeado | Realidad |
|---|---|---|
| Fuente de las tablas | Datamine primario | **ambr** (`/api/v2/static/avatarCurve`). El usuario corto la deriva a `genshin-db`: "no en genshin_db, busca en ambr" |
| Modelo | `base * curva[nivel]` | `base * (curva[nivel] + ascension[fase])`. **El plan estaba incompleto** (ver abajo) |
| Consumo en el motor | `growth: { hp: { table: [...] } }` | `leveling.curves` + `leveling.ascension`. El `growth` existente **no se toco**: sigue siendo el respaldo |
| Resolucion de que tabla usar | Campo por perfil | **Deducida del `curve_hp` que el dataset ya traia.** No se anadio ningun campo |
| Verificacion | Nivel 12 y 90 en un personaje | Nivel 12 y 90 en 2 personajes, +48 para las ascensiones, +monotonia de los 90 niveles |

## Donde el plan estaba equivocado

**1. El plan decia que la curva sola bastaba. Es falso.**

`base * curva[nivel]` acierta a nivel 12 (1547,6902, exacto contra GO) pero a nivel 90 da
**7048** en vez de **10360**, un **32 % corto**. Falta la ascension. Si hubiera implementado
el plan tal cual, habria arreglado el nivel 12 y **roto el 90**, que es el nivel al que se
optimiza de verdad. Se detecto solo porque la prueba se escribio para los dos extremos.

**2. El plan asumia que la ascension era un dato de personaje. No lo es.**

Es una constante por tipo de curva. Verificado en 48 personajes: peor desvio 1,3e-5 %.

**3. Y la rareza no la determina.** El Viajero es 5★ y usa S4 **en curva y en ascension**
(comprobado en ambr: sus tres variantes dan `GROW_CURVE_HP_S4` en ambas cosas). Asi que
`curve_hp` —que el dataset ya traia— decide las dos, y no hay dato nuevo por personaje.

## Los dos fallos reales que salieron al probar

**`"ATK"` no es subcadena de `"ATTACK"`.** El codigo elegia la tabla buscando el nombre del
stat dentro del de la curva. HP funcionaba por casualidad; el ATK **caia silenciosamente a
`growth`** y daba 57,35 en vez de 44,66, un 28 % alto y sin ningun error. Se corrigio usando
`curveOf` como familia explicita. Lo cazo la prueba "el ATK crece con su propia curva".

**La tabla tiene 100 niveles y el personaje llega a 90.** Comparar el ratio contra el ultimo
valor de la tabla (`9,652`, nivel 100) en vez de contra el nivel 90 (`8,739`) hacia que la
eleccion S4/S5 fallara para todos. Lo cazo la prueba "la tabla se elige por el ratio".

## Un test mal escrito, retirado

Se comparo el ATK del motor contra `final.atk = 346.21352` de GO. **Ese numero incluye el
arma y los artefactos**; el motor de niveles solo aporta la parte del personaje (44,66). La
prueba "fallaba" por medir otra cosa. Se sustituyo por un control contra la curva, que es lo
que el motor debe garantizar. No se "arreglo" el motor para llegar a 346.

## El residuo, dicho en voz alta

A nivel 90 queda un **0,0005 %** de diferencia (0,05 de HP sobre 10360). Viene de que ambr
publica la curva con **3 decimales** y la ascension con 4-6. Se podria bajar a `1e-9`
despejando la constante de ascension desde el ratio del dataset —y se hizo el calculo— pero
eso es **calcular el dato desde el dato**: dejaria de medir si la tabla reproduce el juego
para medir si dos numeros escritos por mi coinciden. La tolerancia del test es `1e-5` y el
motivo esta escrito en el test.

## Resultado

| Caso | Antes | Ahora | Referencia |
|---|---|---|---|
| Nahida 12, HP | 1987,28 | **1547,6902** | motor de GO, al decimal |
| Nahida 90, HP | — | **10359,9882** | total del dataset |
| Furina 90, HP | — | **15307,3116** | el 15307 del proyecto |

Suite completa: **1795 pasan, 0 fallan** (182 archivos). Typecheck: **0 errores** en
`shared-types`, `core-engine` y `apps/web`.

## Reglas nuevas que deja

5. **Una curva se verifica en los DOS extremos y en el medio.** Probar solo el nivel 12
   habria aprobado un modelo que rompe el 90.
6. **Al comparar contra otro optimizador, comprobar que el numero mide lo mismo.** El
   `final.atk` de GO lleva arma y artefactos; el del motor de niveles, no.
7. **Una busqueda por nombre de stat es fragil.** `ATK` no esta en `ATTACK`; fallo en
   silencio y dio un numero plausible.

---

# FASE 8 CERRADA: el numero de GO, medido

Cierre real de la Fase 8. Hasta ahora estaba "bloqueada" por falta del numero de GO; ya no
lo esta, y el numero destapo dos defectos de produccion.

## Como se obtuvo el numero

No se ejecuto GO: su suite de tests se cuelga en esta maquina (documentado arriba). El
usuario ejecuto GO en su navegador con el setup exacto del fixture de su propia suite
(`libs/gi/pando-parity/src/nahida.spec.ts`) y paso el panel:

| Campo | Valor |
|---|---|
| Personaje | Nahida, **nivel 12**, ascension 0, constelacion 2 |
| Talentos | auto 1, skill 1, burst 1 |
| Arma | Tulaytullah's Remembrance, nivel 42, ascension 2, refinamiento 2 |
| Enemigo | nivel 12, resistencia 10 %, reduccion de DEF 30 % (su C2) |
| Modo | golpe critico, sin reacciones |

## Lo que cuadraba ya

| Stat | GO | ZO | Diferencia |
|---|---|---|---|
| HP | 1547,7 | 1547,6902 | 0,0006 % |
| ATK | 346,21 | 346,21352 | 0,0010 % |
| DEF | 94,15 | 94,1472914 | 0,0029 % |

Los multiplicadores del talento tambien: el dataset trae `1-Hit 0.403048`, `2-Hit 0.369744`,
`3-Hit 0.458744`, `4-Hit 0.584064`, y GO muestra 40,3 % y 37,0 %.

**La curva de nivel quedaba confirmada contra el producto de referencia**, no solo contra
un JSON.

## Defecto 1: el golpe no aplicaba defensa ni resistencia

La formula que ZO genera para cada golpe (`hit-objectives.ts:55`) era:

    stat * critMult * (1 + bono/100) * multiplicador

La de GO, leida de su desglose:

    ratio * ATK * (1 + CritDMG) * Min(100%, (Lvl+100) / (Lvl+100 + (EnemLvl+100) * (1 - DEFRed))) * (1 - RES)

`enemyDefMult` y `enemyResMult` **existian en la plantilla desde antes** y las 11 reacciones
si los usaban, pero ningun golpe de personaje. `enemyDefMult` aparecia **una sola vez en
toda la plantilla**: en su propia definicion.

Medido: 129,07 (GO) frente a 144,73 (ZO) = **+12,2 %**. Con la defensa sola habria sido
+88,9 %, porque a igual nivel el factor es 0,5.

Arreglado multiplicando por los dos derivados, y `enemyDefMult` pasa a usar la formula
completa de GO, que admite reduccion de DEF.

## Defecto 2: `char_level` valia siempre 90

`char_level` se declara con `default: 90` y **nada lo rellenaba**. El nivel vive en
`profile.base[levelKey]`; el motor no tiene un dato con ese nombre.

Consecuencia medida: **Eula a nivel 80 se calculaba con 90**. El factor de defensa salia
0,4872 en vez de 0,4737 — un 2,7 % alto, en TODOS los personajes, sin ningun error.

Arreglado en `contextValuesOf` (`optimizer.ts`), que ahora recibe el nivel del perfil. La
prioridad queda: eleccion del usuario > `from` del dataset > nivel del perfil > `default`.

Verificado: Eula paso de 482,28 a **468,92**.

## Verificacion

| Que | Resultado |
|---|---|
| El derivado de defensa reproduce el 58,8 % de GO | **58,82 %** |
| 1er golpe contra GO | 129,057 vs 129,07 (**0,0098 %**) |
| 2do golpe contra GO | 118,393 vs 118,41 |
| Eula con el nivel correcto | 482,28 -> **468,92** |
| Suite completa | **1814 pasan, 0 fallan** |
| Typecheck | 0 errores en core-engine y apps/web |

## Lo que queda de la Fase 8

- **Repetir con 10 personajes** que cubran HP, DEF, EM y catalizador. Hoy hay 1 medido.
- **La reduccion de DEF del 30 % es la C2 de Nahida.** La plantilla ya la calcula (contexto
  `enemy_def_red`), pero nadie la rellena desde el perfil: las constelaciones siguen a
  **0 de 131** perfiles con numeros declarados. Ese es el limite real.

## Reglas nuevas que deja

8. **Un derivado que nadie usa es un derivado que no existe.** `enemyDefMult` estaba
   escrito, documentado y probado por su forma; sin embargo ningun objetivo lo consumia.
   Se comprueba consumiendo, no definiendo.
9. **Un `default` en el contexto es una hipotesis, no un dato.** `char_level: 90` parecia
   razonable y era falso para 137 de 138 personajes.

---

## Fase 8, medido con Eula: la ascension no se deriva del nivel

Primer personaje medido con equipo completo. El panel de GO destapo un tercer defecto, mas
grave que los dos anteriores.

### El defecto

**Un personaje puede estar a nivel 80 y ya ascendido a 90.** El nivel **no** dice en que fase
de ascension esta; el dato real vive en la ficha del jugador (`ascension: 6`). El codigo lo
derivaba del nivel:

```
nivel 80 -> fase 5 (derivado)   Char. ATK 301.76
ascension 6 (dato real)         Char. ATK 317.98   <- GO
```

16,22 de ATK base, que el equipo multiplica hasta un **48 % de error** en el ATK total.

### Y un segundo, encadenado

La hidratacion hacia `{...perfil, ...dataset}`, asi que el **catalogo pisaba la ficha**: la
ascension 6 se convertia en 0 y los talentos 8 en 1. El dataset publica a todos los personajes
a nivel 1, ascension 0, C0 y talentos 1 — es un catalogo, no una ficha.

### El orden que funciona

`projectProfile` **sube** de nivel y rechaza `target <= actual`. Por eso el nivel del jugador
no puede escribirse antes de proyectar. La cadena correcta:

1. Hidratar con el catalogo (perfil a nivel 1).
2. Escribir ascension, constelacion y talentos del jugador **sin tocar el nivel**.
3. Proyectar del 1 al nivel real.

La ascension va en el paso 2 porque no es funcion del nivel: se usa en cada llamada a
`statFromTable` via `faseDeNivel`.

### Resultado medido

| Stat | ZO | GO | Diferencia |
|---|---|---|---|
| ATK total | 1286,70 | 1286,4 | **0,023 %** |
| DEF | 698,09 | 698,09 | **0,000 %** |
| CRIT Rate | 46,20 | 46,2 | 0,000 % |
| CRIT DMG | 131,80 | 131,9 | 0,076 % |
| EM | 112,00 | 111,89 | 0,098 % |
| HP | *ver abajo* | 17064 | — |

**1er golpe: 3574,80 frente a 3575,7 — 0,025 %.** Dentro de la tolerancia del 0,1 %.

### El HP: no habia defecto, compare la variable equivocada

**Corregido.** Se declaro un 3,78 % de diferencia en HP y **no existia**. La causa era mia:
`finalStats.hp` guarda la suma de las aportaciones **planas**
(`base 12295,87 + 4123 = 16418,87`), sin aplicar los porcentuales. El total que muestra GO es
el derivado `totalHp`:

```
12295,87 * (1 + 5,3/100) + 4123 = 17070,55       GO: 17064     ->  0,038 %
```

Con la variable correcta, los seis stats quedan dentro del 0,1 %:

| Stat | ZO | GO | Diferencia |
|---|---|---|---|
| HP (`totalHp`) | 17070,549 | 17064 | 0,038 % |
| ATK (`totalAtk`) | 1286,698 | 1286,4 | 0,023 % |
| DEF (`totalDef`) | 698,088 | 698,09 | 0,000 % |
| EM (`emTotal`) | 112,000 | 111,89 | 0,098 % |
| CRIT Rate | 46,200 | 46,2 | 0,000 % |
| CRIT DMG | 131,800 | 131,9 | 0,076 % |

**Regla que deja:** en la plantilla, `finalStats` no es "el total" de nada: es la suma de las
aportaciones planas por stat. Los totales son los **derivados** (`totalHp`, `totalAtk`,
`totalDef`), que es lo que GO muestra en su panel. Comparar `finalStats` contra un total
inventa una diferencia.

### Deuda nueva

`critMult` devuelve 1,6089 (promedio) **en los dos modos de critico**, y sin embargo el golpe
en modo critico sale bien (3574,80). Algo aplica el critico fuera de ese derivado. Funciona,
pero hay dos caminos y el derivado quedo muerto en un modo: merece su propio cambio.

---

# EFECTOS DE PERSONAJE: el mecanismo, cerrado

La medición de Zhongli destapó que a la plantilla le faltaban tres cosas. Este bloque las
construye y las verifica. **Zhongli pasa de 422,81 a 1145,26 frente a los 1144,70 de GO:
0,049 %.**

## Las tres piezas

| Efecto | Antes | Ahora |
|---|---|---|
| A. 4-piece Tenacity (+20 % ATK) | no declarado | tier 4 con condicional |
| B. A4: 1,39 % del HP máx sumado al golpe | imposible | `kind: 'flatDamage'` en `declaradas` |
| C. Escudo: −20 % RES | imposible | `kind: 'resShred'` + `char_res_shred` |

## Lo que ya existía y no hubo que construir

- La fórmula acepta `+`, `min`, `max`, `if` y `clamp` (`formula.ts:53-58`), y la versión por
  intervalos también: la cota sigue siendo válida con una suma.
- Los tiers de set aceptan efectos de stat y condicionales.
- `declaradas` tenía el esquema (stat + condicional + `requires`) pero **ningún consumidor**.
- Los objetivos por golpe ya están limitados al personaje con `scope.profiles`.

## Decisiones, y por qué

**El daño plano va dentro del paréntesis.** `(atk × multiplicador + 1,39 % HP) × crítico × …`.
Como estadística se acumularía y recibiría crítico en otro orden: el número saldría plausible
y unas dos veces alto. La fórmula de GO lo deja claro: `(33.3% * ATK + 568.86) * (1+CD)`.

**El shred va antes de la fórmula de resistencia.** RES 10 % − 20 % = −10 %, y con negativo el
multiplicador es `1 − res/200` (1,05), no `1 − res/100`. Si se restara después, faltaría un
16,7 %.

**El shred lo resuelve el motor, no la app.** Es el mismo patrón que `char_level`: el perfil
manda y `contextValuesOf` lo inyecta. Si viviera en `hit-objectives`, la app y el motor podrían
discrepar. El primer intento lo puso en la app y salió `NaN`: el motor solo indexa las claves
declaradas, y un valor escrito después no llega.

**El 4-piece de Tenacity lleva condicional, no solo el stat.** Da +20 % ATK *solo tras pegar
con la skill*. Declararlo permanente mentiría en todas las builds.

## Un aserto mío mal puesto, que la prueba corrigió

Escribí que el 4-piece subía el daño un 11,5 %. **El código tenía razón y yo no:** el ATK sube
11,5 %, pero el daño solo **5,2 %**, porque el término plano de la A4 no crece con el ATK y
diluye el efecto. La prueba falló, revisé la cuenta y corregí el aserto, no el código.

## Verificación

| Pieza | Comprobación | Resultado |
|---|---|---|
| C | `enemyResMult` con shred | **1,05** (GO 1,05) |
| B | 1,39 % del HP máx | **568,86** (GO 568,86) |
| B | el plano va antes del crítico | dano > 2 × plano |
| A | efecto sobre el daño | **1,052** |
| — | 1er golpe | **1145,26** vs 1144,70 → **0,049 %** |
| — | Eula no se movió | **3574,80**, intacta |

**Mutación:** se rompió cada pieza a propósito y la prueba falló las tres veces
(C: 2 pruebas, B: 3, A: 3). Con el código bueno, 6/6.

Suite completa: **1832 pasan, 0 fallan**. Typecheck a 0.

## Lo que queda

- **La curación.** El mecanismo está listo; los perfiles declarados son **1 de 131**
  (Zhongli). Eula no necesita nada porque no tiene efectos.
- **Los `allyResShred` siguen sin consumir.** Es deuda aparte, ahora más cerca:
  `enemyResMult` ya resta un shred, solo que del propio personaje.

## Corrección: la A4 tiene tres porcentajes, no uno

Al cerrar el bloque declaré **1,9 % para la skill marcado como «no verificado»**. Estaba
verificado desde el principio: la captura de GO lo muestra en su lista de bonus.

```
Normal Att. DMG Increase   568.86 = 1.39 % * 40925
Ele. Skill DMG Increase    777.57 = 1.90 % * 40925
Ele. Burst DMG Increase   13505.00 = 33.0 % * 40925
```

Y al comprobarlo apareció un tercero que **no estaba declarado en absoluto**: el **33 % del HP
máximo para la definitiva**. Declarar solo el primero dejaba la skill y la definitiva alrededor
de un 30 % cortas.

Los tres quedan declarados con su verificación anotada, y una prueba por habilidad comprueba
que cada golpe recibe su porcentaje. Mutación: quitar el 33 % falla; cambiar 1,9 % por 1,39 %
falla también.

**Regla.** Al leer el texto de una pasiva, contar cuántas magnitudes distintas declara. La A4 de
Zhongli dice tres cosas en un párrafo, y la tercera —el 33 % de la definitiva— era la más
grande de todas.

---

# CURACIÓN: qué se puede declarar y qué no

Intento de curar Eula y Alhaitham con el mecanismo de efectos de personaje. El resultado
no es "dos personajes menos": es el mapa de lo que falta.

## Eula: no tiene nada declarable, y es correcto

Sus cuatro pasivas y seis constelaciones:

| Efecto | Por qué no es declarable |
|---|---|
| A1 Roiling Rime | Crea una Lightfall Sword al consumir stacks — mecánica de habilidad |
| A2 Wellspring | Resetea el CD del skill — no es daño |
| A3 Aristocratic | Dobla materiales de talento — fuera de combate |
| C1 +30 % físico | Solo **al consumir stacks** — necesita el contador |
| C2 reduce CD | No es daño |
| C3 / C5 +3 talento | Cambia el **multiplicador**, no un stat |
| C4 +25 % vs enemigos con <50 % HP | Necesita contexto sobre el enemigo |
| C6 cargas | No es un número |

Por eso su build cuadra al 0,025 %: **C0, sin stacks, sin enemigo herido**. Ningún efecto
está activo. Es un resultado válido, no una omisión.

## Alhaitham: es clase A, pero con un problema de granularidad

Su A2 dice: *"cada punto de Maestría aumenta el daño de Projection Attacks y de Particular
Field en 0,1 %, hasta 100 %"*. Eso **sí** es un bono de stat condicional.

**El problema:** los Projection Attacks y el Rush Attack son los **dos** parámetros `skill`:

```
skill
  Rush Attack DMG (1/2)               1.936    NO lleva el bono
  1-Mirror Projection Attack (1/2)    0.672    SI lleva
  1-Mirror Projection Attack (2/2)    1.344    SI lleva
```

La plantilla solo tiene `dmg_skill_`, que cubre la habilidad entera. Medido con EM 400
(bono 40 %):

| Cómo se calcule | Resultado |
|---|---|
| Solo a los Projection (correcto) | 4,758 |
| Con `dmg_skill_` a todo | 5,533 |

**16,3 % de error.** No es aceptable, y el error crece con más EM.

## Lo que esto revela

Hay **tres clases** de efecto, no dos:

| Clase | Ejemplo | ¿Se puede hoy? |
|---|---|---|
| **A. Stat del personaje** | Tenacity 4pc, "ATK +20 %" | **Sí**, funciona |
| **A2. Stat de un GRUPO de golpes** | A2 de Alhaitham | **No** — falta el stat |
| **B. Mecánica** | stacks, CD, condición sobre el enemigo | **No** — falta el estado |

Zhongli cayó en la clase A por suerte: su A4 es un porcentaje del HP, estático. **No es
representativo.**

## Lo que haría falta para la clase A2

Un stat que nombre un **grupo de golpes**, no una habilidad entera. Las opciones:

1. **Stat por parámetro** (`dmg_<habilidad>_<param>`): exacto pero explota — 1.798 golpes.
2. **Stat por grupo declarado** (`dmg_projection_`): el autor del dataset marca qué
   parámetros forman cada grupo. Es la que encaja con cómo ya se clasifican los golpes
   (`isHit`, `element`, `scaling`).
3. **Bono por objetivo**, fuera de los stats: el efecto se aplica solo a los objetivos cuyo
   id esté en la lista. Más simple, pero rompe la regla de que todo entra por `finalStats`.

La opción 2 es la coherente con el resto del diseño.

## Recomendación

**No curar los 131 perfiles todavía.** Con los tres casos medidos:

- 1 (Zhongli) se pudo declarar entero.
- 1 (Eula) no tenía nada, correctamente.
- 1 (Alhaitham) necesita un mecanismo que no existe.

La proporción no permite decir cuántos caen en cada clase. **Medir 5 más antes de invertir
en la curación**, y si la clase A2 resulta mayoritaria, construir el stat por grupo primero.

**Regla que se confirma:** un efecto que no se pueda verificar contra GO no se declara. El
A2 de Alhaitham se habría declarado como `dmg_skill_` y habría dado un 16 % de error con un
número perfectamente plausible.
