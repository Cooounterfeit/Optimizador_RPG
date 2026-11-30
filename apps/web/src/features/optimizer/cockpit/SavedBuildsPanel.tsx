import { useState } from 'react';

import type { SavedBuild } from '@zenith/data-access';
import type { Equipment } from '@zenith/shared-types';

import { cn } from '../../../lib/cn';
import { gameCopy } from '../../game/copy';

/**
 * Builds guardadas
 * ================
 * La carencia principal frente a GO: ZO tenia UNA build por personaje. Guardar
 * una prueba borraba la anterior, y no habia forma de comparar dos builds entre
 * sesiones.
 *
 * Guardar NO equipa. Son dos actos distintos y el jugador espera que sean dos:
 * una build es una foto que se mira, equiparla cambia el personaje. Mezclarlos
 * haria que guardar una prueba te cambiara la build puesta.
 */

interface SavedBuildsPanelProps {
  builds: SavedBuild[];
  ready: boolean;
  error: string | null;
  /** Ids de pieza que existen ahora: se avisa si la build apunta a uno borrado. */
  known: ReadonlySet<string>;
  onEquip: (slots: Equipment) => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  /** Builds marcadas para comparar. Como maximo dos. */
  comparing: readonly string[];
  onCompare: (id: string) => void;
  disabled?: boolean;
}

export function SavedBuildsPanel({
  builds,
  ready,
  error,
  known,
  onEquip,
  onRename,
  onDuplicate,
  onRemove,
  comparing,
  onCompare,
  disabled,
}: SavedBuildsPanelProps) {
  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState('');

  const faltan = (build: SavedBuild) =>
    Object.values(build.slots).filter((id) => id && !known.has(id)).length;

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 text-sm font-semibold">{gameCopy.cockpit.saved.title}</p>
        <p className="m-0 font-mono text-[10.5px] text-muted-foreground">
          {builds.length}
        </p>
      </div>

      {error ? (
        <p role="alert" className="m-0 text-[11.5px] text-[oklch(0.78_0.16_25)]">
          {error}
        </p>
      ) : null}

      {!ready ? (
        <p className="m-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          {gameCopy.loading}
        </p>
      ) : builds.length === 0 ? (
        <p className="m-0 text-[12px] text-muted-foreground">{gameCopy.cockpit.saved.empty}</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
          {builds.map((build) => {
            const perdidas = faltan(build);
            const comparando = comparing.includes(build.id);
            const enEdicion = editando === build.id;

            return (
              <li key={build.id} className="flex flex-wrap items-center gap-2 px-2 py-2">
                <span className="min-w-0 flex-1">
                  {enEdicion ? (
                    <input
                      autoFocus
                      value={borrador}
                      aria-label={gameCopy.cockpit.saved.nameLabel}
                      onChange={(e) => setBorrador(e.target.value)}
                      onBlur={() => {
                        if (borrador.trim()) onRename(build.id, borrador.trim());
                        setEditando(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') setEditando(null);
                      }}
                      className="h-6 w-full rounded-[2px] border border-line bg-background px-1.5 text-[12.5px] text-foreground outline-none focus:border-line-strong"
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setEditando(build.id);
                        setBorrador(build.name);
                      }}
                      title={gameCopy.cockpit.saved.renameHint}
                      className="block max-w-full truncate text-start text-[12.5px] font-medium hover:underline disabled:opacity-60"
                    >
                      {build.name}
                    </button>
                  )}
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[10px] text-muted-foreground">
                    <span>{gameCopy.cockpit.saved.pieces.replace('{n}', String(Object.values(build.slots).filter(Boolean).length))}</span>
                    {build.score !== undefined ? (
                      <span className="tabular-nums">· {Math.round(build.score)}</span>
                    ) : null}
                    {/*
                      Se dice si la build apunta a piezas borradas. Equiparla
                      igualmente es correcto —se pone lo que sobrevive— pero
                      callarlo haria que el jugador viera una build distinta de
                      la que guardo sin entender por que.
                    */}
                    {perdidas > 0 ? (
                      <span className="text-[oklch(0.80_0.11_72)]">
                        · {gameCopy.cockpit.saved.missing.replace('{n}', String(perdidas))}
                      </span>
                    ) : null}
                  </span>
                </span>

                <button
                  type="button"
                  aria-pressed={comparando}
                  disabled={disabled}
                  onClick={() => onCompare(build.id)}
                  className={cn(
                    'h-6 shrink-0 rounded-[2px] border px-2 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-colors disabled:opacity-40',
                    comparando
                      ? 'border-foreground bg-foreground text-primary-foreground'
                      : 'border-line text-muted-foreground hover:border-line-strong hover:text-foreground',
                  )}
                >
                  {gameCopy.cockpit.saved.compare}
                </button>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onEquip(build.slots)}
                  className="h-6 shrink-0 rounded-[2px] border border-line px-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-foreground transition-colors hover:border-line-strong disabled:opacity-40"
                >
                  {gameCopy.cockpit.saved.equip}
                </button>

                <button
                  type="button"
                  aria-label={gameCopy.cockpit.saved.duplicate}
                  title={gameCopy.cockpit.saved.duplicate}
                  disabled={disabled}
                  onClick={() => onDuplicate(build.id)}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-[2px] border border-line text-[11px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:opacity-40"
                >
                  ⧉
                </button>

                <button
                  type="button"
                  aria-label={gameCopy.cockpit.saved.remove}
                  title={gameCopy.cockpit.saved.remove}
                  disabled={disabled}
                  onClick={() => onRemove(build.id)}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-[2px] border border-line text-[11px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:opacity-40"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {comparing.length === 2 ? (
        <p className="m-0 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
          {gameCopy.cockpit.saved.comparing}
        </p>
      ) : null}
    </div>
  );
}
