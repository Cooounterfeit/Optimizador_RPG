import { useState } from 'react';

import type { EnemiesDef, Enemy } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId, replaceById, removeById } from './block-utils';
import { editorCopy } from './copy';

/**
 * Crear un enemigo con nombre
 * ===========================
 * Un Warden, un jugador con Netherite Proteccion IV, un Moon Lord. Cada uno es
 * un conjunto de valores del contexto con un nombre, para que el jugador elija
 * de un desplegable en vez de recordar que defensa tiene un Warden.
 *
 * El formulario solo ofrece las claves de contexto que la plantilla ya declara.
 * Es deliberado: un enemigo no inventa variables, las rellena. Un preset que
 * apuntara a un id inexistente se ignoraria al aplicarse, y el jugador veria un
 * numero distinto del que cree — por eso el validador tambien lo avisa.
 */

interface EnemyDraft {
  name: string;
  stats: Record<string, string>;
}

const empty = (keys: string[]): EnemyDraft => ({
  name: '',
  stats: Object.fromEntries(keys.map((key) => [key, '0'])),
});

const fromEnemy = (enemy: Enemy, keys: string[]): EnemyDraft => ({
  name: enemy.name,
  stats: Object.fromEntries(keys.map((key) => [key, String(enemy.stats?.[key] ?? 0)])),
});

/** Los campos de valores: uno por clave de contexto declarada. */
function StatFields({
  draft,
  keys,
  labels,
  onChange,
  idPrefix,
}: {
  draft: EnemyDraft;
  keys: string[];
  labels: Record<string, string>;
  onChange: (next: EnemyDraft) => void;
  idPrefix: string;
}) {
  if (keys.length === 0) {
    return (
      <p className="mt-4 text-[13px] text-muted-foreground">{editorCopy.enemies.noContext}</p>
    );
  }
  return (
    <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
      {keys.map((key) => (
        <div key={key}>
          <label className={labelClass} htmlFor={`${idPrefix}-${key}`}>
            {labels[key] ?? key}
          </label>
          <input
            id={`${idPrefix}-${key}`}
            type="number"
            aria-label={labels[key] ?? key}
            className={fieldClass}
            value={draft.stats[key] ?? '0'}
            onChange={(event) =>
              onChange({ ...draft, stats: { ...draft.stats, [key]: event.target.value } })
            }
          />
        </div>
      ))}
    </div>
  );
}

/** Convierte el borrador a lo que se guarda, sin valores rotos. */
const statsFrom = (draft: EnemyDraft, keys: string[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const key of keys) {
    const value = Number(draft.stats[key]);
    if (Number.isFinite(value)) out[key] = value;
  }
  return out;
};

export function EnemiesEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<EnemyDraft>(() => empty([]));
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const ctxValues = template.context?.values ?? {};
  const keys = Object.keys(ctxValues);
  const labels = Object.fromEntries(
    Object.entries(ctxValues).map(([key, value]) => [key, value.label]),
  );
  const current: EnemiesDef = template.enemies ?? { presets: [] };

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    if (current.presets.some((enemy) => enemy.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const enemy: Enemy = {
      id: freeId(name, current.presets.map((entry) => entry.id)),
      name,
      stats: statsFrom(draft, keys),
    };

    if (await save({ ...template, enemies: { ...current, presets: [...current.presets, enemy] } })) {
      setDraft(empty(keys));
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
            setDraft(empty(keys));
            setOpen(true);
          }}
        >
          {editorCopy.enemies.add}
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
      submitLabel={editorCopy.generic.submit}
      pendingLabel={editorCopy.generic.pending}
      error={error}
      pending={pending}
      onSubmit={submit}
      onCancel={() => {
        setDraft(empty(keys));
        setError(null);
        setOpen(false);
      }}
    >
      <div>
        <label className={labelClass} htmlFor="enemy-name">
          {editorCopy.stats.name}
        </label>
        <input
          id="enemy-name"
          className={fieldClass}
          value={draft.name}
          placeholder={editorCopy.enemies.namePlaceholder}
          autoFocus
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <StatFields
        draft={draft}
        keys={keys}
        labels={labels}
        onChange={setDraft}
        idPrefix="new-enemy"
      />
    </BlockForm>
  );
}

export function EnemyEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const current: EnemiesDef = template?.enemies ?? { presets: [] };
  const enemy = current.presets.find((entry) => entry.id === id);

  const ctxValues = template?.context?.values ?? {};
  const keys = Object.keys(ctxValues);
  const labels = Object.fromEntries(
    Object.entries(ctxValues).map(([key, value]) => [key, value.label]),
  );

  const [draft, setDraft] = useState<EnemyDraft>(() =>
    enemy ? fromEnemy(enemy, keys) : empty(keys),
  );

  if (!template || !enemy) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const otros = current.presets
      .filter((entry) => entry.id !== id)
      .map((entry) => entry.name.trim().toLowerCase());
    if (otros.includes(name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const next: Enemy = { ...enemy, name, stats: statsFrom(draft, keys) };
    if (
      await save({
        ...template,
        enemies: { ...current, presets: replaceById(current.presets, id, next) },
      })
    ) {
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
        <label className={labelClass} htmlFor={`enemy-name-${id}`}>
          {editorCopy.stats.name}
        </label>
        <input
          id={`enemy-name-${id}`}
          className={fieldClass}
          value={draft.name}
          autoFocus
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <StatFields
        draft={draft}
        keys={keys}
        labels={labels}
        onChange={setDraft}
        idPrefix={`edit-${id}`}
      />
    </BlockForm>
  );
}

/** Borrar un enemigo. No rompe ninguna formula: solo deja de ofrecerse. */
export function EnemyDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();

  if (!template) return null;
  const current: EnemiesDef = template.enemies ?? { presets: [] };
  const enemy = current.presets.find((entry) => entry.id === id);
  if (!enemy) return null;

  const confirm = async () => {
    if (
      await save({
        ...template,
        enemies: { ...current, presets: removeById(current.presets, id) },
      })
    ) {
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
        {editorCopy.generic.deleteTitle.replace('{name}', enemy.name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {editorCopy.enemies.deleteOk}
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
