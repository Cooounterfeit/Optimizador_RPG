import { useState } from 'react';

import { formulaVariables } from '@zenith/core-engine';
import type { DerivedDef, GameTemplate } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId, replaceById, removeById, trimmed } from './block-utils';
import { editorCopy } from './copy';
import { knownVariables } from './known-variables';

/**
 * Crear un valor intermedio
 * =========================
 * Un numero calculado a partir de otros, para que el objetivo no tenga que
 * repetir la misma subexpresion. Es lo que hace legible una formula de dano:
 * `totalAtk * critMult * dmgBonus` en vez de quince terminos.
 *
 * La trampa de este bloque es el orden. El motor evalua los derivados en orden
 * topologico y **lanza si hay un ciclo**, asi que un valor no puede depender de
 * si mismo, ni directa ni indirectamente. Se comprueba aqui porque el mensaje
 * del motor llega despues de guardar y apunta al id, no a la fila que el autor
 * esta tocando.
 */

/**
 * Si `id` aparece en la formula de `formula`, siguiendo los derivados que ya
 * existen. Devuelve la cadena del ciclo o `null`.
 *
 * Se recorre con una pila en vez de confiar solo en `formulaVariables`: un
 * derivado puede depender de otro que a su vez depende del primero, y eso no se
 * ve en una sola formula.
 */
function cycleProblem(template: GameTemplate, id: string, formula: string): string | null {
  const byId = new Map(template.derived.map((entry) => [entry.id, entry]));
  const seen = new Set<string>();

  const reaches = (name: string): boolean => {
    if (name === id) return true;
    if (seen.has(name)) return false;
    seen.add(name);
    const next = byId.get(name);
    if (!next) return false;
    let vars: string[] = [];
    try {
      vars = formulaVariables(next.formula);
    } catch {
      return false;
    }
    return vars.some(reaches);
  };

  let vars: string[] = [];
  try {
    vars = formulaVariables(formula);
  } catch {
    return null;
  }
  return vars.some(reaches) ? editorCopy.derived.cycle : null;
}

/** Errores de formula detectables antes de guardar. */
function formulaProblem(template: GameTemplate, formula: string, selfId?: string): string | null {
  if (!formula.trim()) return editorCopy.derived.formulaRequired;
  let vars: string[];
  try {
    vars = formulaVariables(formula);
  } catch (cause) {
    return cause instanceof Error ? cause.message : editorCopy.derived.formulaBad;
  }
  const known = knownVariables(template);
  const unknown = vars.filter((name) => !known.has(name));
  if (unknown.length) {
    return editorCopy.derived.unknownVars.replace('{names}', unknown.join(', '));
  }
  return selfId ? cycleProblem(template, selfId, formula) : null;
}

interface DerivedDraft {
  name: string;
  formula: string;
  group: string;
  unit: string;
}

const empty = (): DerivedDraft => ({ name: '', formula: '', group: '', unit: '' });

const derivedFrom = (id: string, draft: DerivedDraft): DerivedDef => ({
  id,
  name: draft.name.trim(),
  formula: draft.formula.trim(),
  ...(trimmed(draft.group) ? { group: draft.group.trim() } : {}),
  ...(trimmed(draft.unit) ? { unit: draft.unit.trim() } : {}),
});

function DerivedFields({
  draft,
  onChange,
  idPrefix,
}: {
  draft: DerivedDraft;
  onChange: (next: DerivedDraft) => void;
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
          autoFocus
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>

      <div className="mt-4">
        <label className={labelClass} htmlFor={`${idPrefix}-formula`}>
          {editorCopy.derived.formula}
        </label>
        <input
          id={`${idPrefix}-formula`}
          className={`${fieldClass} font-mono`}
          value={draft.formula}
          placeholder="base_atk + atk"
          onChange={(event) => onChange({ ...draft, formula: event.target.value })}
        />
      </div>

      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
        <div>
          <label className={labelClass} htmlFor={`${idPrefix}-group`}>
            {editorCopy.stats.group}
          </label>
          <input
            id={`${idPrefix}-group`}
            className={fieldClass}
            value={draft.group}
            onChange={(event) => onChange({ ...draft, group: event.target.value })}
          />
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
      </div>
    </>
  );
}

export function DerivedEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DerivedDraft>(empty);
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    if (template.derived.some((d) => d.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }
    const problem = formulaProblem(template, draft.formula);
    if (problem) {
      setError(problem);
      return;
    }

    /**
     * Los derivados comparten espacio de nombres con las estadisticas: el motor
     * emite una colision si un id esta en los dos sitios.
     */
    const taken = [...template.stats.map((stat) => stat.id), ...template.derived.map((d) => d.id)];
    const derived = derivedFrom(freeId(name, taken), draft);

    if (await save({ ...template, derived: [...template.derived, derived] })) {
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
          {`${editorCopy.generic.add} ${editorCopy.derived.noun}`}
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
      submitLabel={`${editorCopy.generic.submit} ${editorCopy.derived.noun}`}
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
      <DerivedFields draft={draft} onChange={setDraft} idPrefix="new-derived" />
    </BlockForm>
  );
}

export function DerivedEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const derived = template?.derived.find((entry) => entry.id === id);
  const [draft, setDraft] = useState<DerivedDraft>(() => ({
    name: derived?.name ?? '',
    formula: derived?.formula ?? '',
    group: derived?.group ?? '',
    unit: derived?.unit ?? '',
  }));

  if (!template || !derived) return null;

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const otros = template.derived
      .filter((entry) => entry.id !== id)
      .map((entry) => entry.name.trim().toLowerCase());
    if (otros.includes(name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }
    const problem = formulaProblem(template, draft.formula, id);
    if (problem) {
      setError(problem);
      return;
    }

    if (await save({
      ...template,
      derived: replaceById(template.derived, id, derivedFrom(id, draft)),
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
      <DerivedFields draft={draft} onChange={setDraft} idPrefix={`edit-${id}`} />
    </BlockForm>
  );
}

/**
 * Borrar un valor intermedio.
 *
 * Se avisa de los objetivos y otros derivados que lo usan: al borrarlo quedan
 * con una variable que no existe, y el motor los rechaza al validar. Ese es el
 * aviso util, no un conteo abstracto.
 */
export function DerivedDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();

  if (!template) return null;
  const derived = template.derived.find((entry) => entry.id === id);
  if (!derived) return null;

  const users: string[] = [];
  for (const objective of template.objectives) {
    try {
      if (formulaVariables(objective.formula).includes(id)) users.push(objective.name);
    } catch {
      /* una formula rota la informa el validador, no este aviso */
    }
  }
  for (const other of template.derived) {
    if (other.id === id) continue;
    try {
      if (formulaVariables(other.formula).includes(id)) users.push(other.name);
    } catch {
      /* idem */
    }
  }

  const confirm = async () => {
    if (await save({ ...template, derived: removeById(template.derived, id) })) {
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
        {editorCopy.generic.deleteTitle.replace('{name}', derived.name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {users.length === 0
          ? editorCopy.derived.deleteUnused
          : editorCopy.derived.deleteUsed.replace('{names}', users.join(', '))}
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
