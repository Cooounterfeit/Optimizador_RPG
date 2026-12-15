import { useState } from 'react';

import type { Constraint, GameTemplate } from '@zenith/shared-types';

import { gameCopy } from '../game/copy';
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
}: ConstraintEditorProps) {
  const { stripRef, addStat } = useConstraintStrip(template, constraints, onChange);
  const [pickerOpen, setPickerOpen] = useState(false);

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
    </div>
  );
}
