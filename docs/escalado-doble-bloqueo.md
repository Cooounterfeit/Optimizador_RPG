# Bloqueo: golpes que escalan con DOS estadísticas a la vez

Fecha: 2026-12-08. Detectado al montar la prueba del tope de la A2 de Alhaitham.

## El hecho

Los golpes de `skill` y `burst` de Alhaitham declaran esto en el dataset:

```
"{param1:F1P} ATK+{param2:F1P} Elemental Mastery"
```

O sea: **el daño es la suma de un porcentaje del ATK y un porcentaje del EM**. No es "escala
con EM" ni "escala con ATK": son las dos, sumadas.

El clasificador (`talent-scaling.ts`) busca "Elemental Mastery" en el texto, encuentra la
coincidencia y devuelve `'em'`, **tirando el término de ATK**.

## Qué consecuencias tiene

| | |
|---|---|
| Golpes afectados | **7 personajes** con algún golpe clasificado `em` |
| Alhaitham | sus 8 golpes de skill y 2 de burst, todos mal |
| Efecto | el daño escala solo con EM y **no con ATK** |

No es un porcentaje pequeño: en una build normal de Alhaitham el ATK domina el cálculo, así que
el número sale mal por completo. Es el error 62 otra vez: heredar un stat y perder el otro.

## Por qué no lo arreglo ahora

El modelo de un golpe tiene UN `scaling: 'atk' | 'hp' | 'def' | 'em'`. No hay forma de decir
"0,6 del ATK más 0,2 del EM". Expresarlo exige una fórmula de escalado, que es un cambio de
contrato en `libs/shared-types` y en el motor de objetivos.

Tres opciones:

### A. Extender el contrato: `scaling` como fórmula

```ts
scalingFormula?: string   // "0.6 * totalAtk + 0.2 * emTotal"
```

- Toca `libs/shared-types` y `talent-vars.ts` (para emitirla desde el texto).
- **No toca `libs/core-engine`**: el objetivo ya es una fórmula, solo cambiaría su base.
- Es la solución de verdad, y sirve para cualquier golpe de doble escalado.

### B. Elegir el término dominante y declarar el error

Para Alhaitham, usar ATK. Se pierde el término de EM, que con EM 400 son ~40 % del total.
**Error medido: grande.** No lo recomiendo.

### C. No ofrecer esos golpes como objetivo

Se marcan y no aparecen. Honesto pero inútil para el personaje.

**Recomendación:** A, cuando se aborde la curación de personajes. Es el mismo tipo de trabajo que
el `dmgBonus` que acabo de añadir, pero en el escalado base.

## Mientras tanto

- Los golpes de Alhaitham **se calculan mal** y no se declaran como buenos. La A2 está declarada
  pero no se puede validar contra nada hasta arreglar esto.
- El mecanismo `dmgBonus` y la sintaxis `skill:projection` **sí funcionan** y están probados;
  lo que falta es que la base del golpe esté bien.
- El resto de personajes con escalado simple (ATK, HP, DEF, EM por separado) no están afectados.

## Lo que esto invalida

Mi estimación de "16,3 % de error a EM 400 por no modelar la A2" partía de que el resto del
golpe estaba bien. **No lo estaba.** El error real de Alhaitham era mucho mayor, y por una causa
distinta de la que yo estaba mirando.
