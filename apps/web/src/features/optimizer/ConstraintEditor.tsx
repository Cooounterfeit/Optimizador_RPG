import { useEffect, useState } from 'react';

import type { Constraint, GameTemplate } from '@zenith/shared-types';

import { gameCopy } from '../game/copy';
import { makePreset, readPresets, writePresets, type ConstraintPreset } from './constraint-presets';
import type { ConstraintImpact } from './constraints-impact';
import { ConstraintPicker } from './cockpit/ConstraintPicker';
import { ConstraintRow } from './cockpit/ConstraintRow';
import { useConstraintStrip } from './cockpit/use-constraint-strip';

interface ConstraintEditorProps {
  template: GameTemplate;
  constraints: Constraint[];
  onChange: (next: Constraint[]) => void;
  /** Texto del boton de agregar; la barra lo llama "Add condition". */
  addLabel?: string;
  /** `strip`: tira horizontal (barra). `column`: lista vertical (hoja). */
  layout?: 'strip' | 'column';
  /** Impacto por condicion ya calculado (mismo orden que `constraints`). */
  impacts?: ConstraintImpact[];
  onComputeImpact?: () => void;
}

/**
 * Condiciones de la busqueda. El boton de agregar abre un dialogo con las
 * stats restringibles agrupadas y buscables; elegir una crea la fila.
 */
export function ConstraintEditor({
  template,
  constraints,
  onChange,
  addLabel = gameCopy.cockpit.addConstraint,
  layout = 'strip',
  impacts,
  onComputeImpact,
}: ConstraintEditorProps) {
  const { stripRef, addStat } = useConstraintStrip(template, constraints, onChange);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [presets, setPresets] = useState<ConstraintPreset[]>([]);
  const [saving, setSaving] = useState(false);
  const [nombre, setNombre] = useState('');

  useEffect(() => {
    let alive = true;
    void readPresets(template.gameId).then((lista) => {
      if (alive) setPresets(lista);
    });
    return () => {
      alive = false;
    };
  }, [template.gameId]);

  const guardarPreset = async () => {
    const preset = makePreset(nombre || `Preset ${presets.length + 1}`, constraints);
    const next = [...presets, preset];
    setPresets(next);
    setNombre('');
    setSaving(false);
    await writePresets(template.gameId, next);
  };

  const borrarPreset = async (id: string) => {
    const next = presets.filter((preset) => preset.id !== id);
    setPresets(next);
    await writePresets(template.gameId, next);
  };

  /** Aplicar un preset conserva las condiciones ancladas de ahora. */
  const aplicarPreset = (preset: ConstraintPreset) => {
    const fijadas = constraints.filter((c) => c.pinned);
    const yaEsta = new Set(fijadas.map((c) => c.statId));
    const delPreset = preset.constraints
      .filter((c) => !yaEsta.has(c.statId))
      .map((c) => ({ ...c }));
    onChange([...fijadas, ...delPreset]);
  };

  if (template.constrainableStats.length === 0) return null;

  const column = layout === 'column';

  const update = (index: number, patch: Partial<Constraint>) => {
    onChange(
      constraints.map((constraint, i) => (i === index ? { ...constraint, ...patch } : constraint)),
    );
  };

  return (
    <div
      data-no-toggle
      className={column ? 'flex min-w-0 flex-col gap-1.5' : 'flex min-w-0 items-center gap-1.5'}
    >
      {column ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => (
            <span
              key={preset.id}
              className="inline-flex h-6 items-center gap-0.5 rounded-[2px] border border-line bg-background pl-2 pr-1"
            >
              <button
                type="button"
                title={`Apply preset ${preset.name}`}
                className="text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                onClick={() => aplicarPreset(preset)}
              >
                {preset.name}
              </button>
              <button
                type="button"
                aria-label={`Delete preset ${preset.name}`}
                className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
                onClick={() => void borrarPreset(preset.id)}
              >
                ×
              </button>
            </span>
          ))}

          {constraints.length > 0 ? (
            saving ? (
              <span className="inline-flex items-center gap-1">
                <input
                  aria-label="Preset name"
                  placeholder="Name"
                  className="h-6 w-28 rounded-[2px] border border-line bg-background px-1.5 text-[11.5px] text-foreground outline-none focus:border-line-strong"
                  value={nombre}
                  onChange={(event) => setNombre(event.target.value)}
                />
                <button
                  type="button"
                  className="h-6 rounded-[2px] border border-line-strong px-2 text-[11px] text-foreground"
                  onClick={() => void guardarPreset()}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="h-6 rounded-[2px] border border-line px-2 text-[11px] text-muted-foreground"
                  onClick={() => setSaving(false)}
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="h-6 rounded-[2px] border border-dashed border-line-strong px-2 text-[10.5px] text-muted-foreground transition-colors hover:text-foreground"
                onClick={() => setSaving(true)}
              >
                + Save preset
              </button>
            )
          ) : null}
        </div>
      ) : null}

      <div
        ref={stripRef}
        className={
          column
            ? 'flex min-w-0 flex-col gap-1.5'
            : 'flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1'
        }
      >
        {constraints.map((constraint, index) => (
          <ConstraintRow
            key={`${constraint.statId}-${index}`}
            template={template}
            constraint={constraint}
            index={index}
            onChange={(patch) => update(index, patch)}
            onRemove={() => onChange(constraints.filter((_, i) => i !== index))}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => setPickerOpen(true)}
        className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-[2px] border border-dashed border-line-strong px-2.5 text-[11.5px] text-muted-foreground transition-colors hover:border-foreground hover:text-foreground ${
          column ? 'w-full' : 'shrink-0'
        }`}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          aria-hidden="true"
        >
          <path d="M10 4v12M4 10h12" />
        </svg>
        {addLabel}
      </button>

      {pickerOpen ? (
        <ConstraintPicker
          template={template}
          onClose={() => setPickerOpen(false)}
          onPick={(statId) => {
            addStat(statId);
            setPickerOpen(false);
          }}
        />
      ) : null}

      {column && constraints.length > 0 && onComputeImpact ? (
        impacts ? (
          <div className="flex flex-col gap-0.5">
            {constraints.map((constraint, index) => {
              const impact = impacts[index];
              const stat = template.stats.find((entry) => entry.id === constraint.statId);
              return (
                <p key={index} className="m-0 font-mono text-[9.5px] text-muted-foreground">
                  without {stat?.name ?? constraint.statId}:{' '}
                  {impact?.gain === null || impact === undefined
                    ? '—'
                    : `${impact.gain >= 0 ? '+' : '−'}${Math.abs(impact.gain).toFixed(1)}`}
                  {impact && !impact.exact ? ' (estimate)' : ''}
                </p>
              );
            })}
          </div>
        ) : (
          <button
            type="button"
            onClick={onComputeImpact}
            className="h-6 self-start rounded-[2px] border border-line px-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
          >
            Measure impact
          </button>
        )
      ) : null}
    </div>
  );
}
