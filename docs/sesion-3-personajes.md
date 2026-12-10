# Sesión 3 — personajes: registro del bloque

Fecha: 2026-12-10 · Rama `feat/curva-nivel-real` · Dominio: **personajes** (pasivas A1-A4,
`declaradas`, escalado por personaje).

Este documento existe porque el trabajo corrió en paralelo con otras sesiones sobre el mismo árbol y
los commits se mezclaron. Aquí queda qué hizo **esta** sesión, con qué evidencia, y qué no.

---

## 1. Qué se midió (y con qué comando)

| Hecho | Valor | Cómo se comprueba |
|---|---|---|
| Entradas en `characters.json` | 138 | `node tools/passives-inventory.mjs` no; ver §7 |
| Nombres únicos | **125** (solo `Traveler` se repite, 14 veces) | idem |
| Fichas en `codex.en.json` | 125 | `tools/passives-inventory.mjs` |
| Personajes **sin** ficha de codex | **0** | idem |
| Pasivas (`kind: "passive"`) | **370** | idem |
| `declaradas` en la plantilla | **2 de 131** (Zhongli, Alhaitham) | idem |

`characters.json` **no** trae pasivas: su `base` tiene stats y curvas, nada de efectos. Las pasivas
son **texto** en `codex.en.json → profiles[<nombre>].entries[]` con `kind: "passive"`.

Reparto de las 370 (`node tools/passives-inventory.mjs`):

| Cubeta | Cuántas |
|---|---|
| Sin cifra útil (energía, segundos, niveles, CD) | 84 |
| Daño con condición | 81 |
| Pendientes de gramática | 65 |
| No daño (stamina, cocina, curación) | 61 |
| Bonus de stat porcentual | 40 |
| Daño sin condición | 30 |
| Stat plano sin `%` (EM +125, +80, +50) | 9 |
| **Total** | **370** |

## 2. Lo que se concluyó, y por qué

**No se declaran a mano.** Tres razones, en orden:

1. `taste.md`: *"un personaje nuevo no añade líneas... ningún número de personaje queda cableado"*.
   `declaradas` es exactamente eso.
2. El codex **no llega al motor**: solo lo leen `CharacterSheetPage.tsx:80` y el editor. El motor
   ata el contexto a un `Float64Array` de forma síncrona en `buildLayout` (`optimizer.ts:536-545`).
3. La forma no es homogénea: de las 40 de "bonus de stat", **ninguna** es un `statId` fijo y
   portable (23 son de equipo, 5 condicionadas, 4 por cargas, 3 escaladas, 2 al enemigo, 3 sin
   marca; y de esas 3, una es escalado que el patrón no ve).

**Bloqueo declarado:** falta (a) el codex en la ruta de cálculo —sesión 1— y (b) una gramática
`etiqueta → statId` declarada en la plantilla —mismo patrón que el extractor de armas de la 3.3—.
Sin eso no se toca `declaradas`.

## 3. Las tres rondas de revisión

El bloque se revisó cuatro veces. Las tres correcciones fueron del asistente, no del dato:

| Ronda | Se afirmó | Realidad |
|---|---|---|
| 1ª | "122 pasivas no son daño" | Falso: una pasiva puede dar DMG y mencionar stamina (Ayaka). La señal de daño manda. → **error 88**. |
| 2ª | "112 sin clasificar; el texto no es una tabla" | Falso: 34 tenían frase de stat y el resto era el patrón **con el orden invertido** (`Max HP is increased by 6%`). |
| 3ª | "40 son un `statId` directo" | Falso: ninguna. La tabla además sumaba 34, no 40. |
| 4ª | "93 sin ningún número" | Falso: 67 traen cifras; 9 son stat plano. |

Queda anotado en `docs/errores-cometidos.md`, entrada **88**, con la regla: un cubo de "no
clasificado" es una pregunta pendiente, y toda tabla de reparto se suma antes de publicarse.

## 4. Lo que se verificó y está bien

- **`declaradas` de los 2 personajes está completa.** Zhongli: las **tres** magnitudes de su A4
  (1,39 % / 1,9 % / 33 % del HP máximo) **y** el RES −20 % del escudo. Alhaitham: su A2
  (0,1 % por punto de EM total, tope 100). Contrastado con el codex y con GO (`568.86`, `777.57`,
  `13505`).
- **`AUD-VAR-03` es un falso positivo del audit**, no un defecto de datos. Las 8 claves `*_dmg_`
  parciales aparecen exactamente en los personajes cuyo stat de **ascensión** es ese bono
  (`physical` Razor 30; `pyro` Klee 28,8 / Yanfei 24; `dendro` Tighnari y Alhaitham 28,8…), y
  ausente se lee como **0** (`baseValue`, `shared-types/src/lib/base.ts:38-40`). La regla pide 136
  ceros explícitos: **decisión de la sesión 1**, dueña de `tools/audit.mjs`.

## 5. Commits

| SHA | Qué contiene | Nota |
|---|---|---|
| `de40f00` | `docs/personajes-hallazgos.md`, `tools/passives-inventory.mjs`, entrada 88 | limpio |
| `e737ee9` | **`fix(sets)`**: la corrección de la rev. 2 de este bloque se **coló aquí** | contenido ajeno + mío; ver `a071595` |
| `b3da6d1` | rev. 3: la cubeta no era un `statId`; cita `optimizer.ts:536-545` | limpio |
| `fa43b56` | rev. 4: `AUD-VAR-03` explicado; 84 + 9 stat plano | limpio |

Los cuatro están en `feat/curva-nivel-real`, sin push.

## 6. Archivos

Nuevos: `docs/personajes-hallazgos.md`, `tools/passives-inventory.mjs`, este registro.
Editados: `docs/errores-cometidos.md` (entrada 88, que otras sesiones también han tocado).

No se tocó: `genshin.zenith.json`, `libs/`, ni `Zenith_Optimizer_Datasets`.

## 7. Qué NO repetir

- **No** escribir pasivas a mano en `declaradas`. Ni las 9 de stat plano: son de equipo o escaladas.
- **No** llamar "sin números" a lo que solo no tiene `%`: hay 9 stats planos.
- **No** usar un cubo de clasificación como conclusión de alcance sin abrir sus entradas.
- **No** citar `optimizer.ts:302` para el contexto: esa línea es `declaradas`; el contexto es
  `536-545`.
- **No** asumir que `characters.json` trae pasivas: no las trae (0 de 138).

## 8. Cómo se verifica este bloque

```bash
node tools/passives-inventory.mjs          # 370 · 125 · 0 sin ficha · cubetas
node tools/audit.mjs                       # 51 OK, 1 fallo (AUD-VAR-03, explicado arriba)
npx vitest run src/features/optimizer/alhaitham-a2.spec.ts \
               src/features/optimizer/alhaitham-a2-tope.spec.ts \
               src/features/optimizer/pasivas-en-finalstats.spec.ts \
               src/features/optimizer/zhongli-parity.spec.ts
# ultimo: 4 archivos, 20/20 en verde (un timeout onTaskUpdate del worker, no un fallo)
```

`npm run check:genres` puede fallar por `apps/web/src/features/optimizer/fixtures/good.json`
(sesión 1, sin trackear en el momento de escribir esto). No es de este bloque.
