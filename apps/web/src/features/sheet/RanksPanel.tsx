import type { Codex } from '@zenith/datasets';

import { sheetCopy } from './copy';
import type { RankPlan } from './sections';

interface RanksPanelProps {
  /** El dataset de texto del juego, si esta cargado. Sin el, no hay texto. */
  codex: Codex | undefined;
  /** Clave del personaje en el dataset (su id/`assetKey`). */
  profileKey: string | undefined;
  /**
   * Cuantos rangos hay, como se llaman y con que rotulo se pintan.
   *
   * Sale de la plantilla (`declaradas.requires`) y de su dataset, no de un `7`
   * ni de un prefijo `C` escritos aqui: un juego con tres etapas pinta tres.
   */
  plan: RankPlan;
  /**
   * Rango guardado en el perfil.
   *
   * `undefined` es "este perfil NO declara la clave del rango". En ese caso no
   * se pinta el selector y no se escribe nada: sin clave no hay donde guardar, y
   * un control que escribe una clave que el motor no lee es un numero que se
   * pierde en silencio. El texto del dataset se sigue mostrando, que es lectura.
   */
  rank: number | undefined;
  disabled?: boolean;
  onChange: (next: number) => void;
}

/** Una entrada del dataset es un rango si declara a que rango se desbloquea. */
const esRango = (entry: { rank?: number }): boolean =>
  typeof entry.rank === 'number' && entry.rank > 0;

/**
 * Rangos de un personaje ("constelaciones", etapas, lo que declare el dataset).
 *
 * El texto NO vive en la plantilla: sale del dataset `codex`, indexado por id.
 * Aqui solo se pinta, y se marca el que esta activo; los que no llegan se ven
 * igual porque saber que da el ultimo es parte de decidir si vale la pena.
 *
 * Si el dataset no ha cargado, se dice. Un panel vacio haria pensar que el
 * personaje no tiene rangos.
 */
export function RanksPanel({
  codex,
  profileKey,
  plan,
  rank,
  disabled,
  onChange,
}: RanksPanelProps) {
  const entrada = profileKey ? codex?.profiles[profileKey] : undefined;
  const conRango = (entrada?.entries ?? []).filter(esRango);
  const otros = (entrada?.entries ?? []).filter((entry) => !esRango(entry));
  /** Escribir exige clave en el perfil Y rangos declarados. */
  const editable = rank !== undefined && plan.max > 0;

  return (
    <div className="mt-3 grid gap-4">
      <section className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="label-caps m-0">{plan.label}</p>
          {editable ? (
            <div className="flex gap-1">
              {Array.from({ length: plan.max + 1 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rank === n}
                  disabled={disabled}
                  onClick={() => onChange(n)}
                  className={`h-7 min-w-7 rounded-[2px] border px-1.5 font-mono text-[10.5px] tabular-nums transition-colors disabled:opacity-50 ${
                    rank === n
                      ? 'border-line-strong text-foreground'
                      : 'border-line text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {n === 0 ? sheetCopy.ranks.none : `${plan.prefix}${n}`}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {rank === undefined ? (
          <p className="m-0 mt-2 text-[11.5px] text-muted-foreground">
            {sheetCopy.ranks.unavailable}
          </p>
        ) : null}

        {!codex ? (
          <p className="mt-3 text-[11.5px] text-muted-foreground">{sheetCopy.codex.loading}</p>
        ) : !entrada ? (
          <p className="mt-3 text-[11.5px] text-muted-foreground">{sheetCopy.codex.empty}</p>
        ) : (
          <>
            {entrada.title ? (
              <p className="m-0 mt-2 text-[12.5px] font-semibold">{entrada.title}</p>
            ) : null}
            {entrada.description ? (
              <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                {entrada.description}
              </p>
            ) : null}

            <ul className="m-0 mt-3 list-none divide-y divide-line border-y border-line p-0">
              {conRango.map((r) => {
                const activo = typeof r.rank === 'number' && r.rank <= (rank ?? 0);
                return (
                  <li key={r.id} className="py-2">
                    <p className="m-0 flex items-baseline gap-2">
                      <span
                        className={`font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                          activo ? 'text-foreground' : 'text-muted-foreground'
                        }`}
                      >
                        {`${plan.prefix}${r.rank}`}
                      </span>
                      <span
                        className={`text-[12.5px] font-semibold ${activo ? '' : 'text-muted-foreground'}`}
                      >
                        {r.name}
                      </span>
                    </p>
                    {r.description ? (
                      <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                        {r.description}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {otros.length > 0 ? (
        <section className="min-w-0">
          <p className="label-caps m-0">{sheetCopy.codex.others}</p>
          <ul className="m-0 mt-2 list-none divide-y divide-line border-y border-line p-0">
            {otros.map((entry) => (
              <li key={entry.id} className="py-2">
                <p className="m-0 text-[12.5px] font-semibold">{entry.name}</p>
                {entry.description ? (
                  <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    {entry.description}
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
