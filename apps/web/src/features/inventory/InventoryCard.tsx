import type { GameTemplate, Item, StatDef } from '@zenith/shared-types';
import { formatModifier, modifierPointer } from '@zenith/shared-types';
import { rollValuePct } from '@zenith/datasets';

import { cn } from '../../lib/cn';
import { itemIconUrls } from '../../lib/images';
import { formatStat } from '../optimizer/stat-format';
import { inventoryCopy } from './copy';
import { ItemGlyph } from './ItemGlyph';

interface InventoryCardProps {
  template: GameTemplate;
  item: Item;
  ownerName?: string;
  selected: boolean;
  onSelect: () => void;
  onToggleLock: () => void;
  onEdit: () => void;
  confirming: boolean;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

/** Fondo de la mitad-icono segun rareza (1-5; sin rareza, neutro). */
function rarityBackground(rarity: number | undefined): string {
  switch (rarity) {
    case 5:
      return 'bg-[linear-gradient(135deg,oklch(0.60_0.11_78),oklch(0.40_0.07_60))]';
    case 4:
      return 'bg-[linear-gradient(135deg,oklch(0.54_0.11_300),oklch(0.37_0.07_290))]';
    case 3:
      return 'bg-[linear-gradient(135deg,oklch(0.52_0.09_245),oklch(0.35_0.06_245))]';
    case 2:
      return 'bg-[linear-gradient(135deg,oklch(0.50_0.07_160),oklch(0.34_0.05_160))]';
    case 1:
      return 'bg-[linear-gradient(135deg,oklch(0.45_0.02_250),oklch(0.32_0.02_250))]';
    default:
      return 'bg-raised';
  }
}

/**
 * Pieza del inventario como tarjeta estilo GO: icono grande sobre rareza,
 * nivel, propietario, todas sus stats (principal primero) y RV en barra.
 */
export function InventoryCard({
  template,
  item,
  ownerName,
  selected,
  onSelect,
  onToggleLock,
  onEdit,
  confirming,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
}: InventoryCardProps) {
  const set = item.setId ? template.sets.find((entry) => entry.id === item.setId) : undefined;
  const slotName = template.slots.find((slot) => slot.id === item.slot)?.name ?? item.slot;
  const modifierDefinitions = modifierPointer(template);
  const appliedModifiers = modifierDefinitions ? (item.modifiers ?? []) : [];
  const modifierText = modifierDefinitions
    ? appliedModifiers.map((applied) => formatModifier(modifierDefinitions, applied)).join(' · ')
    : '';
  const rv = rollValuePct(item);

  const entries = Object.entries(item.stats).sort(([a], [b]) => {
    if (a === item.mainStatKey) return -1;
    if (b === item.mainStatKey) return 1;
    return 0;
  });

  return (
    <article
      className={cn(
        'flex min-h-[132px] min-w-0 overflow-hidden rounded-[6px] border bg-surface [contain-intrinsic-size:auto_132px] [content-visibility:auto]',
        selected ? 'border-foreground shadow-[0_0_0_1px_var(--color-foreground,currentColor)]' : 'border-line',
      )}
      aria-label={item.name}
    >
      <div
        className={cn(
          'relative flex w-[46%] min-w-[104px] shrink-0 items-center justify-center p-1.5',
          rarityBackground(item.rarity),
        )}
      >
        <ItemGlyph
          name={item.name}
          rarity={item.rarity}
          sources={itemIconUrls(template.assets, item)}
          className="h-full w-full rounded-none border-0 bg-transparent text-[10px]"
        />
        {item.level === undefined ? null : (
          <span className="absolute left-1 top-1 rounded-[3px] bg-[oklch(0.15_0_0/0.78)] px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none text-white">
            +{item.level}
          </span>
        )}
        <button
          type="button"
          aria-pressed={Boolean(item.lock)}
          aria-label={item.lock ? inventoryCopy.bulk.unlock : inventoryCopy.bulk.lock}
          title={item.lock ? inventoryCopy.bulk.unlock : inventoryCopy.bulk.lock}
          onClick={onToggleLock}
          className={cn(
            'absolute right-1 top-1 grid h-[22px] w-[22px] place-items-center rounded-[3px] bg-[oklch(0.15_0_0/0.72)] text-[11px] leading-none transition-colors',
            item.lock ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {item.lock ? '🔒' : '🔓'}
        </button>
        {ownerName ? (
          <span className="absolute bottom-[20px] right-1 inline-flex max-w-[calc(100%-8px)] items-center gap-1 truncate rounded-full border border-line-strong bg-[oklch(0.15_0_0/0.8)] px-1.5 py-0.5 text-[9px] text-foreground">
            {ownerName}
          </span>
        ) : null}
        <input
          type="checkbox"
          aria-label={`${inventoryCopy.select} ${item.name}`}
          checked={selected}
          onChange={onSelect}
          className="absolute bottom-1.5 left-1.5 h-4 w-4 accent-foreground"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-2">
        <p className="m-0 truncate text-[11.5px] font-semibold leading-tight" title={item.name}>
          {item.name}
        </p>
        <p
          className="m-0 truncate font-mono text-[8px] uppercase tracking-[0.06em] text-muted-foreground"
          title={`${slotName} · ${set?.name ?? inventoryCopy.noSet}`}
        >
          {slotName} · {set?.name ?? inventoryCopy.noSet}
        </p>
        {ownerName ? (
          <p className="m-0 truncate font-mono text-[8px] uppercase tracking-[0.06em] text-[oklch(0.76_0.13_155)]">
            Equipped
          </p>
        ) : null}
        {appliedModifiers.length > 0 ? (
          <p
            className="m-0 truncate font-mono text-[8.5px] text-muted-foreground"
            title={modifierText}
          >
            {modifierText}
          </p>
        ) : null}

        <ul className="m-0 mt-1 list-none space-y-0.5 p-0">
          {entries.map(([statId, value], index) => {
            const stat = template.stats.find((entry) => entry.id === statId) as StatDef | undefined;
            return (
              <li
                key={statId}
                className={cn(
                  'flex items-baseline justify-between gap-1.5 font-mono',
                  index === 0
                    ? 'text-[11px] font-semibold text-foreground'
                    : 'text-[9.5px] text-muted-foreground',
                )}
              >
                <span className="min-w-0 truncate">{stat?.name ?? statId}</span>
                <span className="shrink-0 tabular-nums">{formatStat(value, stat)}</span>
              </li>
            );
          })}
        </ul>

        <div className="mt-auto flex items-center gap-1.5 pt-1">
          {rv === null ? null : (
            <>
              <span className="h-[3px] flex-1 overflow-hidden rounded-[2px] bg-line">
                <span
                  className="block h-full bg-[oklch(0.72_0.13_250)]"
                  style={{ width: `${Math.max(0, Math.min(100, rv))}%` }}
                />
              </span>
              <span className="font-mono text-[9px] font-semibold text-[oklch(0.75_0.13_250)]">
                {rv}%
              </span>
            </>
          )}
          <button
            type="button"
            className="ml-auto h-6 rounded-[2px] border border-line px-1.5 text-[10px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
            onClick={onEdit}
          >
            {inventoryCopy.edit}
          </button>
          {confirming ? (
            <>
              <button
                type="button"
                className="h-6 rounded-[2px] border border-[oklch(0.6_0.19_25)] px-1.5 text-[10px] text-[oklch(0.78_0.16_25)] transition-colors hover:bg-[oklch(0.3_0.08_25)]"
                onClick={onConfirmDelete}
              >
                {inventoryCopy.confirmDelete}
              </button>
              <button
                type="button"
                className="h-6 rounded-[2px] border border-line px-1.5 text-[10px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                onClick={onCancelDelete}
              >
                {inventoryCopy.cancel}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="h-6 rounded-[2px] border border-line px-1.5 text-[10px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
              onClick={onAskDelete}
            >
              {inventoryCopy.delete}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
