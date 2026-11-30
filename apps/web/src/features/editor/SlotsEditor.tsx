import { useState } from 'react';

import type { SlotDef } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId, replaceById, removeById } from './block-utils';
import { editorCopy } from './copy';

/**
 * Crear una ranura
 * ================
 * Una ranura es cada hueco de equipo del juego. El motor elige **una pieza por
 * ranura**, y por eso un juego sin ranuras no puede buscar.
 *
 * El id se deriva del nombre y no se pregunta: las piezas del inventario lo
 * referencian en su campo `slot`, y cambiarlo despues las dejaria huerfanas sin
 * un solo error.
 */

interface SlotDraft {
  name: string;
  optional: boolean;
}

const empty = (): SlotDraft => ({ name: '', optional: false });

export function SlotsEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SlotDraft>(empty);
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    if (template.slots.some((slot) => slot.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const id = freeId(name, template.slots.map((slot) => slot.id));
    const slot: SlotDef = {
      id,
      name,
      ...(draft.optional ? { optional: true } : {}),
    };

    if (await save({ ...template, slots: [...template.slots, slot] })) {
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
          {`${editorCopy.generic.add} ${editorCopy.slots.noun}`}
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
      submitLabel={`${editorCopy.generic.submit} ${editorCopy.slots.noun}`}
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
        <label className={labelClass} htmlFor="slot-name">
          {editorCopy.stats.name}
        </label>
        <input
          id="slot-name"
          className={fieldClass}
          value={draft.name}
          autoFocus
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          {editorCopy.generic.idHint}
        </p>
      </div>

      <label className="mt-4 flex items-start gap-2 text-[13px]">
        <input
          type="checkbox"
          className="mt-1"
          checked={draft.optional}
          /**
           * `aria-label` explicito ademas del texto visible: el texto esta en
           * `span` anidados y el analisis no lo asocia al control. El lector de
           * pantalla anuncia lo mismo que se ve.
           */
          aria-label={editorCopy.generic.optional}
          onChange={(event) => setDraft({ ...draft, optional: event.target.checked })}
        />
        <span>
          <span className="font-medium">{editorCopy.generic.optional}</span>
          <span className="block text-muted-foreground">
            {editorCopy.slots.optionalHint}
          </span>
        </span>
      </label>
    </BlockForm>
  );
}

/** Editar el nombre y la opcionalidad de una ranura, en el sitio de la fila. */
export function SlotEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const slot = template?.slots.find((entry) => entry.id === id);
  const [draft, setDraft] = useState<SlotDraft>(() => ({
    name: slot?.name ?? '',
    optional: slot?.optional === true,
  }));

  if (!template || !slot) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const otros = template.slots
      .filter((entry) => entry.id !== id)
      .map((entry) => entry.name.trim().toLowerCase());
    if (otros.includes(name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const next: SlotDef = {
      id,
      name,
      ...(draft.optional ? { optional: true } : {}),
    };
    if (await save({ ...template, slots: replaceById(template.slots, id, next) })) {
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
        <label className={labelClass} htmlFor={`slot-name-${id}`}>
          {editorCopy.stats.name}
        </label>
        <input
          id={`slot-name-${id}`}
          className={fieldClass}
          value={draft.name}
          autoFocus
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <p className="mt-1.5 text-[12px] text-muted-foreground">{editorCopy.generic.idHint}</p>
      </div>

      <label className="mt-4 flex items-start gap-2 text-[13px]">
        <input
          type="checkbox"
          className="mt-1"
          checked={draft.optional}
          /**
           * `aria-label` explicito ademas del texto visible: el texto esta en
           * `span` anidados y el analisis no lo asocia al control. El lector de
           * pantalla anuncia lo mismo que se ve.
           */
          aria-label={editorCopy.generic.optional}
          onChange={(event) => setDraft({ ...draft, optional: event.target.checked })}
        />
        <span>
          <span className="font-medium">{editorCopy.generic.optional}</span>
          <span className="block text-muted-foreground">{editorCopy.slots.optionalHint}</span>
        </span>
      </label>
    </BlockForm>
  );
}

/** Borrar una ranura, avisando de las piezas que se quedarian sin sitio. */
export function SlotDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();
  const { inventory } = useOptimizerWorkspace();

  if (!template) return null;
  const slot = template.slots.find((entry) => entry.id === id);
  if (!slot) return null;

  /**
   * Las piezas que solo caben en esta ranura. Se cuentan de verdad y no se
   * asume cero: una ranura borrada con piezas dentro deja esas piezas sin
   * sitio en el inventario del jugador, y el autor tiene que verlo antes.
   */
  const orphans = (inventory.items ?? []).filter(
    (item) => item.slot === id || (item.slots ?? []).includes(id),
  ).length;

  const confirm = async () => {
    if (await save({ ...template, slots: removeById(template.slots, id) })) {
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
        {editorCopy.generic.deleteTitle.replace('{name}', slot.name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {orphans === 0
          ? editorCopy.slots.deleteUnused
          : editorCopy.generic.deleteIntro.replace('{n}', String(orphans))}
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
