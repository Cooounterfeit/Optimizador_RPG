import { useState } from 'react';

import type { BaseProfile } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId, replaceById, removeById } from './block-utils';
import { editorCopy } from './copy';

/**
 * Crear un personaje (perfil base)
 * ================================
 * Con que valores parte antes de equiparse nada. Es lo que hace que la misma
 * plantilla sirva para varias clases o personajes sin duplicar las reglas.
 *
 * El formulario pide SOLO el nombre. El resto de valores nace en cero y se
 * editan despues, en la fila. La razon es que un juego con veinte estadisticas
 * convertiria el alta en un formulario de veinte campos, y el autor casi
 * siempre quiere crear el personaje y luego ajustarlo.
 */

interface ProfileDraft {
  name: string;
}

const empty = (): ProfileDraft => ({ name: '' });

export function ProfilesEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(empty);
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    if (template.baseProfiles.some((p) => p.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    /** Nace con toda clave de estadistica en cero, para que la hoja no salga vacia. */
    const base: Record<string, number> = {};
    for (const stat of template.stats) base[stat.id] = 0;

    const profile: BaseProfile = {
      id: freeId(name, template.baseProfiles.map((entry) => entry.id)),
      name,
      base,
    };

    if (await save({ ...template, baseProfiles: [...template.baseProfiles, profile] })) {
      setDraft(empty());
      setDone(editorCopy.generic.created);
      setOpen(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDone(null);
            setOpen(true);
          }}
        >
          {`${editorCopy.generic.add} ${editorCopy.profiles.noun}`}
        </Button>
        {done ? (
          <p className="m-0 text-[13px] text-muted-foreground" role="status">
            {done}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <BlockForm
      submitLabel={`${editorCopy.generic.submit} ${editorCopy.profiles.noun}`}
      pendingLabel={editorCopy.generic.pending}
      error={error}
      pending={pending}
      onSubmit={submit}
      onCancel={() => {
        setDraft(empty());
        setError(null);
        setOpen(false);
      }}
    >
      <div>
        <label className={labelClass} htmlFor="profile-name">
          {editorCopy.stats.name}
        </label>
        <input
          id="profile-name"
          className={fieldClass}
          value={draft.name}
          placeholder={editorCopy.profiles.newName}
          autoFocus
          onChange={(event) => setDraft({ name: event.target.value })}
        />
        <p className="mt-1.5 text-[12px] text-muted-foreground">{editorCopy.generic.idHint}</p>
      </div>
    </BlockForm>
  );
}

/**
 * Editar un personaje: nombre y todos sus valores base.
 *
 * La lista de campos es la union de las estadisticas declaradas y las claves
 * que ya tenga el perfil. Lo segundo importa: un juego puede tener valores base
 * que no son estadisticas (nivel, clase, marcas de tipo de arma) y sin ellos no
 * se podria editar la plantilla entera desde aqui.
 */
export function ProfileEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const profile = template?.baseProfiles.find((entry) => entry.id === id);
  const [name, setName] = useState(profile?.name ?? '');
  const [base, setBase] = useState<Record<string, number>>(() => ({ ...(profile?.base ?? {}) }));

  if (!template || !profile) return null;

  const statIds = template.stats.map((stat) => stat.id);
  const extras = Object.keys(base).filter((key) => !statIds.includes(key));
  const fields = [
    ...template.stats.map((stat) => ({ id: stat.id, name: stat.name })),
    ...extras.map((key) => ({ id: key, name: key })),
  ];

  const submit = async () => {
    const clean = name.trim();
    if (!clean) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const otros = template.baseProfiles
      .filter((entry) => entry.id !== id)
      .map((entry) => entry.name.trim().toLowerCase());
    if (otros.includes(clean.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const next: BaseProfile = { ...profile, name: clean, base };
    if (await save({ ...template, baseProfiles: replaceById(template.baseProfiles, id, next) })) {
      onDone(editorCopy.generic.updated);
    }
  };

  return (
    <BlockForm
      submitLabel={editorCopy.generic.save}
      pendingLabel={editorCopy.generic.pending}
      editing={id}
      error={error}
      pending={pending}
      onSubmit={submit}
      onCancel={() => onDone()}
    >
      <div>
        <label className={labelClass} htmlFor={`profile-name-${id}`}>
          {editorCopy.stats.name}
        </label>
        <input
          id={`profile-name-${id}`}
          className={fieldClass}
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      {fields.length === 0 ? (
        <p className="mt-4 text-[13px] text-muted-foreground">{editorCopy.profiles.noFields}</p>
      ) : (
        <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
          {fields.map((field) => (
            <label key={field.id} className="block">
              <span className="mb-1 block text-[12px] text-muted-foreground">{field.name}</span>
              <input
                type="number"
                aria-label={field.name}
                className={fieldClass}
                value={base[field.id] ?? 0}
                onChange={(event) =>
                  setBase({ ...base, [field.id]: Number(event.target.value) })
                }
              />
            </label>
          ))}
        </div>
      )}
    </BlockForm>
  );
}

export function ProfileDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();

  if (!template) return null;
  const profile = template.baseProfiles.find((entry) => entry.id === id);
  if (!profile) return null;

  const confirm = async () => {
    if (await save({ ...template, baseProfiles: removeById(template.baseProfiles, id) })) {
      onDone(editorCopy.generic.deleted);
    }
  };

  return (
    <div className="border-l-2 border-l-[oklch(0.68_0.15_25)] bg-card px-4 py-4">
      {error ? (
        <p className="mb-4 text-[12.5px] text-[oklch(0.78_0.16_25)]" role="alert">
          {error}
        </p>
      ) : null}
      <p className="m-0 text-sm font-semibold">
        {editorCopy.generic.deleteTitle.replace('{name}', profile.name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {template.baseProfiles.length > 1
          ? editorCopy.profiles.deleteOk
          : editorCopy.profiles.deleteLast}
      </p>
      <div className="mt-5 flex items-center gap-3">
        <Button type="button" variant="outline" onClick={() => void confirm()} disabled={pending}>
          {editorCopy.generic.deleteConfirm}
        </Button>
        <button
          type="button"
          onClick={() => onDone()}
          className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {editorCopy.stats.cancel}
        </button>
      </div>
    </div>
  );
}
