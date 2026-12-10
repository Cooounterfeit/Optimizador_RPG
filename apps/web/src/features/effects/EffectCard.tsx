import type { EffectDef, GameTemplate } from '@zenith/shared-types';

import { cn } from '../../lib/cn';
import { effectIconUrls } from '../../lib/images';
import { gameCopy } from '../game/copy';
import { ItemGlyph } from '../inventory/ItemGlyph';
import { effectRows } from './effect-display';

interface EffectCardProps {
  template: GameTemplate;
  def: EffectDef;
  level: number;
  levelLabel: string;
  /** Efecto que lo anula, si esta activo. */
  blocker?: string;
  disabled?: boolean;
  onLevel: (level: number) => void;
  onRemove: () => void;
}

export function EffectCard({
  template,
  def,
  level,
  levelLabel,
  blocker,
  disabled,
  onLevel,
  onRemove,
}: EffectCardProps) {
  const rows = effectRows(template, def, level);
  const bad = def.kind === 'bad';
  const tone = bad ? 'text-[oklch(0.78_0.16_25)]' : 'text-foreground';

  return (
    <article
      className={cn(
        'flex min-w-0 flex-col gap-1.5 rounded-[3px] border border-line bg-background p-2 transition-opacity',
        blocker ? 'opacity-60' : undefined,
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <ItemGlyph
          name={def.name}
          sources={effectIconUrls(template.assets, def.id)}
          className="h-9 w-9 text-[8px]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn('h-1.5 w-1.5 shrink-0 rounded-full', bad ? 'bg-[oklch(0.78_0.16_25)]' : 'bg-foreground/60')}
            />
            <p className={cn('m-0 truncate text-[11.5px] font-semibold leading-tight', tone)} title={def.name}>
              {def.name}
            </p>
          </div>
          <p className="m-0 mt-0.5 truncate font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
            {bad ? 'Debuff' : 'Buff'}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label={gameCopy.effects.remove(def.name)}
          onClick={onRemove}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-[2px] text-[15px] leading-none text-muted-foreground transition-colors hover:bg-raised hover:text-foreground disabled:opacity-40"
        >
          ×
        </button>
      </div>

      {rows.length > 0 ? (
        <ul className="m-0 list-none space-y-0.5 p-0">
          {rows.map((row) => (
            <li key={row.key} className="flex min-w-0 items-baseline justify-between gap-1.5">
              <span className="truncate text-[9.5px] text-muted-foreground" title={row.label}>
                {row.label}
              </span>
              <span className={cn('shrink-0 font-mono text-[9.5px] tabular-nums', row.tone === 'bad' ? tone : 'text-foreground')}>
                {row.value}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[9.5px] text-muted-foreground">{gameCopy.effects.noModeled}</p>
      )}

      <div className="mt-auto flex min-w-0 items-center justify-between gap-1.5">
        {def.maxLevel > 1 ? (
          <label className="flex min-w-0 items-center gap-1">
            <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
              {levelLabel}
            </span>
            <select
              aria-label={`${levelLabel} ${def.name}`}
              className="h-5 rounded-[2px] border border-line bg-surface px-1 font-mono text-[10px] text-foreground outline-none focus:border-line-strong disabled:opacity-40"
              disabled={disabled}
              value={level}
              onChange={(event) => onLevel(Number(event.target.value))}
            >
              {Array.from({ length: def.maxLevel }, (_, index) => index + 1).map((rank) => (
                <option key={rank} value={rank}>
                  {rank}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
            {levelLabel} 1
          </span>
        )}

        {blocker ? (
          <span className="min-w-0 truncate text-[9px] text-muted-foreground" title={gameCopy.effects.ignored(blocker)}>
            {gameCopy.effects.ignored(blocker)}
          </span>
        ) : null}
      </div>
    </article>
  );
}
