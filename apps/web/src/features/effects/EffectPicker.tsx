import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { EffectDef, EffectPointer, EffectSelection, GameTemplate } from '@zenith/shared-types';

import { cn } from '../../lib/cn';
import { effectIconUrls } from '../../lib/images';
import { gameCopy } from '../game/copy';
import { ItemGlyph } from '../inventory/ItemGlyph';
import { effectRows } from './effect-display';

interface EffectPickerProps {
  template: GameTemplate;
  pointer: EffectPointer;
  selection: readonly EffectSelection[];
  onSelect: (def: EffectDef) => void;
  disabled?: boolean;
}

const GAP = 6;
const MARGIN = 8;
const PANEL_WIDTH = 360;

/**
 * Selector de efectos.
 *
 * El proyecto no tiene una primitiva de popover y no se agrega una libreria por
 * esto. El panel va a un portal con `position: fixed` porque la hoja de Optimize
 * tiene scroll y recortaria un elemento absoluto. La semantica es de listbox:
 * una sola opcion, no un menu.
 */
export function EffectPicker({
  template,
  pointer,
  selection,
  onSelect,
  disabled,
}: EffectPickerProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const listboxId = useId();

  const available = useMemo(
    () => pointer.definitions.filter((def) => def.perLevel.length > 0),
    [pointer],
  );
  const selectedIds = useMemo(() => new Set(selection.map((entry) => entry.id)), [selection]);

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    setPosition(null);
    if (returnFocus) {
      window.setTimeout(() => trigger.current?.focus({ preventScroll: true }), 0);
    }
  }, []);

  useEffect(() => {
    if (!open || !position) return;
    options.current[activeIndex]?.focus({ preventScroll: true });
  }, [open, position, activeIndex]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true);
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (trigger.current?.contains(target) || panel.current?.contains(target)) return;
      close(false);
    };
    const onResize = () => close(false);

    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    const box = trigger.current?.getBoundingClientRect();
    const size = panel.current?.getBoundingClientRect();
    if (!box) return;

    const width = size?.width || PANEL_WIDTH;
    const height = size?.height ?? 0;
    let top = box.bottom + GAP;
    if (height > 0 && top + height > window.innerHeight - MARGIN) {
      top = Math.max(MARGIN, box.top - height - GAP);
    }
    const left = Math.min(
      Math.max(MARGIN, box.left),
      Math.max(MARGIN, window.innerWidth - width - MARGIN),
    );
    setPosition({ top, left });
  }, [open]);

  if (available.length === 0) return null;

  const focusIndex = (index: number) => {
    const length = available.length;
    const next = ((index % length) + length) % length;
    setActiveIndex(next);
    options.current[next]?.focus();
  };

  const openPicker = () => {
    const selectedIndex = available.findIndex((def) => selectedIds.has(def.id));
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  };

  const pick = (def: EffectDef) => {
    if (!selectedIds.has(def.id)) onSelect(def);
    close(true);
  };

  const onOptionKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const def = available[index];
    if (!def) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusIndex(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusIndex(available.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pick(def);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    }
  };

  const listbox = open
    ? createPortal(
        <div
          ref={panel}
          id={listboxId}
          role="listbox"
          aria-label={pointer.labels?.plural ?? gameCopy.effects.title}
          style={{
            position: 'fixed',
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            visibility: position ? 'visible' : 'hidden',
          }}
          className="z-[70] max-h-[min(60vh,360px)] w-[360px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-[3px] border border-line-strong bg-surface p-1 shadow-lg"
        >
          {available.map((def, index) => {
            const selected = selectedIds.has(def.id);
            const rows = effectRows(template, def, 1);
            const summary = rows.map((row) => row.text).join(' · ');
            return (
              <button
                key={def.id}
                ref={(element) => {
                  options.current[index] = element;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={index === activeIndex ? 0 : -1}
                onFocus={() => setActiveIndex(index)}
                onClick={() => pick(def)}
                onKeyDown={(event) => onOptionKeyDown(event, index)}
                className={cn(
                  'flex w-full min-w-0 items-start gap-2 rounded-[2px] px-2 py-1.5 text-start transition-colors hover:bg-raised focus:bg-raised focus:outline-none',
                  selected ? 'bg-raised' : undefined,
                )}
              >
                <ItemGlyph
                  name={def.name}
                  sources={effectIconUrls(template.assets, def.id)}
                  className="h-8 w-8 text-[8px]"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        def.kind === 'bad' ? 'bg-[oklch(0.78_0.16_25)]' : 'bg-foreground/60',
                      )}
                    />
                    <span className="truncate text-[12px] font-semibold">{def.name}</span>
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[9.5px] text-muted-foreground">
                    {summary || gameCopy.effects.noModeled}
                  </span>
                </span>
                {selected ? (
                  <span aria-hidden="true" className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => (open ? close(true) : openPicker())}
        className="flex h-8 w-fit items-center gap-1.5 rounded-[2px] border border-dashed border-line-strong px-2.5 text-[11.5px] text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground disabled:opacity-40"
      >
        <span aria-hidden="true" className="font-mono text-[13px] leading-none">
          +
        </span>
        {gameCopy.effects.choose}
      </button>
      {listbox}
    </>
  );
}
