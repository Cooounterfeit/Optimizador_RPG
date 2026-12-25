import type { LayoutId } from '@zenith/shared-types';

import { gameCopy } from '../../game/copy';

const idle =
  'rounded-[2px] border border-line px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:opacity-40';
const active =
  'rounded-[2px] border border-line-strong bg-raised px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground disabled:opacity-40';

export interface LayoutSwitcherProps {
  layout: LayoutId;
  allowed: readonly LayoutId[];
  onChange: (next: LayoutId) => void;
  disabled?: boolean;
}

/**
 * Selector de presentacion de las builds. Solo ofrece los layouts que la
 * plantilla permite: Terraria no vera "Cards" si su plantilla no lo admite.
 */
export function LayoutSwitcher({ layout, allowed, onChange, disabled }: LayoutSwitcherProps) {
  if (allowed.length <= 1) return null;

  return (
    <div
      role="group"
      aria-label={gameCopy.cockpit.layouts.label}
      className="flex flex-wrap items-center gap-1"
    >
      {allowed.map((id) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={id === layout}
          className={id === layout ? active : idle}
          onClick={() => onChange(id)}
        >
          {gameCopy.cockpit.layouts[id]}
        </button>
      ))}
    </div>
  );
}
