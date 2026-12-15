import type { GameTemplate, UiDef } from '@zenith/shared-types';

type ViewDef = NonNullable<NonNullable<UiDef['views']>>[number];

export interface ViewGroup {
  group: string;
  views: ViewDef[];
}

/**
 * Las vistas declaradas en `template.ui.views`, agrupadas.
 *
 * Las pestanas de dano (Non-CRIT / Avg / CRIT y las reacciones) no viven en el
 * codigo: la plantilla declara cada vista con los valores de contexto que fija
 * y aqui se pintan. Un juego sin `ui.views` no muestra ninguna barra.
 */
export function groupViews(views: readonly ViewDef[] | undefined): ViewGroup[] {
  if (!views || views.length === 0) return [];
  const byGroup = new Map<string, ViewDef[]>();
  for (const view of views) {
    const key = view.group ?? '';
    const list = byGroup.get(key) ?? [];
    list.push(view);
    byGroup.set(key, list);
  }
  return [...byGroup.entries()].map(([group, list]) => ({ group, views: list }));
}

/** Valores por defecto que la plantilla declara para el contexto. */
export function contextValuesOf(template: GameTemplate): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, def] of Object.entries(template.context?.values ?? {})) out[id] = def.default;
  return out;
}

/**
 * Vista activa de un grupo: la primera cuyos valores de contexto coinciden con
 * los efectivos (los dejados por el jugador o, si no, el defecto de la
 * plantilla). Una vista sin contexto no se autoselecciona: siempre encajaria.
 */
export function activeViewOf(
  views: readonly ViewDef[],
  effective: Record<string, number>,
): ViewDef | undefined {
  return views.find((view) => {
    const entries = Object.entries(view.context ?? {});
    if (entries.length === 0) return false;
    return entries.every(([key, val]) => Math.abs((effective[key] ?? 0) - val) < 1e-9);
  });
}

/**
 * Fija el contexto de la vista elegida dentro de su grupo: borra las claves de
 * las demas vistas del grupo y aplica las de la elegida, sin tocar otros
 * grupos ni valores ajenos (enemigo, nivel de talento...).
 */
export function applyView(
  views: readonly ViewDef[],
  chosen: ViewDef,
  value: Record<string, number>,
): Record<string, number> {
  const next: Record<string, number> = { ...value };
  for (const view of views) {
    for (const key of Object.keys(view.context ?? {})) {
      delete next[key];
    }
  }
  for (const [key, val] of Object.entries(chosen.context ?? {})) {
    next[key] = val;
  }
  return next;
}

const idle =
  'rounded-[2px] border border-line px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:opacity-40';
const active =
  'rounded-[2px] border border-line-strong bg-raised px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground disabled:opacity-40';

export interface ViewTabsProps {
  template: GameTemplate;
  value: Record<string, number>;
  onChange: (next: Record<string, number>) => void;
  disabled?: boolean;
}

export function ViewTabs({ template, value, onChange, disabled }: ViewTabsProps) {
  const groups = groupViews(template.ui?.views);
  if (groups.length === 0) return null;

  const effective: Record<string, number> = { ...contextValuesOf(template), ...value };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {groups.map(({ group, views }) => {
        const current = activeViewOf(views, effective);
        return (
          <div
            key={group || 'views'}
            role="group"
            aria-label={group || 'views'}
            className="flex flex-wrap items-center gap-1"
          >
            {views.map((view) => {
              const isActive = current?.id === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={isActive}
                  className={isActive ? active : idle}
                  onClick={() => onChange(applyView(views, view, value))}
                >
                  {view.label}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
