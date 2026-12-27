import type { GameTemplate, Item } from '@zenith/shared-types';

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
  /** Plantilla, para saber que principales existen por ranura. */
  template: GameTemplate;
  /** Principal fijado por ranura: `{ slotId: statId }`. */
  mainStatPin: Record<string, string | string[]>;
  onMainStatPin: (next: Record<string, string | string[]>) => void;
  disabled?: boolean;
}

/**
 * Los principales que TIENE el inventario de una ranura.
 *
 * Se derivan de las piezas, no de una lista del juego: si el jugador no tiene
 * una corona de critico, ofrecerla solo sirve para que la busqueda devuelva
 * vacio y parezca roto. Ordenados por nombre para que no bailen entre cargas.
 */
export function mainStatsOf(items: readonly Item[], slotId: string): string[] {
  const vistos = new Set<string>();
  for (const item of items) {
    if (item.slot !== slotId && !(item.slots ?? []).includes(slotId)) continue;
    if (item.mainStatKey) vistos.add(item.mainStatKey);
  }
  /**
   * `localeCompare`, no `.sort()` a secas.
   *
   * Sin comparador, `Array.prototype.sort` ordena por code units UTF-16: todas
   * las mayusculas van antes que cualquier minuscula y los acentos caen donde
   * no toca. Con ids como `critRate` y `critDMG` eso da un orden que no es el
   * alfabetico que el autor espera al abrir el desplegable.
   *
   * Se descarto esto antes diciendo que "son strings, asi que el sort por
   * defecto vale". Vale para no romper nada, no para ordenar bien.
   */
  return [...vistos].sort((a, b) => a.localeCompare(b));
}

export function InventoryFilterPanel({
  items,
  filter,
  onChange,
  owners,
  template,
  mainStatPin,
  onMainStatPin,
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

      <label className="flex flex-wrap items-center gap-2 text-[12.5px]">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
          {gameCopy.cockpit.pool.minLevel}
        </span>
        <select
          aria-label={gameCopy.cockpit.pool.minLevel}
          className="h-6 rounded-[2px] border border-line bg-background px-1.5 text-[11.5px] text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-50"
          value={filter.minLevel == null ? '' : String(filter.minLevel)}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              ...filter,
              minLevel: event.target.value === '' ? null : Number(event.target.value),
            })
          }
        >
          <option value="">Any</option>
          {[20, 16, 12, 8, 4].map((lvl) => (
            <option key={lvl} value={lvl}>
              +{lvl}
            </option>
          ))}
        </select>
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

      {/*
        Fijar el principal de una ranura. Es la decision mas comun al optimizar
        ("corona de critico", "copa de dano") y sin ella el motor exploraba
        principales que el jugador no queria y el podio habia que filtrarlo a
        mano.

        Solo se ofrecen los principales que el inventario TIENE: pedir uno que no
        existe devuelve un podio vacio, y eso parece un fallo aunque sea correcto.
      */}
      <div className="grid gap-1">
        <p className="m-0 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
          {gameCopy.cockpit.pool.pinMain}
        </p>
        <div className="flex flex-col gap-1.5">
          {template.slots.map((slot) => {
            const opciones = mainStatsOf(items, slot.id);
            if (opciones.length < 2) return null;
            const valor = mainStatPin[slot.id];
            const elegidas = Array.isArray(valor) ? valor : valor ? [valor] : [];
            return (
              <div key={slot.id} className="flex flex-wrap items-center gap-1">
                <span className="w-16 shrink-0 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                  {slot.name}
                </span>
                <div
                  role="group"
                  aria-label={`${slot.name} main stat`}
                  className="flex flex-wrap gap-1"
                >
                  {opciones.map((id) => {
                    const name = template.stats.find((s) => s.id === id)?.name ?? id;
                    const activo = elegidas.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={activo}
                        disabled={disabled}
                        onClick={() => {
                          const set = new Set(elegidas);
                          if (set.has(id)) set.delete(id);
                          else set.add(id);
                          const arr = [...set];
                          const next = { ...mainStatPin };
                          if (arr.length === 0) delete next[slot.id];
                          else next[slot.id] = arr.length === 1 ? arr[0] : arr;
                          onMainStatPin(next);
                        }}
                        className={`h-6 rounded-[2px] border px-1.5 text-[11px] transition-colors disabled:opacity-50 ${
                          activo
                            ? 'border-line-strong bg-raised text-foreground'
                            : 'border-line text-muted-foreground hover:border-line-strong hover:text-foreground'
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export { DEFAULT_INVENTORY_FILTER };
