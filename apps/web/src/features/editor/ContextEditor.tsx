import { useState } from 'react';

import type { ContextDef } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId } from './block-utils';
import { editorCopy } from './copy';

/**
 * Crear un valor de contexto
 * ==========================
 * Lo que se declara aqui es un numero que el jugador elige y que no cambia
 * durante la busqueda: la defensa del enemigo, el modo de critico, el nivel de
 * un talento. Las formulas lo ven como `ctx_<id>`.
 *
 * El rango no es decoracion: el motor recorta a el, asi que un valor declarado
 * fuera de rango se usa en el extremo en vez de romper la busqueda. Y es lo que
 * permite que un interruptor no necesite un tipo aparte: 0..1 ya es un
 * booleano.
 */

interface ValueDraft {
  id: string;
  label: string;
  def: string;
  min: string;
  max: string;
}

const empty = (): ValueDraft => ({ id: '', label: '', def: '0', min: '', max: '' });

const valuesOf = (def: ContextDef | undefined) => def?.values ?? {};
const conditionalsOf = (def: ContextDef | undefined) => def?.conditionals ?? {};

export function ContextEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'value' | 'switch'>('value');
  const [draft, setDraft] = useState<ValueDraft>(empty);
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const ctx = template.context ?? { values: {}, conditionals: {} };
  const taken = [...Object.keys(valuesOf(ctx)), ...Object.keys(conditionalsOf(ctx))];

  const submit = async () => {
    const label = draft.label.trim();
    if (!label) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const id = draft.id.trim() ? draft.id.trim() : freeId(label, taken);
    if (taken.includes(id)) {
      setError(editorCopy.context.idTaken);
      return;
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) {
      setError(editorCopy.context.badId);
      return;
    }

    if (kind === 'switch') {
      const next: ContextDef = {
        values: { ...valuesOf(ctx) },
        conditionals: {
          ...conditionalsOf(ctx),
          [id]: { label, default: draft.def === '1' ? 1 : 0 },
        },
      };
      if (await save({ ...template, context: next })) {
        setDraft(empty());
        setDone(editorCopy.generic.created);
        setOpen(false);
      }
      return;
    }

    const def = Number(draft.def);
    if (!Number.isFinite(def)) {
      setError(editorCopy.context.badNumber);
      return;
    }
    const min = draft.min.trim() === '' ? undefined : Number(draft.min);
    const max = draft.max.trim() === '' ? undefined : Number(draft.max);
    if (min !== undefined && !Number.isFinite(min)) {
      setError(editorCopy.context.badNumber);
      return;
    }
    if (max !== undefined && !Number.isFinite(max)) {
      setError(editorCopy.context.badNumber);
      return;
    }

    const next: ContextDef = {
      values: {
        ...valuesOf(ctx),
        [id]: {
          label,
          default: def,
          ...(min === undefined ? {} : { min }),
          ...(max === undefined ? {} : { max }),
        },
      },
      conditionals: { ...conditionalsOf(ctx) },
    };
    if (await save({ ...template, context: next })) {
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
          {editorCopy.context.addValue}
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
        setDraft(empty());
        setError(null);
        setOpen(false);
      }}
    >
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="radio"
            name="ctx-kind"
            checked={kind === 'value'}
            onChange={() => setKind('value')}
          />
          {editorCopy.context.kindValue}
        </label>
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="radio"
            name="ctx-kind"
            checked={kind === 'switch'}
            onChange={() => setKind('switch')}
          />
          {editorCopy.context.kindSwitch}
        </label>
      </div>

      <div className="mt-4">
        <label className={labelClass} htmlFor="ctx-label">
          {editorCopy.stats.name}
        </label>
        <input
          id="ctx-label"
          className={fieldClass}
          value={draft.label}
          autoFocus
          onChange={(event) => setDraft({ ...draft, label: event.target.value })}
        />
      </div>

      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
        <div>
          <label className={labelClass} htmlFor="ctx-id">
            {editorCopy.generic.idLabel}
          </label>
          <input
            id="ctx-id"
            className={`${fieldClass} font-mono`}
            value={draft.id}
            placeholder={editorCopy.context.idPlaceholder}
            onChange={(event) => setDraft({ ...draft, id: event.target.value })}
          />
        </div>

        {kind === 'value' ? (
          <>
            <div>
              <label className={labelClass} htmlFor="ctx-def">
                {editorCopy.context.defaultValue}
              </label>
              <input
                id="ctx-def"
                type="number"
                className={fieldClass}
                value={draft.def}
                onChange={(event) => setDraft({ ...draft, def: event.target.value })}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ctx-min">
                {editorCopy.context.min}
              </label>
              <input
                id="ctx-min"
                type="number"
                className={fieldClass}
                value={draft.min}
                onChange={(event) => setDraft({ ...draft, min: event.target.value })}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ctx-max">
                {editorCopy.context.max}
              </label>
              <input
                id="ctx-max"
                type="number"
                className={fieldClass}
                value={draft.max}
                onChange={(event) => setDraft({ ...draft, max: event.target.value })}
              />
            </div>
          </>
        ) : (
          <div>
            <label className={labelClass} htmlFor="ctx-on">
              {editorCopy.context.startOn}
            </label>
            <select
              id="ctx-on"
              className={fieldClass}
              value={draft.def}
              onChange={(event) => setDraft({ ...draft, def: event.target.value })}
            >
              <option value="0">{editorCopy.context.off}</option>
              <option value="1">{editorCopy.context.on}</option>
            </select>
          </div>
        )}
      </div>

      <p className="mt-3 text-[12px] text-muted-foreground">
        {kind === 'value' ? editorCopy.context.valueHint : editorCopy.context.switchHint}
      </p>
    </BlockForm>
  );
}

/**
 * Editar el valor por defecto y el rango.
 *
 * El id no se edita: las formulas lo nombran como `ctx_<id>`, y cambiarlo las
 * romperia sin un solo error. Es la misma decision que en las estadisticas.
 */
export function ContextEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const ctx = template?.context;
  const isValue = !!ctx?.values?.[id];
  const value = ctx?.values?.[id];
  const cond = ctx?.conditionals?.[id];

  const [label, setLabel] = useState(value?.label ?? cond?.label ?? '');
  const [def, setDef] = useState(String(value?.default ?? cond?.default ?? 0));
  const [min, setMin] = useState(value?.min === undefined ? '' : String(value.min));
  const [max, setMax] = useState(value?.max === undefined ? '' : String(value.max));

  if (!template || !ctx) return null;

  const submit = async () => {
    const clean = label.trim();
    if (!clean) {
      setError(editorCopy.generic.nameRequired);
      return;
    }

    if (isValue) {
      const num = Number(def);
      if (!Number.isFinite(num)) {
        setError(editorCopy.context.badNumber);
        return;
      }
      const next: ContextDef = {
        values: {
          ...valuesOf(ctx),
          [id]: {
            label: clean,
            default: num,
            ...(min.trim() === '' ? {} : { min: Number(min) }),
            ...(max.trim() === '' ? {} : { max: Number(max) }),
          },
        },
        conditionals: { ...conditionalsOf(ctx) },
      };
      if (await save({ ...template, context: next })) onDone(editorCopy.generic.updated);
      return;
    }

    const next: ContextDef = {
      values: { ...valuesOf(ctx) },
      conditionals: {
        ...conditionalsOf(ctx),
        [id]: { label: clean, default: def === '1' ? 1 : 0 },
      },
    };
    if (await save({ ...template, context: next })) onDone(editorCopy.generic.updated);
  };

  return (
    <BlockForm
      submitLabel={editorCopy.generic.save}
      pendingLabel={editorCopy.generic.pending}
      editing={isValue ? `ctx_${id}` : `cond_${id}`}
      error={error}
      pending={pending}
      onSubmit={submit}
      onCancel={() => onDone()}
    >
      <div>
        <label className={labelClass} htmlFor={`ctx-label-${id}`}>
          {editorCopy.stats.name}
        </label>
        <input
          id={`ctx-label-${id}`}
          className={fieldClass}
          value={label}
          autoFocus
          onChange={(event) => setLabel(event.target.value)}
        />
      </div>

      {isValue ? (
        <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
          <div>
            <label className={labelClass} htmlFor={`ctx-def-${id}`}>
              {editorCopy.context.defaultValue}
            </label>
            <input
              id={`ctx-def-${id}`}
              type="number"
              className={fieldClass}
              value={def}
              onChange={(event) => setDef(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={`ctx-min-${id}`}>
              {editorCopy.context.min}
            </label>
            <input
              id={`ctx-min-${id}`}
              type="number"
              className={fieldClass}
              value={min}
              onChange={(event) => setMin(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={`ctx-max-${id}`}>
              {editorCopy.context.max}
            </label>
            <input
              id={`ctx-max-${id}`}
              type="number"
              className={fieldClass}
              value={max}
              onChange={(event) => setMax(event.target.value)}
            />
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <label className={labelClass} htmlFor={`ctx-on-${id}`}>
            {editorCopy.context.startOn}
          </label>
          <select
            id={`ctx-on-${id}`}
            className={fieldClass}
            value={def}
            onChange={(event) => setDef(event.target.value)}
          >
            <option value="0">{editorCopy.context.off}</option>
            <option value="1">{editorCopy.context.on}</option>
          </select>
        </div>
      )}
    </BlockForm>
  );
}

/**
 * Borrar un valor de contexto.
 *
 * Se avisa de las formulas que lo usan: al borrarlo quedan con una variable que
 * ya no existe, y el motor las rechaza al validar. Ese es el aviso util.
 */
export function ContextDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();

  if (!template) return null;
  const ctx = template.context;
  if (!ctx) return null;

  const name = ctx.values?.[id]?.label ?? ctx.conditionals?.[id]?.label ?? id;
  const varName = ctx.values?.[id] ? `ctx_${id}` : `cond_${id}`;
  const users = [...template.derived, ...template.objectives].filter((entry) =>
    entry.formula.includes(varName),
  );
  const enemies = (template.enemies?.presets ?? []).filter((enemy) => id in (enemy.stats ?? {}));

  const confirm = async () => {
    const next: ContextDef = {
      values: Object.fromEntries(
        Object.entries(valuesOf(ctx)).filter(([key]) => key !== id),
      ),
      conditionals: Object.fromEntries(
        Object.entries(conditionalsOf(ctx)).filter(([key]) => key !== id),
      ),
    };
    if (await save({ ...template, context: next })) {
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
        {editorCopy.generic.deleteTitle.replace('{name}', name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {users.length === 0 && enemies.length === 0
          ? editorCopy.context.deleteUnused
          : editorCopy.context.deleteUsed
              .replace('{names}', users.map((entry) => entry.name).join(', ') || '—')
              .replace('{enemies}', enemies.map((entry) => entry.name).join(', ') || '—')}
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
