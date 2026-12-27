import type { BuildResult, GameTemplate } from '@zenith/shared-types';

interface PlotPanelProps {
  template: GameTemplate;
  builds: readonly BuildResult[];
}

/** Valor de un eje: `score` es la puntuacion; el resto, derivado o stat final. */
function axisValue(build: BuildResult, key: string): number {
  if (key === 'score') return build.score;
  const derivado = build.derivedStats?.[key];
  if (typeof derivado === 'number' && Number.isFinite(derivado)) return derivado;
  const stat = build.finalStats[key];
  return typeof stat === 'number' && Number.isFinite(stat) ? stat : 0;
}

function axisLabel(template: GameTemplate, key: string): string {
  if (key === 'score') return 'Score';
  return (
    template.derived.find((d) => d.id === key)?.name ??
    template.stats.find((s) => s.id === key)?.name ??
    key
  );
}

/**
 * Grafica del podio: una nube de puntos con las builds encontradas sobre dos
 * ejes declarados en `template.ui.plots`. Sirve para ver cuanto se pierde al
 * bajar del optimo. Sin plots declarados no se pinta nada.
 */
export function PlotPanel({ template, builds }: PlotPanelProps) {
  const plot = template.ui?.plots?.[0];
  if (!plot || builds.length === 0) return null;

  const points = builds.map((build) => ({
    x: axisValue(build, plot.x),
    y: axisValue(build, plot.y),
    score: build.score,
  }));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;

  const W = 600;
  const H = 170;
  const padL = 44;
  const padR = 14;
  const padT = 12;
  const padB = 26;
  const px = (x: number) => padL + ((x - minX) / spanX) * (W - padL - padR);
  const py = (y: number) => H - padB - ((y - minY) / spanY) * (H - padT - padB);

  return (
    <div className="border-t border-line bg-background px-4 py-3">
      <p className="label-caps m-0 mb-1.5">{plot.label}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={plot.label}
      >
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="currentColor" strokeOpacity="0.2" />
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="currentColor" strokeOpacity="0.2" />
        <text x={padL} y={H - 8} fontSize="8" fill="currentColor" fillOpacity="0.6">
          {axisLabel(template, plot.x)}
        </text>
        <text x={4} y={padT + 6} fontSize="8" fill="currentColor" fillOpacity="0.6">
          {axisLabel(template, plot.y)}
        </text>
        {points.map((point, index) => (
          <circle
            key={index}
            cx={px(point.x)}
            cy={py(point.y)}
            r={index === 0 ? 4 : 2.6}
            fill={index === 0 ? 'oklch(0.72 0.14 150)' : 'oklch(0.75 0.13 250)'}
            fillOpacity={index === 0 ? 1 : 0.8}
          >
            <title>
              #{index + 1} · {plot.x} {point.x.toFixed(1)} · {plot.y} {point.y.toFixed(1)}
            </title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
