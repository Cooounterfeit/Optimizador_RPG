import { useEffect, useRef, useState } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { errorClass } from '../../components/ui/form';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import { editorCopy } from './copy';

/**
 * Eliminar un personaje
 * =====================
 * Mismo criterio que `StatDeleteRow`: si no arrastra nada, el primer clic
 * borra. Hay que confirmar en dos casos:
 *
 * - Pruebas de la plantilla (`selfTests`) que corren con este personaje. Una
 *   prueba sin su personaje no se puede ejecutar, asi que se van con el.
 * - Es el ultimo personaje. No se bloquea, la plantilla es del autor, pero el
 *   solver deja de poder buscar y eso se dice antes.
 *
 * El equipo guardado para este personaje en el navegador no se toca: si el
 * autor recrea uno con el mismo nombre, recupera el id y su equipo.
 */
export const withoutProfile = (template: GameTemplate, id: string): GameTemplate => ({
  ...template,
  baseProfiles: template.baseProfiles.filter((profile) => profile.id !== id),
  ...(template.selfTests
    ? { selfTests: template.selfTests.filter((test) => test.profileId !== id) }
    : {}),
});

interface ProfileDeleteRowProps {
  id: string;
  onDone: (message?: string) => void;
}

export function ProfileDeleteRow({ id, onDone }: ProfileDeleteRowProps) {
  const { template, saveTemplate } = useOptimizerWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const fired = useRef(false);

  const profile = template?.baseProfiles.find((entry) => entry.id === id);
  const tests = (template?.selfTests ?? []).filter((test) => test.profileId === id);
  const last = template?.baseProfiles.length === 1;
  const needsConfirm = tests.length > 0 || last;

  useEffect(() => {
    if (!template || !profile || needsConfirm || fired.current) return;
    fired.current = true;
    saveTemplate(withoutProfile(template, id))
      .then(() => onDone(editorCopy.profiles.deleted))
      .catch(() => setError(editorCopy.profiles.deleteFailed));
    // Solo al montar: si no arrastra nada, el primer clic ya borra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!template || !profile) return null;

  if (!needsConfirm) {
    return (
      <p className="px-1 py-2.5 text-[13px] text-muted-foreground" role="status">
        {error ?? editorCopy.profiles.deletingNow}
      </p>
    );
  }

  const confirm = async () => {
    setPending(true);
    try {
      await saveTemplate(withoutProfile(template, id));
      onDone(tests.length > 0 ? editorCopy.profiles.deletedCascade : editorCopy.profiles.deleted);
    } catch {
      setError(editorCopy.profiles.deleteFailed);
      setPending(false);
    }
  };

  return (
    <div className="border-l-2 border-l-[oklch(0.68_0.15_25)] bg-card px-4 py-4">
      {error ? (
        <p className={errorClass} role="alert">
          {error}
        </p>
      ) : null}

      <p className="m-0 text-sm font-semibold">
        {editorCopy.profiles.deleteTitle.replace('{name}', profile.name)}
      </p>

      {tests.length > 0 ? (
        <>
          <p className="m-0 mt-1 text-[13px] text-muted-foreground">
            {editorCopy.profiles.deleteTests.replace('{n}', String(tests.length))}
          </p>
          <ul className="mt-1.5 space-y-1">
            {tests.map((test) => (
              <li key={test.name} className="text-[13px]">
                {test.name}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {last ? (
        <p
          className="mt-4 border-l-2 border-l-[oklch(0.80_0.11_72)] bg-raised px-4 py-3 text-[13px]"
          role="alert"
        >
          {editorCopy.profiles.deleteBreaks}
        </p>
      ) : null}

      <div className="mt-5 flex items-center gap-3">
        <Button type="button" variant="outline" onClick={() => void confirm()} disabled={pending}>
          {editorCopy.profiles.deleteConfirm}
        </Button>
        <button
          type="button"
          onClick={() => onDone()}
          className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {editorCopy.profiles.cancel}
        </button>
      </div>
    </div>
  );
}
