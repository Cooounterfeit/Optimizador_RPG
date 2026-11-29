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
}

export const emptyProfileDraft = (): ProfileDraft => ({ name: '', base: {} });

export const profileDraftFrom = (profile: BaseProfile, template: GameTemplate): ProfileDraft => ({
  name: profile.name,
  base: Object.fromEntries(
    template.stats
      .filter((stat) => typeof profile.base[stat.id] === 'number')
      .map((stat) => [stat.id, String(profile.base[stat.id])]),
  ),
});

/**
 * Lo que se guarda.
 *
 * `previous` conserva lo que este formulario no muestra: claves de `base` que
 * no son atributos (el nivel, entradas de curvas), `levelable`, `labels` y
 * `assetKey`. Las plantillas importadas los traen y editar el nombre no puede
 * borrarlos.
 */
export function profileFrom(
  id: string,
  draft: ProfileDraft,
  template: GameTemplate,
  previous?: BaseProfile,
): BaseProfile {
  const statIds = new Set(template.stats.map((stat) => stat.id));
  const kept = Object.entries(previous?.base ?? {}).filter(([key]) => !statIds.has(key));
  const typed = Object.entries(draft.base)
    .filter(([key, raw]) => statIds.has(key) && raw.trim() !== '')
    .map(([key, raw]) => [key, Number(raw)] as const)
    .filter(([, value]) => Number.isFinite(value));

  return {
    ...previous,
    id,
    name: draft.name.trim(),
    base: Object.fromEntries([...kept, ...typed]),
  };
}

/** El primer valor base que no es un numero, si hay alguno. */
export const badValue = (draft: ProfileDraft): string | undefined =>
  Object.entries(draft.base).find(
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
  autoFocus?: boolean;
}

export function ProfileFields({
  idPrefix,
  template,
  draft,
  onChange,
  autoFocus = false,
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
        autoFocus={autoFocus}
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
    </>
  );
}
