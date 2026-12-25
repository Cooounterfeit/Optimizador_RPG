import { useState } from 'react';
import type { Item } from '@zenith/shared-types';

import { Dialog } from '../../components/ui/Dialog';
import { duplicateExtras, duplicateGroups } from './duplicates';

interface DuplicatesButtonProps {
  items: readonly Item[];
  onDelete: (ids: string[]) => void;
}

/** Boton + modal para ver y borrar piezas duplicadas del inventario. */
export function DuplicatesButton({ items, onDelete }: DuplicatesButtonProps) {
  const [open, setOpen] = useState(false);
  const groups = duplicateGroups(items);
  const extras = duplicateExtras(items);

  return (
    <>
      <button
        type="button"
        disabled={groups.length === 0}
        onClick={() => setOpen(true)}
        className="h-8 rounded-[2px] border border-line px-3 text-[12px] font-semibold transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-40"
      >
        Duplicates{groups.length > 0 ? ` (${extras.length})` : ''}
      </button>

      {open ? (
        <Dialog titleId="duplicates-title" onClose={() => setOpen(false)} widthClassName="max-w-[560px]">
          <h2 id="duplicates-title" className="m-0 text-[15px] font-semibold">
            Duplicate pieces
          </h2>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Identical pieces (same slot, set, main stat and stats). One of each group is kept —
            the highest level — and the rest can be deleted.
          </p>

          <div className="mt-3 max-h-[46vh] overflow-y-auto border-y border-line">
            {groups.map((group) => {
              const keep = [...group].sort((a, b) => (b.level ?? 0) - (a.level ?? 0))[0];
              return (
                <div
                  key={group[0].id}
                  className="flex items-center justify-between gap-3 border-b border-line px-1 py-1.5 text-[12px] last:border-b-0"
                >
                  <span className="min-w-0 truncate">
                    {group[0].name}
                    <span className="ms-1 font-mono text-[10px] text-muted-foreground">
                      {group[0].slot}
                      {keep?.level !== undefined ? ` · +${keep.level}` : ''}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {group.length} pieces · delete {group.length - 1}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-8 rounded-[2px] border border-line px-3 text-[12px] font-semibold transition-colors hover:border-line-strong"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(extras);
                setOpen(false);
              }}
              className="h-8 rounded-[2px] bg-primary px-3 text-[12px] font-bold text-primary-foreground transition-colors hover:bg-[oklch(0.99_0_0)]"
            >
              Delete {extras.length} duplicates
            </button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
