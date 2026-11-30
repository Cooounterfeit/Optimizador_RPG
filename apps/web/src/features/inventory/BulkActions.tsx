import { inventoryCopy } from './copy';

/**
 * Acciones masivas sobre lo filtrado
 * ==================================
 * GO no tiene seleccion por casilla: sus cuatro "botones rojos" actuan sobre el
 * conjunto FILTRADO. Es mas simple y, con 2600 piezas, mas util: filtrar "flores
 * de 4 estrellas sin bloqueo" y borrar es lo que se quiere hacer, no marcar 80
 * casillas una por una.
 *
 * Aqui se ofrecen las dos cosas: seleccion por casilla para el caso de "estas
 * cinco" y acciones sobre lo filtrado para el caso de "todas estas".
 *
 * Una pieza bloqueada NUNCA se borra, ni con la accion masiva. Es el equivalente
 * al candado de GO y es lo que evita perder una pieza buena de un clic.
 */

interface BulkActionsProps {
  /** Cuantas hay en el filtro actual. */
  filtered: number;
  /** Cuantas estan bloqueadas dentro del filtro. */
  lockedInFilter: number;
  /** Cuantas estan seleccionadas a mano. */
  selected: number;
  onLockFiltered: () => void;
  onUnlockFiltered: () => void;
  onDeleteFiltered: () => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
  disabled?: boolean;
}

export function BulkActions({
  filtered,
  lockedInFilter,
  selected,
  onLockFiltered,
  onUnlockFiltered,
  onDeleteFiltered,
  onDeleteSelected,
  onClearSelection,
  disabled,
}: BulkActionsProps) {
  const borrables = filtered - lockedInFilter;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[2px] border border-line bg-surface px-2.5 py-2">
      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
        {selected > 0
          ? inventoryCopy.bulk.selected.replace('{n}', String(selected))
          : inventoryCopy.bulk.filtered.replace('{n}', String(filtered))}
      </span>

      <button
        type="button"
        disabled={disabled || filtered === 0}
        onClick={onLockFiltered}
        className="h-7 rounded-[2px] border border-line px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-line-strong disabled:opacity-40"
      >
        {inventoryCopy.bulk.lock}
      </button>

      <button
        type="button"
        disabled={disabled || lockedInFilter === 0}
        onClick={onUnlockFiltered}
        className="h-7 rounded-[2px] border border-line px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-line-strong disabled:opacity-40"
      >
        {inventoryCopy.bulk.unlock}
      </button>

      {/*
        El boton de borrar dice cuantas va a borrar de verdad, y esta apagado si
        son cero. Un boton que promete borrar 200 y borra 12 sin decirlo es peor
        que no tenerlo.
      */}
      <button
        type="button"
        disabled={disabled || borrables === 0}
        onClick={selected > 0 ? onDeleteSelected : onDeleteFiltered}
        className="h-7 rounded-[2px] border border-[oklch(0.6_0.19_25)] px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[oklch(0.78_0.16_25)] transition-colors hover:border-[oklch(0.7_0.19_25)] disabled:opacity-40"
      >
        {inventoryCopy.bulk.remove.replace('{n}', String(selected > 0 ? selected : borrables))}
      </button>

      {selected > 0 ? (
        <button
          type="button"
          onClick={onClearSelection}
          className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
        >
          {inventoryCopy.bulk.clear}
        </button>
      ) : null}

      {lockedInFilter > 0 ? (
        <span className="font-mono text-[10px] text-muted-foreground">
          {inventoryCopy.bulk.lockedOut.replace('{n}', String(lockedInFilter))}
        </span>
      ) : null}
    </div>
  );
}
