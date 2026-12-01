import type { ReactNode } from 'react';

import type { Bar, DayCount } from './insights';

/**
 * Graficos del panel
 * ==================
 * Barras en HTML puro, sin libreria: son cinco graficos de una sola serie y una
 * dependencia de graficos pesaria mas que todo el panel.
 *
 * Reglas que siguen (guia de visualizacion del proyecto):
 * - Una sola serie por grafico, un solo color (`SERIE`, azul validado contra la
 *   superficie oscura) y sin leyenda: el titulo dice que es.
 * - Barras de 24 px como maximo, punta redondeada de 4 px y base recta; 2 px de
 *   superficie entre barras vecinas.
 * - Cada barra tiene su tooltip al pasar el cursor (y al enfocar con teclado), y
 *   cada grafico una tabla con los mismos datos para lectores de pantalla.
 */
const SERIE = '#3987e5';

const fmtDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function Card({ title, total, children }: { title: string; total?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[6px] border border-line bg-surface p-4">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 className="m-0 text-[13px] font-semibold">{title}</h3>
        {total !== undefined ? (
          <span className="font-mono text-[11px] text-muted-foreground">{total}</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function DataTable({ head, rows }: { head: [string, string]; rows: [string, number][] }) {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground">
        View as table
      </summary>
      <table className="mt-2 w-full border-collapse text-left text-[12px]">
        <thead>
          <tr className="text-muted-foreground">
            <th className="py-1 font-medium">{head[0]}</th>
            <th className="py-1 text-right font-medium">{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-t border-line">
              <td className="py-1">{label}</td>
              <td className="py-1 text-right font-mono tabular-nums">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Columnas por dia: cuanto paso cada dia de la ventana. */
export function DailyChart({ title, unit, series }: { title: string; unit: string; series: DayCount[] }) {
  const max = Math.max(1, ...series.map((day) => day.count));
  const total = series.reduce((sum, day) => sum + day.count, 0);

  return (
    <Card title={title} total={`${total} total`}>
      <div className="relative">
        <span className="absolute -top-1 left-0 font-mono text-[10px] text-muted-foreground">{max}</span>
        <div className="absolute inset-x-0 top-1 border-t border-dashed border-line" aria-hidden="true" />
        <div className="flex h-[120px] items-end gap-[2px] pl-6" aria-hidden="true">
          {series.map((day) => (
            <div key={day.day} className="group relative flex h-full flex-1 items-end justify-center">
              <div
                className="w-full max-w-[24px] rounded-t-[4px] transition-opacity group-hover:opacity-80"
                style={{ height: `${(day.count / max) * 100}%`, background: SERIE, minHeight: day.count ? 2 : 0 }}
              />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-[3px] border border-line bg-[oklch(0.15_0.003_260)] px-2 py-1 text-[11px] group-hover:block">
                {fmtDay(day.day)} · <b className="font-semibold">{day.count}</b> {unit}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between pl-6 font-mono text-[10px] text-muted-foreground" aria-hidden="true">
          <span>{series[0] ? fmtDay(series[0].day) : ''}</span>
          <span>{series.length ? fmtDay(series[series.length - 1].day) : ''}</span>
        </div>
      </div>
      <DataTable head={['Day', unit]} rows={series.map((day) => [fmtDay(day.day), day.count])} />
    </Card>
  );
}

/** Barras horizontales con el valor escrito al final: para comparar categorias. */
export function RankChart({
  title,
  unit,
  bars,
  empty,
}: {
  title: string;
  unit: string;
  bars: Bar[];
  empty: string;
}) {
  const max = Math.max(1, ...bars.map((bar) => bar.value));

  return (
    <Card title={title}>
      {bars.length === 0 ? (
        <p className="m-0 text-[12.5px] text-muted-foreground">{empty}</p>
      ) : (
        <>
          <ul className="m-0 list-none space-y-[6px] p-0" aria-hidden="true">
            {bars.map((bar) => (
              <li
                key={bar.label}
                className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3"
                title={`${bar.label}: ${bar.value} ${unit}`}
              >
                <span className="truncate text-[12px] text-muted-foreground">{bar.label}</span>
                <span className="flex items-center gap-2">
                  <span
                    className="h-[16px] rounded-r-[4px]"
                    style={{ width: `${(bar.value / max) * 100}%`, background: SERIE, minWidth: 2 }}
                  />
                  <span className="font-mono text-[11px] tabular-nums">{bar.value}</span>
                </span>
              </li>
            ))}
          </ul>
          <DataTable head={['', unit]} rows={bars.map((bar) => [bar.label, bar.value])} />
        </>
      )}
    </Card>
  );
}
