import { useState } from 'react';

import { formulaVariables } from '@zenith/core-engine';
import type { ObjectiveDef } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId, replaceById, removeById, trimmed } from './block-utils';
import { editorCopy } from './copy';
import { knownVariables } from './known-variables';

/**
 * Crear un objetivo
 * =================
 * El numero que el motor maximiza. Sin uno no hay nada que buscar.
 *
 * La formula se escribe como texto y se valida AL GUARDAR, no al teclear: un
 * `parseFormula` por pulsacion marcaria en rojo una formula a medio escribir,
 * que es la mitad de las que se escriben. El error que se muestra viene del
 * propio analizador del motor, con la posicion y la variable desconocida, que
 * es mejor mensaje que cualquier validacion propia.
 *
 * El campo `monotonic` se explica en el formulario porque su nombre engania:
 * no es "la formula tiene que subir", es una pista para el motor que ademas
 * activa un aviso si resulta ser falsa.
 */

interface ObjectiveDraft {
  name: string;
  description: string;
  kind: 'linear' | 'nonlinear';
  formula: string;
  monotonic: boolean;
  unit: string;
  decimals: string;
}

const empty = (): ObjectiveDraft => ({
  name: '',
  description: '',
  kind: 'nonlinear',
  formula: '',
  monotonic: false,
  unit: '',
  decimals: '',
});

const fromObjective = (objective: ObjectiveDef): ObjectiveDraft => ({
  name: objective.name,
  description: objective.description,
  kind: objective.kind,
  formula: objective.formula,
  monotonic: objective.monotonic === true,
  unit: objective.unit ?? '',
  decimals: objective.decimals === undefined ? '' : String(objective.decimals),
});

/** Errores de formula detectables antes de guardar. */
function formulaProblem(formula: string, known: ReadonlySet<string>): string | null {
  if (!formula.trim()) return editorCopy.objectives.formulaRequired;
  let vars: string[];
  try {
    vars = formulaVariables(formula);
  } catch (cause) {
    return cause instanceof Error ? cause.message : editorCopy.objectives.formulaBad;
  }
  const unknown = vars.filter((name) => !known.has(name));
  return unknown.length ? editorCopy.objectives.unknownVars.replace('{names}', unknown.join(', ')) : null;
}

const objectiveFrom = (id: string, draft: ObjectiveDraft): ObjectiveDef => {
  const decimals = Number(draft.decimals);
  return {
    id,
    name: draft.name.trim(),
    description: draft.description.trim(),
    kind: draft.kind,
    formula: draft.formula.trim(),
    ...(draft.monotonic ? { monotonic: true } : {}),
    ...(trimmed(draft.unit) ? { unit: draft.unit.trim() } : {}),
    ...(Number.isFinite(decimals) && draft.decimals.trim() !== '' ? { decimals } : {}),
  };
};

function ObjectiveFields({
  draft,
  onChange,
  idPrefix,
}: {
  draft: ObjectiveDraft;
  onChange: (next: ObjectiveDraft) => void;
  idPrefix: string;
}) {
  return (
    <>
      <div>
        <label className={labelClass} htmlFor={`${idPrefix}-name`}>
          {editorCopy.stats.name}
        </label>
        <input
          id={`${idPrefix}-name`}
          className={fieldClass}
          value={draft.name}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>

      <div className="mt-4">
        <label className={labelClass} htmlFor={`${idPrefix}-formula`}>
          {editorCopy.objectives.formula}
        </label>
        <input
          id={`${idPrefix}-formula`}
          className={`${fieldClass} font-mono`}
          value={draft.formula}
          placeholder="totalAtk * critMult"
          onChange={(event) => onChange({ ...draft, formula: event.target.value })}
        />
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          {editorCopy.objectives.formulaHint}
        </p>
      </div>

      <details className="mt-4">
        <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          {editorCopy.stats.more}
        </summary>

        <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          <div>
            <label className={labelClass} htmlFor={`${idPrefix}-kind`}>
              {editorCopy.objectives.kind}
            </label>
            <select
              id={`${idPrefix}-kind`}
              className={fieldClass}
              value={draft.kind}
              onChange={(event) =>
                onChange({ ...draft, kind: event.target.value as ObjectiveDraft['kind'] })
              }
            >
              <option value="nonlinear">{editorCopy.objectives.kindNonlinear}</option>
              <option value="linear">{editorCopy.objectives.kindLinear}</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor={`${idPrefix}-unit`}>
              {editorCopy.objectives.unit}
            </label>
            <input
              id={`${idPrefix}-unit`}
              className={fieldClass}
              value={draft.unit}
              placeholder="%"
              onChange={(event) => onChange({ ...draft, unit: event.target.value })}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={`${idPrefix}-decimals`}>
              {editorCopy.objectives.decimals}
            </label>
            <input
              id={`${idPrefix}-decimals`}
              type="number"
              min={0}
              max={6}
              className={fieldClass}
              value={draft.decimals}
              onChange={(event) => onChange({ ...draft, decimals: event.target.value })}
            />
          </div>
        </div>

        <div className="mt-3">
          <label className={labelClass} htmlFor={`${idPrefix}-desc`}>
            {editorCopy.objectives.description}
          </label>
          <input
            id={`${idPrefix}-desc`}
            className={fieldClass}
            value={draft.description}
            onChange={(event) => onChange({ ...draft, description: event.target.value })}
          />
        </div>

        {/*
          `aria-label` explicito ademas del texto visible.
          La regla de Sonar (S6853) no ve texto accesible cuando va dentro de
          `<span>` anidados: aqui el nombre y la ayuda estan en dos spans, asi
          que lo marcaba como "unlabeled". El texto se queda porque es lo que
          lee el jugador; el atributo solo hace explicito el nombre accesible.
        */}
        <label
          className="mt-4 flex items-start gap-2 text-[13px]"
          aria-label={editorCopy.objectives.monotonic}
        >
          <input
            type="checkbox"
            className="mt-1"
            checked={draft.monotonic}
            onChange={(event) => onChange({ ...draft, monotonic: event.target.checked })}
          />
          <span>
            <span className="font-medium">{editorCopy.objectives.monotonic}</span>
            <span className="block text-muted-foreground">{editorCopy.objectives.monotonicHint}</span>
          </span>
        </label>
      </details>
    </>
  );
}

export function ObjectivesEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ObjectiveDraft>(empty);
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    if (template.objectives.some((o) => o.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }
    const problem = formulaProblem(draft.formula, knownVariables(template));
    if (problem) {
      setError(problem);
      return;
    }

    const objective = objectiveFrom(
      freeId(name, template.objectives.map((entry) => entry.id)),
      draft,
    );

    if (await save({ ...template, objectives: [...template.objectives, objective] })) {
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
          {`${editorCopy.generic.add} ${editorCopy.objectives.noun}`}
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
      submitLabel={`${editorCopy.generic.submit} ${editorCopy.objectives.noun}`}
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
      <ObjectiveFields draft={draft} onChange={setDraft} idPrefix="new-objective" />
    </BlockForm>
  );
}

export function ObjectiveEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const objective = template?.objectives.find((entry) => entry.id === id);
  const [draft, setDraft] = useState<ObjectiveDraft>(() =>
    objective ? fromObjective(objective) : empty(),
  );

  if (!template || !objective) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const otros = template.objectives
      .filter((entry) => entry.id !== id)
      .map((entry) => entry.name.trim().toLowerCase());
    if (otros.includes(name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }
    const problem = formulaProblem(draft.formula, knownVariables(template));
    if (problem) {
      setError(problem);
      return;
    }

    if (await save({
      ...template,
      objectives: replaceById(template.objectives, id, objectiveFrom(id, draft)),
    })) {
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
      <ObjectiveFields draft={draft} onChange={setDraft} idPrefix={`edit-${id}`} />
    </BlockForm>
  );
}

export function ObjectiveDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();

  if (!template) return null;
  const objective = template.objectives.find((entry) => entry.id === id);
  if (!objective) return null;

  const last = template.objectives.length === 1;

  const confirm = async () => {
    if (await save({ ...template, objectives: removeById(template.objectives, id) })) {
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
        {editorCopy.generic.deleteTitle.replace('{name}', objective.name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {last ? editorCopy.objectives.deleteLast : editorCopy.objectives.deleteOk}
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
