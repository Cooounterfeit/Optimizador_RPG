import { useState, type FormEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { errorClass } from '../../components/ui/form';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import { editorCopy } from './copy';
import {
  ProfileFields,
  emptyProfileDraft,
  profileDraftFrom,
  profileFrom,
  profileProblem,
  type ProfileDraft,
} from './ProfileFields';

/**
 * Editar un personaje
 * ===================
 * En el sitio de la fila, como `StatEditRow`. El id no cambia: el equipo
 * guardado en el navegador y las pruebas de la plantilla lo referencian.
 */
interface ProfileEditRowProps {
  id: string;
  onDone: (message?: string) => void;
}

export function ProfileEditRow({ id, onDone }: ProfileEditRowProps) {
  const { template, saveTemplate } = useOptimizerWorkspace();
  const profile = template?.baseProfiles.find((entry) => entry.id === id);

  const [draft, setDraft] = useState<ProfileDraft>(() =>
    template && profile ? profileDraftFrom(profile, template) : emptyProfileDraft(),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!template || !profile) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!template || !profile) return;
    setError(null);

    const problem = profileProblem(draft, template, id);
    if (problem) {
      setError(problem);
      return;
    }

    setPending(true);
    try {
      await saveTemplate({
        ...template,
        baseProfiles: template.baseProfiles.map((entry) =>
          entry.id === id ? profileFrom(id, draft, template, entry) : entry,
        ),
      });
      onDone(editorCopy.profiles.updated);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : editorCopy.profiles.failed);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="border border-border-strong bg-card px-4 py-4">
      {error ? (
        <p className={errorClass} role="alert">
          {error}
        </p>
      ) : null}

      <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
        {editorCopy.profiles.editing} <span className="normal-case">{profile.id}</span>
      </p>

      <ProfileFields
        idPrefix={`edit-profile-${id}`}
        template={template}
        draft={draft}
        onChange={setDraft}
        autoFocus
      />

      <div className="mt-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {editorCopy.profiles.save}
        </Button>
        <button
          type="button"
          onClick={() => onDone()}
          className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {editorCopy.profiles.cancel}
        </button>
      </div>
    </form>
  );
}
