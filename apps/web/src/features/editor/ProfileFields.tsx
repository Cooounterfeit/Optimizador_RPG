import type { BaseProfile, GameTemplate } from '@zenith/shared-types';

import { fieldClass, labelClass } from '../../components/ui/form';

import { editorCopy } from './copy';
import { nameProblem, type NameProblem } from './name-rules';

/**
 * Los campos de un personaje
 * ==========================
 * Los comparten el alta y la edicion, igual que `StatFields` con los atributos.
 *
 * Un personaje es su estado ANTES del equipo: un nombre y un valor base por
 * atributo. El formulario pinta un campo por cada atributo de la plantilla, en
 * el orden de la plantilla, para que el autor no tenga que saber ids.
 *
 * Los valores se guardan como texto mientras se escriben: un campo numerico a
 * medio escribir ("-", "1.") no es un numero todavia, y forzarlo borraria lo que
 * el autor esta tecleando. Vacio significa "no definido", y el motor lo trata
 * como 0.
 */

export interface ProfileDraft {
  name: string;
  /** Por id de atributo. Solo las claves que son atributos de la plantilla. */
  base: Record<string, string>;
  /**
   * Claves de `base` que NO son atributos de la plantilla (nivel, `wt_*`,
   * entradas de curva).
   *
   * Viven aparte porque el formulario de atributos no las pinta, pero tienen que
   * poder verse y editarse: un juego que restringe armas por `wt_*` las usa en
   * cada formula, y dejarlas invisibles obliga a editar el JSON a mano. Se
   * conservan aunque el autor no las toque, igual que antes hacia `profileFrom`.
   */
  extra: Record<string, string>;
}

export const emptyProfileDraft = (): ProfileDraft => ({ name: '', base: {}, extra: {} });

export const profileDraftFrom = (profile: BaseProfile, template: GameTemplate): ProfileDraft => {
  const statIds = new Set(template.stats.map((stat) => stat.id));
  const base: Record<string, string> = {};
  const extra: Record<string, string> = {};

  /**
   * `base` es opcional: los numeros del personaje pueden venir de un dataset y
   * no estar en la plantilla todavia. Sin el `?? {}`, abrir a editar un perfil
   * sin hidratar lanzaba `Object.entries(undefined)`.
   */
  for (const [key, value] of Object.entries(profile.base ?? {})) {
    if (typeof value !== 'number') continue;
    if (statIds.has(key)) base[key] = String(value);
    else extra[key] = String(value);
  }

  return { name: profile.name, base, extra };
};

/**
 * Lo que se guarda.
 *
 * `previous` conserva lo que este formulario no muestra: `levelable`, `labels`
 * y `assetKey`. Las claves de `base` que no son atributos ya no se dan por
 * supuestas: vienen en `draft.extra`, porque el autor tiene que poder editarlas
 * (un juego con `wt_*` las necesita en cada formula).
 */
export function profileFrom(
  id: string,
  draft: ProfileDraft,
  template: GameTemplate,
  previous?: BaseProfile,
): BaseProfile {
  const statIds = new Set(template.stats.map((stat) => stat.id));
  const typed = Object.entries(draft.base)
    .filter(([key, raw]) => statIds.has(key) && raw.trim() !== '')
    .map(([key, raw]) => [key, Number(raw)] as const)
    .filter(([, value]) => Number.isFinite(value));
  const extra = Object.entries(draft.extra)
    .filter(([key, raw]) => !statIds.has(key) && raw.trim() !== '')
    .map(([key, raw]) => [key, Number(raw)] as const)
    .filter(([, value]) => Number.isFinite(value));

  return {
    ...previous,
    id,
    name: draft.name.trim(),
    base: Object.fromEntries([...extra, ...typed]),
  };
}

/** El primer valor base que no es un numero, si hay alguno. */
export const badValue = (draft: ProfileDraft): string | undefined =>
  Object.entries({ ...draft.extra, ...draft.base }).find(
    ([, raw]) => raw.trim() !== '' && !Number.isFinite(Number(raw)),
  )?.[0];

const NAME_MESSAGE: Record<NameProblem, string> = {
  required: editorCopy.profiles.nameRequired,
  tooLong: editorCopy.profiles.nameTooLong,
  badChars: editorCopy.profiles.nameChars,
  taken: editorCopy.profiles.nameTaken,
};

/** Lo que impide guardar este borrador, o `undefined` si nada. */
export function profileProblem(
  draft: ProfileDraft,
  template: GameTemplate,
  exceptId?: string,
): string | undefined {
  const taken = template.baseProfiles
    .filter((profile) => profile.id !== exceptId)
    .map((profile) => profile.name);
  const problem = nameProblem(draft.name, { taken });
  if (problem) return NAME_MESSAGE[problem];

  const bad = badValue(draft);
  if (bad) {
    const stat = template.stats.find((entry) => entry.id === bad);
    return editorCopy.profiles.notNumber.replace('{name}', stat?.name ?? bad);
  }
  return undefined;
}

interface ProfileFieldsProps {
  idPrefix: string;
  template: GameTemplate;
  draft: ProfileDraft;
  onChange: (next: ProfileDraft) => void;
}

export function ProfileFields({
  idPrefix,
  template,
  draft,
  onChange,
}: ProfileFieldsProps) {
  return (
    <>
      <label className={labelClass} htmlFor={`${idPrefix}-name`}>
        {editorCopy.profiles.name}
      </label>
      <input
        id={`${idPrefix}-name`}
        className={fieldClass}
        type="text"
        value={draft.name}
        onChange={(event) => onChange({ ...draft, name: event.target.value })}
        aria-describedby={`${idPrefix}-name-hint`}
      />
      <p id={`${idPrefix}-name-hint`} className="mt-1.5 text-[12px] text-muted-foreground">
        {editorCopy.profiles.nameHint}
      </p>

      <fieldset className="mt-4 border-0 p-0">
        <legend className={labelClass}>{editorCopy.profiles.base}</legend>
        <p className="mb-2 mt-0 text-[12px] text-muted-foreground">
          {template.stats.length > 0 ? editorCopy.profiles.baseHint : editorCopy.profiles.noStats}
        </p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
          {template.stats.map((stat) => (
            <div key={stat.id}>
              <label className="mb-1 block text-[12px]" htmlFor={`${idPrefix}-base-${stat.id}`}>
                {stat.name}
                {stat.unit === 'percent' ? ' (%)' : ''}
              </label>
              <input
                id={`${idPrefix}-base-${stat.id}`}
                className={fieldClass}
                type="text"
                inputMode="decimal"
                value={draft.base[stat.id] ?? ''}
                onChange={(event) =>
                  onChange({ ...draft, base: { ...draft.base, [stat.id]: event.target.value } })
                }
              />
            </div>
          ))}
        </div>
      </fieldset>

      {/*
        Claves de `base` que no son atributos: nivel, `wt_*`, entradas de curva.

        Se pintan porque el motor las usa: un personaje con `wt_bow: 1` solo
        puede llevar arcos, y sin verlas el autor no entiende de donde sale esa
        restriccion ni puede cambiarla sin editar el JSON a mano.
      */}
      {Object.keys(draft.extra).length > 0 ? (
        <fieldset className="mt-4 border-0 p-0">
          <legend className={labelClass}>{editorCopy.profiles.extra}</legend>
          <p className="mb-2 mt-0 text-[12px] text-muted-foreground">
            {editorCopy.profiles.extraHint}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
            {Object.keys(draft.extra).map((key) => (
              <div key={key}>
                <label className="mb-1 block text-[12px]" htmlFor={`${idPrefix}-extra-${key}`}>
                  {key}
                </label>
                <input
                  id={`${idPrefix}-extra-${key}`}
                  className={fieldClass}
                  type="text"
                  inputMode="decimal"
                  value={draft.extra[key] ?? ''}
                  onChange={(event) =>
                    onChange({ ...draft, extra: { ...draft.extra, [key]: event.target.value } })
                  }
                />
              </div>
            ))}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
