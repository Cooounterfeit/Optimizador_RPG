import { z } from 'zod';

import { CodexSchema } from './codex.js';

/**
 * Un parametro de talento con nombre.
 *
 * `values` tiene 15 posiciones (niveles 1..15). `unit` importa: confundir
 * porcentaje con plano multiplica o divide el dano por 100.
 */
export const TalentParamSchema = z.object({
  id: z.union([z.string(), z.number()]),
  param: z.string(),
  unit: z.enum(['percent', 'flat']),
  format: z.string().optional(),
  template: z.string().optional(),
  values: z.array(z.number()).nullable(),
});

/**
 * El `id` es la clave real del personaje, no el nombre.
 *
 * Existe por un caso concreto: 14 personajes se llaman "Traveler" (uno por
 * elemento). Emparejar por nombre los confunde a todos; el id los distingue.
 * El nombre visible se puede traducir y cambiar; el id no.
 */
export const TalentsEntrySchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  name: z.string(),
  abilities: z.record(
    z.string(),
    z.object({ name: z.string(), params: z.array(TalentParamSchema) }),
  ),
  source: z.string().nullable().optional(),
});

export const TalentsDatasetSchema = z.object({
  source: z.unknown().optional(),
  generatedAt: z.string().optional(),
  count: z.number(),
  entries: z.array(TalentsEntrySchema),
});

export const ConstellationsDatasetSchema = z.object({
  source: z.unknown().optional(),
  generatedAt: z.string().optional(),
  count: z.number(),
  entries: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).optional(),
      name: z.string(),
      levels: z.record(z.string(), z.object({ name: z.string(), description: z.string() })),
    }),
  ),
});

/**
 * Personajes: ficha y stats base. Las habilidades y constelaciones van en sus
 * propios archivos para que la app baje solo lo que abre.
 */
export const CharactersDatasetSchema = z.object({
  source: z.unknown().optional(),
  generatedAt: z.string().optional(),
  count: z.number(),
  entries: z.array(
    z.object({
      id: z.union([z.string(), z.number()]),
      name: z.string(),
      element: z.string().nullable().optional(),
      weaponType: z.string().nullable().optional(),
      rarity: z.number().nullable().optional(),
      /**
       * `hp`/`atk`/`def` y las `curve_*`. Las curvas son el NOMBRE que da la
       * fuente (`GROW_CURVE_HP_S5`), no un numero: el escalado por nivel lo
       * resuelve quien lo necesite.
       */
      base: z.record(z.string(), z.union([z.number(), z.string(), z.null()])),
    }),
  ),
});

export const ArtifactsDatasetSchema = z.object({
  source: z.unknown().optional(),
  generatedAt: z.string().optional(),
  count: z.number(),
  entries: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).optional(),
      name: z.string(),
      rarity: z.array(z.number()),
      /** Sin lore: solo los dos bonos, que es lo que usa el optimizador. */
      bonuses: z.object({ two: z.string(), four: z.string() }),
    }),
  ),
});

export const WeaponsDatasetSchema = z.object({
  source: z.unknown().optional(),
  generatedAt: z.string().optional(),
  count: z.number(),
  entries: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).optional(),
      name: z.string(),
      rarity: z.number().nullable(),
      type: z.string().nullable(),
      baseAtk: z.number().nullable(),
      /**
       * `curveAtk` es el NOMBRE de la curva de crecimiento del ataque base
       * (`GROW_CURVE_ATTACK_301`). Antes se publicaba un `value` fijo, y un arma
       * a nivel 1 pesaba como una a 90.
       */
      curveAtk: z.string().nullable().optional(),
      mainStat: z.object({
        type: z.string().nullable(),
        value: z.number().nullable().optional(),
        curve: z.string().nullable().optional(),
        text: z.string().nullable().optional(),
      }),
      effectName: z.string(),
      /**
       * Los refinamientos. En la fuente actual el texto trae sus numeros dentro
       * y no se separan; en otras vienen en `values`. Se aceptan las dos formas
       * porque el esquema describe lo que hay, no lo que uno espera.
       */
      refinements: z.record(
        z.string(),
        z.object({
          description: z.string(),
          values: z.array(z.string()).optional(),
        }),
      ),
    }),
  ),
});

/**
 * Registro `kind -> esquema`.
 *
 * Vive aqui y no en `shared-types` a proposito: el contrato de la plantilla
 * declara `kind` como texto libre, y es este registro quien decide que tipos
 * existen de verdad. Asi anadir un tipo (traducciones, catalogo) no obliga a
 * cambiar el esquema de la plantilla, y una plantilla que declare un `kind`
 * desconocido sigue siendo valida: simplemente no se descarga.
 *
 * POR QUE ESTAN LOS CUATRO: una plantilla que apunte a un `kind` sin esquema no
 * falla, se ignora sin decir nada. Declarar el puntero y no registrarlo seria
 * crear exactamente esa clase de fallo mudo: el dataset esta ahi, la plantilla
 * lo enlaza y la app nunca lo usa.
 */
export const DATASET_SCHEMAS: Record<string, z.ZodType> = {
  codex: CodexSchema,
  characters: CharactersDatasetSchema,
  talents: TalentsDatasetSchema,
  constellations: ConstellationsDatasetSchema,
  artifacts: ArtifactsDatasetSchema,
  weapons: WeaponsDatasetSchema,
};

/** Tipos de dataset que esta version de la app sabe leer. */
export const DATASET_KINDS = Object.keys(DATASET_SCHEMAS);

export function datasetSchema(kind: string): z.ZodType | undefined {
  return DATASET_SCHEMAS[kind];
}
