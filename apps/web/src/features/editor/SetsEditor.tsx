import { useState } from 'react';

import type { SetDef, SetTier } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import { BlockForm, useBlockSave } from './BlockForm';
import { freeId, replaceById, removeById } from './block-utils';
import { editorCopy } from './copy';

/**
 * Crear un conjunto
 * =================
 * Un conjunto da bonos por llevar varias piezas de la misma familia. El motor
 * los detecta solo al armar la build, asi que aqui solo se declara que existe
 * y que da cada escalon.
 *
 * Un conjunto nace con su primer escalon porque uno sin escalones no hace nada:
 * es una entrada que ocupa sitio y no aporta. Se puede borrar o anadir mas
 * despues.
 */

interface TierDraft {
  pieces: number;
  label: string;
  effects: { statId: string; value: string }[];
  /**
   * Condicionales del contexto que este escalon enciende.
   *
   * Es lo que permite un conjunto que cambia la FORMULA ("con 4 piezas, el
   * critico cura") y no solo que suma stats. Un Maestro no escribe formulas
   * aqui: elige cual de los interruptores que ya declaro se enciende.
   */
  context: { key: string; on: boolean }[];
}

interface SetDraft {
  name: string;
  tiers: TierDraft[];
}

export const tierToDraft = (tier: SetTier): TierDraft => ({
  pieces: tier.pieces,
  label: tier.label,
  effects: Object.entries(tier.effects ?? {}).map(([statId, value]) => ({
    statId,
    value: String(value),
  })),
  context: Object.entries(tier.context ?? {}).map(([key, value]) => ({ key, on: value !== 0 })),
});

const emptyTier = (): TierDraft => ({ pieces: 2, label: '', effects: [], context: [] });

const empty = (): SetDraft => ({ name: '', tiers: [emptyTier()] });

/** Convierte el borrador a lo que se guarda, sin efectos vacios ni valores rotos. */
export const tiersFrom = (draft: SetDraft): SetTier[] =>
  draft.tiers
    .map((tier) => {
      const effects: Record<string, number> = {};
      for (const effect of tier.effects) {
        const value = Number(effect.value);
        if (effect.statId && Number.isFinite(value) && value !== 0) {
          effects[effect.statId] = value;
        }
      }
      /**
       * Los interruptores se guardan como 1/0. Solo se incluyen los encendidos:
       * un condicional a 0 es el estado por defecto y no hace falta escribirlo.
       */
      const context: Record<string, number> = {};
      for (const entry of tier.context) if (entry.on && entry.key) context[entry.key] = 1;
      return {
        pieces: Math.max(1, Math.floor(tier.pieces) || 1),
        label: tier.label.trim() || `${tier.pieces} pieces`,
        effects,
        ...(Object.keys(context).length ? { context } : {}),
      };
    })
    .sort((a, b) => a.pieces - b.pieces);

/** Editor de escalones, compartido entre el alta y la edicion. */
function TierFields({
  draft,
  onChange,
  statOptions,
  switchOptions,
  idPrefix,
}: {
  draft: SetDraft;
  onChange: (next: SetDraft) => void;
  statOptions: { id: string; name: string }[];
  /** Condicionales del contexto que el Maestro declaro, para encender aqui. */
  switchOptions: { id: string; name: string }[];
  idPrefix: string;
}) {
  const setTier = (index: number, next: TierDraft) =>
    onChange({ ...draft, tiers: draft.tiers.map((tier, i) => (i === index ? next : tier)) });

  return (
    <div className="mt-4">
      <p className={labelClass}>{editorCopy.sets.addTier}</p>
      {draft.tiers.map((tier, index) => (
        <div
          key={`${idPrefix}-tier-${index}`}
          className="mb-3 border-l-2 border-line pl-3"
        >
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="sr-only" htmlFor={`${idPrefix}-pieces-${index}`}>
                pieces
              </label>
              <input
                id={`${idPrefix}-pieces-${index}`}
                type="number"
                min={1}
                className={`${fieldClass} w-[74px]`}
                value={tier.pieces}
                onChange={(event) => setTier(index, { ...tier, pieces: Number(event.target.value) })}
              />
            </div>
            <span className="pb-2.5 text-[12px] text-muted-foreground">
              {editorCopy.sets.pieces}
            </span>
            <div className="min-w-[140px] flex-1">
              <label className="sr-only" htmlFor={`${idPrefix}-label-${index}`}>
                label
              </label>
              <input
                id={`${idPrefix}-label-${index}`}
                className={fieldClass}
                placeholder={editorCopy.sets.labelPlaceholder}
                value={tier.label}
                onChange={(event) => setTier(index, { ...tier, label: event.target.value })}
              />
            </div>
            {draft.tiers.length > 1 ? (
              <button
                type="button"
                className="pb-2.5 text-[12px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
                onClick={() =>
                  onChange({ ...draft, tiers: draft.tiers.filter((_, i) => i !== index) })
                }
              >
                {editorCopy.generic.delete}
              </button>
            ) : null}
          </div>

          {tier.effects.map((effect, effectIndex) => (
            <div key={`${idPrefix}-eff-${index}-${effectIndex}`} className="mt-2 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`${idPrefix}-stat-${index}-${effectIndex}`}>
                stat
              </label>
              <select
                id={`${idPrefix}-stat-${index}-${effectIndex}`}
                className={`${fieldClass} w-auto min-w-[150px]`}
                value={effect.statId}
                onChange={(event) =>
                  setTier(index, {
                    ...tier,
                    effects: tier.effects.map((entry, i) =>
                      i === effectIndex ? { ...entry, statId: event.target.value } : entry,
                    ),
                  })
                }
              >
                <option value="">{editorCopy.sets.effectStat}</option>
                {statOptions.map((stat) => (
                  <option key={stat.id} value={stat.id}>
                    {stat.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                aria-label={editorCopy.sets.effectStat}
                className={`${fieldClass} w-[110px]`}
                value={effect.value}
                onChange={(event) =>
                  setTier(index, {
                    ...tier,
                    effects: tier.effects.map((entry, i) =>
                      i === effectIndex ? { ...entry, value: event.target.value } : entry,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="text-[12px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
                onClick={() =>
                  setTier(index, {
                    ...tier,
                    effects: tier.effects.filter((_, i) => i !== effectIndex),
                  })
                }
              >
                {editorCopy.generic.delete}
              </button>
            </div>
          ))}

          <button
            type="button"
            className="mt-2 text-[12px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              /** El primer stat libre: repetir uno en el mismo escalon lo pisaria. */
              const used = new Set(tier.effects.map((entry) => entry.statId));
              const free = statOptions.find((stat) => !used.has(stat.id));
              if (!free) return;
              setTier(index, {
                ...tier,
                effects: [...tier.effects, { statId: free.id, value: '10' }],
              });
            }}
          >
            {editorCopy.sets.addEffect}
          </button>

          {/*
            Interruptores del contexto. Solo aparece si el Maestro declaro
            condicionales: un juego sin ellos no ve un control vacio que no
            puede usar. Aqui NO se escribe una formula — se elige cual de los
            interruptores que ya existen se enciende con este escalon.
          */}
          {switchOptions.length > 0 ? (
            <div className="mt-2 border-t border-line pt-2">
              <p className="m-0 mb-1.5 text-[11.5px] text-muted-foreground">
                {editorCopy.sets.switches}
              </p>
              <div className="flex flex-wrap gap-3">
                {switchOptions.map((option) => {
                  const entry = tier.context.find((c) => c.key === option.id);
                  const on = entry?.on ?? false;
                  return (
                    <label
                      key={`${idPrefix}-sw-${index}-${option.id}`}
                      className="flex items-center gap-1.5 text-[12.5px]"
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(event) => {
                          const next = tier.context.filter((c) => c.key !== option.id);
                          if (event.target.checked) next.push({ key: option.id, on: true });
                          else next.push({ key: option.id, on: false });
                          setTier(index, { ...tier, context: next });
                        }}
                      />
                      {option.name}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        className="text-[12px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        onClick={() =>
          onChange({
            ...draft,
            tiers: [...draft.tiers, { ...emptyTier(), pieces: draft.tiers.length + 2 }],
          })
        }
      >
        {editorCopy.sets.addTier}
      </button>
    </div>
  );
}

export function SetsEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SetDraft>(empty);
  const [done, setDone] = useState<string | null>(null);

  if (!template) return null;

  const statOptions = template.stats.map((stat) => ({ id: stat.id, name: stat.name }));
  const switchOptions = Object.entries(template.context?.conditionals ?? {}).map(([key, def]) => ({
    id: key,
    name: def.label,
  }));

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    if (template.sets.some((set) => set.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const set: SetDef = {
      id: freeId(name, template.sets.map((entry) => entry.id)),
      name,
      tiers: tiersFrom(draft),
    };

    if (await save({ ...template, sets: [...template.sets, set] })) {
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
          {`${editorCopy.generic.add} ${editorCopy.sets.noun}`}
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
      submitLabel={`${editorCopy.generic.submit} ${editorCopy.sets.noun}`}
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
        <label className={labelClass} htmlFor="set-name">
          {editorCopy.stats.name}
        </label>
        <input
          id="set-name"
          className={fieldClass}
          value={draft.name}
          autoFocus
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <TierFields draft={draft} onChange={setDraft} statOptions={statOptions} switchOptions={switchOptions} idPrefix="new-set" />
    </BlockForm>
  );
}

export function SetEditRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending, setError } = useBlockSave();
  const set = template?.sets.find((entry) => entry.id === id);
  const [draft, setDraft] = useState<SetDraft>(() => ({
    name: set?.name ?? '',
    tiers: set?.tiers.length ? set.tiers.map(tierToDraft) : [emptyTier()],
  }));

  if (!template || !set) return null;

  const statOptions = template.stats.map((stat) => ({ id: stat.id, name: stat.name }));
  const switchOptions = Object.entries(template.context?.conditionals ?? {}).map(([key, def]) => ({
    id: key,
    name: def.label,
  }));

  const submit = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError(editorCopy.generic.nameRequired);
      return;
    }
    const otros = template.sets
      .filter((entry) => entry.id !== id)
      .map((entry) => entry.name.trim().toLowerCase());
    if (otros.includes(name.toLowerCase())) {
      setError(editorCopy.generic.nameTaken);
      return;
    }

    const next: SetDef = { id, name, tiers: tiersFrom(draft) };
    if (await save({ ...template, sets: replaceById(template.sets, id, next) })) {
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
        <label className={labelClass} htmlFor={`set-name-${id}`}>
          {editorCopy.stats.name}
        </label>
        <input
          id={`set-name-${id}`}
          className={fieldClass}
          value={draft.name}
          autoFocus
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <TierFields draft={draft} onChange={setDraft} statOptions={statOptions} switchOptions={switchOptions} idPrefix={`edit-${id}`} />
    </BlockForm>
  );
}

/**
 * Borrar un conjunto.
 *
 * Se avisa de cuantas piezas del inventario lo usan: al borrarlo, esas piezas
 * dejan de aportar su bono y el autor se enteraria por un resultado distinto,
 * no por un mensaje.
 */
export function SetDeleteRow({ id, onDone }: { id: string; onDone: (message?: string) => void }) {
  const { template, save, error, pending } = useBlockSave();
  const { inventory } = useOptimizerWorkspace();

  if (!template) return null;
  const set = template.sets.find((entry) => entry.id === id);
  if (!set) return null;

  const pieces = (inventory.items ?? []).filter((item) => item.setId === id).length;

  const confirm = async () => {
    if (await save({ ...template, sets: removeById(template.sets, id) })) {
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
        {editorCopy.generic.deleteTitle.replace('{name}', set.name)}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">
        {pieces === 0
          ? editorCopy.sets.deleteUnused
          : editorCopy.sets.deleteUsed.replace('{n}', String(pieces))}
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
