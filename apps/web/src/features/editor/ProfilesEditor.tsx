import { useState, type FormEvent } from 'react';

import { Button } from '../../components/ui/Button';
import { errorClass } from '../../components/ui/form';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import type { RowDone } from './block-editors';
import { editorCopy } from './copy';
import {
  ProfileFields,
  emptyProfileDraft,
  profileFrom,
  profileProblem,
  type ProfileDraft,
} from './ProfileFields';
import { suggestStatId } from './stat-id';

/**
 * Crear un personaje
 * ==================
 * Sin al menos un personaje el solver no puede buscar: es la base sobre la que
 * se suma el equipo. Hasta ahora solo existian los que traian las plantillas
 * del catalogo, asi que un juego creado desde cero (CFG-05) nacia sin poder
 * usarse.
 *
 * El id se deriva del nombre con `suggestStatId`, como el de un atributo. No
 * hace falta que sea una variable, pero tiene que ser unico y estable, y esa
 * funcion ya resuelve las dos cosas.
 */
export function ProfilesEditor({ onDone }: { onDone: RowDone }) {
  const { template, saveTemplate } = useOptimizerWorkspace();

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(emptyProfileDraft);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!template) return null;

  const close = () => {
    setDraft(emptyProfileDraft());
    setError(null);
    setOpen(false);
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!template) return;
    setError(null);

    const problem = profileProblem(draft, template);
    if (problem) {
      setError(problem);
      return;
    }

    const id = suggestStatId(
      draft.name.trim(),
      'flat',
      template.baseProfiles.map((profile) => profile.id),
    );

    setPending(true);
    try {
      await saveTemplate({
        ...template,
        baseProfiles: [...template.baseProfiles, profileFrom(id, draft, template)],
      });
      onDone(editorCopy.profiles.created);
      close();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : editorCopy.profiles.failed);
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onDone();
            setOpen(true);
          }}
        >
          {editorCopy.profiles.add}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-3 border border-border bg-card px-4 py-4">
      {error ? (
        <p className={errorClass} role="alert">
          {error}
        </p>
      ) : null}

      <ProfileFields
        idPrefix="profile"
        template={template}
        draft={draft}
        onChange={setDraft}
        autoFocus
      />

      <div className="mt-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? editorCopy.profiles.pending : editorCopy.profiles.submit}
        </Button>
        <button
          type="button"
          onClick={close}
          className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {editorCopy.profiles.cancel}
        </button>
      </div>
    </form>
  );
}
