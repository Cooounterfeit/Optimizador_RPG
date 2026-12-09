import {
  legalModifierDefs,
  type ModifierPointer,
} from '@zenith/shared-types';
import type { Item } from '@zenith/shared-types';

import { cn } from '../../lib/cn';
import { fieldClass } from '../../components/ui/form';
import { inventoryCopy } from './copy';

type Applied = NonNullable<Item['modifiers']>[number];

interface ModifierPickerProps {
  pointer: ModifierPointer;
  /** Pools de los que puede elegir esta pieza (de la entrada o de la ranura). */
  pools: readonly string[];
  /** Cuántos modificadores admite la pieza. */
  capacity: number;
  value: Applied[];
  onChange: (next: Applied[]) => void;
  /** Prefijo para ids accesibles estables (varias piezas en la misma página). */
  idPrefix: string;
}

/**
 * Selector de modificadores de una pieza.
 *
 * Solo lista lo legal para ESA pieza: los modificadores de sus pools, sin
 * repetir uno ya elegido y sin permitir dos del mismo grupo exclusivo. El rango
 * se limita a `maxRank`. No decide nada por su cuenta: si la plantilla no
 * declara modificadores o la pieza no admite ninguno, no se renderiza.
 */
export function ModifierPicker({
  pointer,
  pools,
  capacity,
  value,
  onChange,
  idPrefix,
}: ModifierPickerProps) {
  const legal = legalModifierDefs(pointer, pools);
  if (capacity <= 0 || legal.length === 0) return null;

  const plural = pointer.labels?.plural ?? inventoryCopy.modifiers.plural;
  const rankLabel = pointer.labels?.rank ?? inventoryCopy.modifiers.rank;

  const defById = new Map(legal.map((def) => [def.id, def]));

  /** Modificadores disponibles para la fila `index`: libres y sin grupo usado. */
  const availableFor = (index: number) => {
    const propios = new Set(value.map((modifier, i) => (i === index ? null : modifier.id)));
    const grupos = new Set(
      value
        .filter((_, i) => i !== index)
        .map((modifier) => defById.get(modifier.id)?.exclusiveGroup)
        .filter((group): group is string => Boolean(group)),
    );

    return legal.filter(
      (def) =>
        !propios.has(def.id) &&
        !(def.exclusiveGroup !== undefined && grupos.has(def.exclusiveGroup)),
    );
  };

  const add = () => {
    const usados = new Set(value.map((modifier) => modifier.id));
    const grupos = new Set(
      value
        .map((modifier) => defById.get(modifier.id)?.exclusiveGroup)
        .filter((group): group is string => Boolean(group)),
    );
    const libre = legal.find(
      (def) =>
        !usados.has(def.id) &&
        !(def.exclusiveGroup !== undefined && grupos.has(def.exclusiveGroup)),
    );
    if (!libre) return;
    onChange([...value, { id: libre.id, rank: 1 }]);
  };

  return (
    <fieldset className="mt-5">
      <legend className="label-caps mb-3">{plural}</legend>

      {value.map((modifier, index) => {
        const def = defById.get(modifier.id);
        const options = availableFor(index);
        const maxRank = def?.maxRank ?? 1;

        return (
          <div key={`${modifier.id}-${index}`} className="mb-2 flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label className={`sr-only`} htmlFor={`${idPrefix}-modifier-${index}`}>
                {plural} {index + 1}
              </label>
              <select
                id={`${idPrefix}-modifier-${index}`}
                className={fieldClass}
                aria-label={`${plural} ${index + 1}`}
                value={modifier.id}
                onChange={(event) => {
                  const nextId = event.target.value;
                  const nextDef = defById.get(nextId);
                  onChange(
                    value.map((current, i) =>
                      i === index
                        ? { id: nextId, rank: Math.min(current.rank, nextDef?.maxRank ?? 1) }
                        : current,
                    ),
                  );
                }}
              >
                {options.length === 0 ? (
                  <option value={modifier.id}>{modifier.id}</option>
                ) : null}
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-24">
              <label className="sr-only" htmlFor={`${idPrefix}-rank-${index}`}>
                {rankLabel}
              </label>
              <select
                id={`${idPrefix}-rank-${index}`}
                className={fieldClass}
                aria-label={`${rankLabel} ${index + 1}`}
                value={modifier.rank}
                onChange={(event) =>
                  onChange(
                    value.map((current, i) =>
                      i === index ? { ...current, rank: Number(event.target.value) } : current,
                    ),
                  )
                }
              >
                {Array.from({ length: maxRank }, (_, i) => i + 1).map((rank) => (
                  <option key={rank} value={rank}>
                    {rank}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="h-[38px] shrink-0 rounded-[2px] border border-line px-3 text-xs text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
              aria-label={`${inventoryCopy.modifiers.remove} ${plural} ${index + 1}`}
              onClick={() => onChange(value.filter((_, i) => i !== index))}
            >
              {inventoryCopy.modifiers.remove}
            </button>
          </div>
        );
      })}

      {value.length < capacity ? (
        <button
          type="button"
          className={cn(
            'mt-1 rounded-[2px] border border-dashed border-line-strong px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground',
          )}
          onClick={add}
        >
          {inventoryCopy.modifiers.add}
        </button>
      ) : null}
    </fieldset>
  );
}
