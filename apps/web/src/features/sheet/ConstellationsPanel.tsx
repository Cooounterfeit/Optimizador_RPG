import type { Codex } from '@zenith/datasets';

import { sheetCopy } from './copy';

interface ConstellationsPanelProps {
  /** El codex del juego, si esta cargado. Sin el, no hay texto que mostrar. */
  codex: Codex | undefined;
  /** Clave del personaje en el codex (su `assetKey`). */
  profileKey: string | undefined;
  /** Constelacion activa, 0..6. */
  constellation: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

/**
 * Constelaciones y pasivas de un personaje.
 *
 * El texto NO vive en la plantilla: sale del dataset `codex`, indexado por id.
 * Aqui solo se pinta, y se marca la que esta activa; la que no llega se ve
 * igual porque saber que da la C6 es parte de decidir si vale la pena.
 *
 * Si el dataset no ha cargado, se dice. Un panel vacio haria pensar que el
 * personaje no tiene constelaciones.
 */
export function ConstellationsPanel({
  codex,
  profileKey,
  constellation,
  disabled,
  onChange,
}: ConstellationsPanelProps) {
  const entrada = profileKey ? codex?.profiles[profileKey] : undefined;

  if (!codex) {
    return <p className="mt-3 text-[11.5px] text-muted-foreground">{sheetCopy.codex.loading}</p>;
  }
  if (!entrada) {
    return <p className="mt-3 text-[11.5px] text-muted-foreground">{sheetCopy.codex.empty}</p>;
  }

  const constelaciones = (entrada.entries ?? []).filter((e) => e.kind === 'constellation');
  const pasivas = (entrada.entries ?? []).filter((e) => e.kind === 'passive');

  return (
    <div className="mt-3 grid gap-4">
      <section className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="label-caps m-0">{sheetCopy.codex.constellation}</p>
          <div className="flex gap-1">
            {Array.from({ length: 7 }, (_, n) => (
              <button
                key={n}
                type="button"
                aria-pressed={constellation === n}
                disabled={disabled}
                onClick={() => onChange(n)}
                className={`h-7 min-w-7 rounded-[2px] border px-1.5 font-mono text-[10.5px] tabular-nums transition-colors disabled:opacity-50 ${
                  constellation === n
                    ? 'border-line-strong text-foreground'
                    : 'border-line text-muted-foreground hover:text-foreground'
                }`}
              >
                {n === 0 ? sheetCopy.codex.none : `C${n}`}
              </button>
            ))}
          </div>
        </div>

        {entrada.title ? (
          <p className="m-0 mt-2 text-[12.5px] font-semibold">{entrada.title}</p>
        ) : null}
        {entrada.description ? (
          <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
            {entrada.description}
          </p>
        ) : null}

        <ul className="m-0 mt-3 list-none divide-y divide-line border-y border-line p-0">
          {constelaciones.map((c) => {
            const activa = typeof c.rank === 'number' && c.rank <= constellation;
            return (
              <li key={c.id} className="py-2">
                <p className="m-0 flex items-baseline gap-2">
                  <span
                    className={`font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                      activa ? 'text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {c.rank === undefined ? '' : `C${c.rank}`}
                  </span>
                  <span
                    className={`text-[12.5px] font-semibold ${activa ? '' : 'text-muted-foreground'}`}
                  >
                    {c.name}
                  </span>
                </p>
                {c.description ? (
                  <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {c.description}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {pasivas.length > 0 ? (
        <section className="min-w-0">
          <p className="label-caps m-0">{sheetCopy.codex.passives}</p>
          <ul className="m-0 mt-2 list-none divide-y divide-line border-y border-line p-0">
            {pasivas.map((p) => (
              <li key={p.id} className="py-2">
                <p className="m-0 text-[12.5px] font-semibold">{p.name}</p>
                {p.description ? (
                  <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {p.description}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
