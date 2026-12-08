# `(1/2)` y `(2/2)` no son dos mitades: son los dos términos del escalado

Fecha: 2026-12-08 (rev. 2 — la rev. 1 estaba mal).

## Lo que creía, y era falso

La rev. 1 decía que el dataset **no trae** el segundo coeficiente y que había que modificarlo.
**Era falso.** El dato está ahí desde el principio; lo estaba leyendo mal.

## La prueba

`talents.json` de Alhaitham, habilidad `skill`, en orden de `index`:

```
[0] param1  Rush Attack DMG (1/2)  = 1.936
[1] param2  Rush Attack DMG (2/2)  = 1.5488
[2] param3  Projection Attack Interval = 1.6
[3] param4  1-Mirror Projection Attack DMG (1/2) = 0.672
[4] param5  1-Mirror Projection Attack DMG (2/2) = 1.344
```

Y el `template` de cada uno:

```
{param1:F1P} ATK+{param2:F1P} Elemental Mastery
{param4:F1P} ATK+{param5:F1P} Elemental Mastery
```

El código de GO lee **exactamente esos mismos índices**:

```js
rushDmgAtk: skillParam_gen.skill[++s],     // param1 = 1.936    ATK
rushDmgEm:  skillParam_gen.skill[++s],     // param2 = 1.5488   EM
atkInterval: skillParam_gen.skill[++s][0], // param3
mirrorDmgAtk: skillParam_gen.skill[++s],   // param4 = 0.672    ATK
mirrorDmgEm:  skillParam_gen.skill[++s],   // param5 = 1.344    EM
```

**La correspondencia es uno a uno.** El sufijo `(1/2)` / `(2/2)` que puso el extractor es una
etiqueta engañosa: no significa "primera mitad y segunda mitad de un ataque", significa
**"coeficiente de ATK y coeficiente de EM del mismo golpe"**.

## Qué está mal entonces

No el dataset. **Nuestro modelo.**

`TalentVar` tiene un `scaling: 'atk' | 'hp' | 'def' | 'em'` — **uno solo**. Y el clasificador, al
ver "Elemental Mastery" en el template, devuelve `'em'` y descarta el término de ATK. Con dos
parámetros que en realidad son los dos sumandos de la misma fórmula, el motor los trata como
golpes independientes.

## Alcance medido

Parámetros de **daño** cuyo template declara dos stats sumados:

| | |
|---|---|
| Parámetros | **52** |
| Personajes | **10**: Nahida, Alhaitham, Dehya, Freminet, Chiori, Sethos, Lauma, Nefer, Illuga, Mitya |
| Combinaciones | `ATK + EM` (Alhaitham, Nahida), `ATK + Max HP` (Dehya), y otras |

Hay otros 122 parámetros con el mismo patrón que son **curas y escudos**
(`{param3:F2P} ATK+{param4:I}`), donde el segundo término es un valor plano. Esos no son daño.

## HECHO (2026-12-08)

Implementado y probado:

- `terminosDeTemplate()` lee los términos del template: `{param4:...} ATK` → ATK,
  `{param5:...} Elemental Mastery` → EM. 8 casos en `terminos-template.spec.ts`.
- `TalentVar.terms` lleva los sumandos. `scaling` se queda como el primero, por compatibilidad.
- `formulaDeGolpe` escribe `(totalAtk * ctx_param4 + emTotal * ctx_param5)` — con paréntesis,
  para que el crítico multiplique a la **suma**.
- El golpe **no se duplica**: `param4` y `param5` son el mismo ataque. La clave de deduplicación
  incluye la habilidad; sin eso, el Rush (`skill`) y la definitiva (`burst`) colisionaban porque
  cada habilidad numera sus parámetros desde uno, y **el burst desaparecía del selector**.

**Medido con Alhaitham** (nivel 80, asc 6, talentos 8/9/9, equipo del GOOD):
ATK 1316,09, EM 226,5 → Rush Attack **7294,87**, proyección **2991,75**. La proporción 2,44
coincide con los coeficientes (1,936 / 0,672 = 2,88) una vez aplicado el bono de dano.

Mutaciones comprobadas: sin paréntesis, el test falla; sin deduplicar, salen 2 objetivos para
un golpe; sin incluir la habilidad en la clave, el burst desaparece.

## El arreglo, sin tocar el dataset ni el motor

1. **Emparejar los dos coeficientes.** Cuando el `template` de un parámetro nombra otro `param`
   con un stat distinto, el segundo no es un golpe: es el otro sumando. Se leen por el texto, que
   ya los nombra: `{param4:F1P} ATK+{param5:F1P} Elemental Mastery`.
2. **`scaling` pasa a admitir una suma.** El objetivo ya es una fórmula; solo cambia su base:
   `0.672 * totalAtk + 1.344 * emTotal` en vez de `totalAtk * ctx_param4`.

Toca `libs/shared-types` (`ScalingStat` → expresión) y `libs/datasets` (`talent-vars.ts`).
**No toca `libs/core-engine`.**

## Lo que esto corrige de lo que dije

- "Hay que regenerar el dataset" → **falso**. El dato está.
- "Falta un coeficiente" → falso; hay **dos**, y el modelo solo admite uno.
- Mi "16,3 % de error a EM 400" medía otra cosa. El error real de Alhaitham es que **el término
  de ATK desaparece por completo**, no que falte un porcentaje pequeño.

## Mientras tanto

- Los golpes de Alhaitham **se calculan mal** y no se declaran como buenos. La A2 está declarada
  pero no se puede validar contra nada hasta arreglar esto.
- El mecanismo `dmgBonus` y la sintaxis `skill:projection` **sí funcionan** y están probados.
- Los personajes con escalado de un solo stat no están afectados.
