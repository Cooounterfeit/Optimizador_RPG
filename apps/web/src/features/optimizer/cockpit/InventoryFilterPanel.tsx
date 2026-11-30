import type { Item } from '@zenith/shared-types';

import { gameCopy } from '../../game/copy';
import {
  DEFAULT_INVENTORY_FILTER,
  exclusionSummary,
  type InventoryFilter,
} from '../inventory-filter';

/**
 * Que piezas entran en la busqueda
 * ================================
 * Un interruptor, no una pantalla. GO tiene cuatro mecanismos de exclusion con
 * sus propios modales; lo que de verdad cambia un resultado es esto: si las
 * piezas que lleva otro personaje cuentan o no.
 *
 * Se dice CUANTAS se dejan fuera. Un optimizador que calla que ignoro 400
 * piezas hace creer que el optimo es el mejor posible sobre todo el inventario,
 * y no lo es: es el mejor sobre lo que miro.
 */

interface InventoryFilterPanelProps {
  items: readonly Item[];
  filter: InventoryFilter;
  onChange: (next: InventoryFilter) => void;
  /** Ids que lleva otro personaje, para poder contarlos. */
  owners: Map<string, string>;
  disabled?: boolean;
}

export function InventoryFilterPanel({
  items,
  filter,
  onChange,
  owners,
  disabled,
}: InventoryFilterPanelProps) {
  const resumen = exclusionSummary(items, filter, owners);

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 text-sm font-semibold">{gameCopy.cockpit.pool.title}</p>
        <p className="m-0 font-mono text-[10.5px] text-muted-foreground">
          {gameCopy.cockpit.pool.usable
            .replace('{n}', String(resumen.usable))
            .replace('{total}', String(items.length))}
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-2 text-[12.5px]">
        <input
          type="checkbox"
          className="mt-[3px]"
          checked={filter.useOtherCharacters}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...filter, useOtherCharacters: event.target.checked })
          }
        />
        <span className="min-w-0">
          {gameCopy.cockpit.pool.useEquipped}
          {/*
            El numero va al lado porque es lo que hace tomar la decision: con
            dos personajes da igual, con doce es la diferencia entre una
            busqueda util y una que te desnuda media cuenta.
          */}
          {!filter.useOtherCharacters && resumen.equippedElsewhere > 0 ? (
            <span className="ms-1 font-mono text-[10.5px] text-muted-foreground">
              {gameCopy.cockpit.pool.leavingOut.replace(
                '{n}',
                String(resumen.equippedElsewhere),
              )}
            </span>
          ) : null}
        </span>
      </label>

      {filter.excludedIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10.5px] text-muted-foreground">
            {gameCopy.cockpit.pool.excluded.replace('{n}', String(filter.excludedIds.length))}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...filter, excludedIds: [] })}
            className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"
          >
            {gameCopy.cockpit.pool.clearExcluded}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export { DEFAULT_INVENTORY_FILTER };
