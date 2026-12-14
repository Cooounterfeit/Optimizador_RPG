import { useId, useLayoutEffect, useRef, useState } from 'react';

import type { GameTemplate, Item, SlotDef } from '@zenith/shared-types';

import { Dialog } from '../../components/ui/Dialog';
import { ItemCard } from '../inventory/ItemCard';
import { sheetCopy } from './copy';

const SIN_DUENIOS: ReadonlyMap<string, string> = new Map();

interface SlotPickerProps {
  template: GameTemplate;
  slot: SlotDef;
  /** Solo las piezas que caben en esta ranura. */
  items: Item[];
  /** Ranura -> id, para marcar lo que ya esta puesto en otro sitio. */
  equipment: Record<string, string>;
  /**
   * Quien lleva cada pieza de TODO el equipamiento (id -> nombre).
   *
   * Lo calcula la pagina, no el dialogo: el equipamiento de todos los
   * personajes se lee una vez, no cada vez que se abre el selector.
   */
  owners?: ReadonlyMap<string, string>;
  onPick: (itemId: string) => void;
  onClose: () => void;
}

/**
 * Selector de una ranura, en ventana flotante con cartas.
 *
 * Antes era un panel dentro de la hoja porque no habia primitiva de modal con
 * trampa de foco, y un `role="dialog"` sin eso habria sido peor que un panel
 * honesto. Ahora `Dialog` si la tiene, asi que el selector puede ser lo que el
 * jugador espera: una ventana que se cierra con Escape y devuelve el foco.
 */
export function SlotPicker({
  template,
  slot,
  items,
  equipment,
  owners,
  onPick,
  onClose,
}: SlotPickerProps) {
  const [query, setQuery] = useState('');
  /** Enfoca el buscador al abrir: es para lo que el jugador abrio el dialogo. */
  const busqueda = useRef<HTMLInputElement | null>(null);
  useLayoutEffect(() => {
    busqueda.current?.focus();
  }, []);
  const headingId = useId();
  const ownerNames = owners ?? SIN_DUENIOS;
  /** Pieza ajena esperando permiso para quitarsela a su duenio. */
  const [pendiente, setPendiente] = useState<{ id: string; nombre: string; duenio: string } | null>(
    null,
  );
  const visible = items
    .filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 80);
  const usedElsewhere = (itemId: string) =>
    Object.entries(equipment).some(([slotId, equipped]) => slotId !== slot.id && equipped === itemId);

  return (
    <Dialog titleId={headingId} onClose={onClose} widthClassName="max-w-[720px]">
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
        <h3 id={headingId} className="label-caps m-0">
          {sheetCopy.picker.title(slot.name)}
        </h3>
        <div className="ms-auto flex items-center gap-2">
          <button
            type="button"
            className="h-8 rounded-[2px] border border-line px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-line-strong"
            onClick={() => onPick('')}
          >
            {sheetCopy.picker.clear}
          </button>
          <button
            type="button"
            className="h-8 rounded-[2px] border border-transparent px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:text-foreground"
            onClick={onClose}
          >
            {sheetCopy.picker.close}
          </button>
        </div>
      </div>

      <label className="mt-2 block">
        <span className="sr-only">{sheetCopy.picker.search}</span>
        {/*
          El foco va al buscador por `ref` y no con `autoFocus`.
          Es el unico sitio donde enfocar al abrir es el PROPOSITO del dialogo
          —el jugador lo abre para escribir—, pero `autoFocus` mueve el foco en
          cuanto el nodo entra al DOM, aunque el dialogo se remonte por algo que
          el usuario no pidio. Con `ref` el foco se pone una vez, al montar.
        */}
        <input
          ref={busqueda}
          type="search"
          value={query}
          placeholder={sheetCopy.picker.search}
          onChange={(event) => setQuery(event.target.value)}
          className="h-8 w-full rounded-[2px] border border-line bg-surface px-2 text-[12.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-foreground"
        />
      </label>

      {pendiente ? (
        <div
          role="alertdialog"
          aria-label="Piece in use"
          className="mt-2 rounded-[2px] border border-line-strong bg-raised p-2.5"
        >
          <p className="m-0 text-[12.5px]">
            <strong className="font-semibold">{pendiente.nombre}</strong>{' '}
            {sheetCopy.picker.takenBy(pendiente.duenio)}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="h-7 rounded-[2px] border border-line-strong px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground"
              onClick={() => {
                onPick(pendiente.id);
                setPendiente(null);
              }}
            >
              {sheetCopy.picker.takeIt}
            </button>
            <button
              type="button"
              className="h-7 rounded-[2px] border border-line px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground"
              onClick={() => setPendiente(null)}
            >
              {sheetCopy.picker.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <p className="mt-3 text-[11.5px] text-muted-foreground">{sheetCopy.picker.empty}</p>
      ) : (
        <div className="mt-2 grid max-h-[60vh] grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-2 overflow-y-auto overscroll-contain pe-1">
          {visible.map((item) => {
            const current = equipment[slot.id] === item.id;
            const elsewhere = usedElsewhere(item.id);
            /**
             * Ya es tuyo si esta en TU equipamiento; lo demas, si tiene duenio,
             * se le quita a alguien.
             */
            const propio = Object.values(equipment).includes(item.id);
            const duenio = propio ? undefined : ownerNames.get(item.id);
            return (
              <ItemCard
                key={item.id}
                template={template}
                item={item}
                selected={current}
                ownerName={duenio}
                onClick={() => {
                  if (duenio) {
                    setPendiente({ id: item.id, nombre: item.name, duenio });
                    return;
                  }
                  onPick(item.id);
                }}
                footer={
                  elsewhere ? (
                    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[oklch(0.78_0.16_60)]">
                      {sheetCopy.picker.equippedElsewhere}
                    </span>
                  ) : undefined
                }
              />
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
