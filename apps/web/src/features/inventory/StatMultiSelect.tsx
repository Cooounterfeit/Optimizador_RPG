import { useState } from 'react';

import { cn } from '../../lib/cn';

interface StatMultiSelectProps {
  label: string;
  allLabel: string;
  options: readonly { id: string; name: string }[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  className?: string;
}

/**
 * Lista desplegable multi-seleccion de stats con buscador. Para main stat y
 * substats: las opciones salen de la plantilla, asi que sirve para cualquier
 * juego sin hardcodear estadisticas.
 */
export function StatMultiSelect({
  label,
  allLabel,
  options,
  value,
  onChange,
  className,
}: StatMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const selected = new Set(value);
  const nombres = value
    .map((id) => options.find((option) => option.id === id)?.name ?? id)
    .join(', ');
  const visibles = options.filter((option) =>
    option.name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );
  const toggle = (id: string) => {
    onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  };

  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex h-8 min-w-[150px] items-center justify-between gap-2 rounded-[2px] border border-line bg-background px-2 text-[12px]"
      >
        <span className={cn('min-w-0 truncate', value.length === 0 && 'text-muted-foreground')}>
          {value.length === 0 ? allLabel : nombres}
        </span>
        <span className="font-mono text-[9px] text-muted-foreground">
          {value.length > 0 ? value.length : '▾'}
        </span>
      </button>

      {open ? (
        <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-[230px] rounded-[4px] border border-line-strong bg-raised p-1.5 shadow-2xl">
          <input
            type="search"
            aria-label={`${label} search`}
            placeholder="Search…"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="mb-1 h-7 w-full rounded-[2px] border border-line bg-background px-2 text-[11.5px] outline-none focus:border-line-strong"
          />
          <div className="flex max-h-[190px] flex-col overflow-y-auto">
            {visibles.map((option) => {
              const checked = selected.has(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggle(option.id)}
                  className={cn(
                    'flex items-center gap-2 rounded-[2px] px-1.5 py-1 text-left text-[11.5px] transition-colors hover:bg-surface',
                    checked ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-[13px] w-[13px] place-items-center rounded-[2px] border border-line-strong text-[9px]',
                      checked ? 'border-foreground bg-foreground text-background' : 'text-transparent',
                    )}
                  >
                    ✓
                  </span>
                  {option.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
