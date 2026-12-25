import { useEffect, useState } from 'react';

import type {
  BuildResult,
  Constraint,
  Equipment,
  GameTemplate,
  Item,
  LayoutId,
  SolveResponse,
} from '@zenith/shared-types';

import { gameCopy } from '../game/copy';
import { CompareBar } from './cockpit/CompareBar';
import { BuildRow } from './BuildRow';
import { LayoutSwitcher } from './cockpit/LayoutSwitcher';
import { PlotPanel } from './cockpit/PlotPanel';
import { SearchSummary } from './cockpit/SearchSummary';
import { ViewTabs } from './cockpit/ViewTabs';
import { formatCount } from './search-summary';

interface OptimizerResultProps {
  template: GameTemplate;
  objective: GameTemplate['objectives'][number];
  /** Ultima corrida. Sin corrida, la lista muestra solo la build puesta. */
  result?: SolveResponse;
  items: Item[];
  /** Equipo puesto: para marcar cual build ya es "mi build". */
  equipment?: Equipment;
  /** Guarda una build como el equipo del personaje. */
  onEquip?: (build: BuildResult) => void;
  /** Guarda una build con nombre, sin equiparla. */
  onSave?: (build: BuildResult) => void;
  /** La build puesta, con la forma de un resultado. `null` si no hay nada puesto. */
  equipped?: BuildResult | null;
  /** Condiciones de la corrida que produjo este resultado. */
  constraints?: Constraint[];
  profileName?: string;
  /** Cuantas builds se pidieron: para el pie `shown of expected`. */
  expected?: number;
  /** Contexto con el que se busca; las vistas declaradas en `ui.views` lo editan. */
  context?: Record<string, number>;
  onContext?: (next: Record<string, number>) => void;
  /** Presentacion elegida; solo se ofrece lo que la plantilla permite. */
  layout?: LayoutId;
  allowedLayouts?: readonly LayoutId[];
  onLayoutChange?: (next: LayoutId) => void;
  /** Evalua todos los objetivos de la plantilla para una build (panel de dano). */
  objectiveValues?: (build: BuildResult) => Record<string, number> | undefined;
  onRunWithoutConstraints?: () => void;
  onEditConstraints?: () => void;
}

interface Row {
  build: BuildResult;
  rank: number | null;
  equipped: boolean;
}

/**
 * Lista de resultados: una fila por build, ordenadas por puntaje, con la build
 * puesta como una fila mas. Al abrir una fila se ven sus piezas, sus stats con
 * la diferencia contra el equipo puesto y las condiciones que cumple.
 *
 * Sin corrida dibuja solo la fila de la build puesta: despues de recargar, el
 * jugador sigue viendo su build sin tener que volver a buscar.
 */
export function OptimizerResult({
  template,
  objective,
  result,
  items,
  equipment,
  onEquip,
  onSave,
  equipped = null,
  constraints,
  profileName,
  expected,
  context,
  onContext,
  layout,
  allowedLayouts,
  onLayoutChange,
  objectiveValues,
  onRunWithoutConstraints,
  onEditConstraints,
}: OptimizerResultProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const byId = new Map(items.map((item) => [item.id, item]));
  const best = result?.builds[0];

  /**
   * La ficha abierta se cierra solo cuando cambian las BUILDS (una busqueda
   * nueva). Cambiar de vista (CRIT/Avg/reaccion) crea un `result` nuevo con las
   * mismas builds reevaluadas: eso no debe colapsar la que estas mirando.
   */
  const buildsSignature = result
    ? result.builds.map((build) => build.itemIds.join('|')).join(';')
    : '';
  useEffect(() => {
    setOpenKey(null);
  }, [buildsSignature]);

  if (result && !best) {
    const message =
      result.stats.stoppedBy === 'usuario'
        ? gameCopy.cockpit.stoppedNoBuild
        : gameCopy.cockpit.noFeasible;

    return (
      <section className="rounded-[4px] border border-line bg-surface p-5">
        <h2 className="m-0 text-[16px] font-semibold tracking-[-0.01em]">
          {gameCopy.cockpit.noFeasibleTitle}
        </h2>
        <p className="mt-2 max-w-[62ch] text-[12.5px] leading-relaxed text-muted-foreground">
          {constraints && constraints.length > 0 ? gameCopy.cockpit.noFeasibleBody : message}
        </p>

        {constraints && constraints.length > 0 ? (
          <div className="mt-3 flex flex-col gap-1 rounded-[4px] border border-line bg-background px-3 py-2">
            {constraints.map((constraint, index) => {
              const stat = template.stats.find((entry) => entry.id === constraint.statId);
              return (
                <div
                  key={`${constraint.statId}-${index}`}
                  className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-baseline gap-2 text-[12px]"
                >
                  <span
                    className="font-mono text-[10px] text-[oklch(0.72_0.14_25)]"
                    aria-hidden="true"
                  >
                    ✕
                  </span>
                  <span className="text-muted-foreground">
                    {stat?.name ?? constraint.statId} ·{' '}
                    {constraint.max !== undefined
                      ? gameCopy.cockpit.constraintMost
                      : gameCopy.cockpit.constraintLeast}{' '}
                    {constraint.max ?? constraint.min}
                    {stat?.unit === 'percent' ? '%' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        {onRunWithoutConstraints || onEditConstraints ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {onRunWithoutConstraints ? (
              <button
                type="button"
                onClick={onRunWithoutConstraints}
                className="inline-flex h-8 items-center rounded-[2px] bg-primary px-3 text-[12.5px] font-bold text-primary-foreground transition-colors hover:bg-[oklch(0.99_0_0)]"
              >
                {gameCopy.cockpit.runWithoutConstraints}
              </button>
            ) : null}
            {onEditConstraints ? (
              <button
                type="button"
                onClick={onEditConstraints}
                className="inline-flex h-8 items-center rounded-[2px] border border-line px-3 text-[12.5px] font-semibold transition-colors hover:border-line-strong"
              >
                {gameCopy.cockpit.editConstraints}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
    );
  }

  const isEquipped = (build: BuildResult): boolean => {
    if (!equipment) return false;
    const equippedIds = template.slots.map((slot) => equipment[slot.id] ?? '');
    return (
      build.itemIds.length === equippedIds.length &&
      build.itemIds.every((itemId, index) => (itemId ?? '') === equippedIds[index])
    );
  };

  /**
   * El orden es el de la BUSQUEDA, no el del puntaje recien recalculado.
   *
   * Al cambiar de vista las builds se reevaluan con otro contexto y sus numeros
   * cambian; reordenar por ese numero haria que la insignia OPTIMAL cayera en una
   * build que la busqueda no eligio. La equipada, si no esta en la lista, va al
   * final.
   */
  const resultRows = result
    ? result.builds.map((build, index) => ({
        build,
        rank: (index + 1) as number | null,
        equipped: isEquipped(build),
      }))
    : [];
  const alreadyListed = resultRows.some((row) => row.equipped);

  const rows: Row[] = [
    ...resultRows,
    ...(equipped && !alreadyListed
      ? [{ build: equipped, rank: null as number | null, equipped: true }]
      : []),
  ];

  const keyOf = (row: Row) => (row.equipped ? 'equipped' : `rank-${row.rank}`);
  const openRow = openKey ? rows.find((row) => keyOf(row) === openKey) : undefined;
  /** Objetivos de la build abierta: alimentan el panel de dano de su ficha. */
  const openObjectives =
    objectiveValues && openRow ? objectiveValues(openRow.build) : undefined;

  if (rows.length === 0) return null;

  /**
   * Resumen de la busqueda en chips: condiciones (con su ancla) y valores de
   * contexto que la plantilla conoce. Se leen mientras se miran las builds, sin
   * volver a la hoja de setup.
   */
  const chips: { key: string; label: string }[] = [];
  for (const [index, constraint] of (constraints ?? []).entries()) {
    const stat = template.stats.find((entry) => entry.id === constraint.statId);
    const isMax = constraint.max !== undefined;
    const value = (isMax ? constraint.max : constraint.min) ?? 0;
    chips.push({
      key: `c-${constraint.statId}-${index}`,
      label: `${constraint.pinned ? '⚓ ' : ''}${stat?.name ?? constraint.statId} ${isMax ? '≤' : '≥'} ${value}${
        stat?.unit === 'percent' ? '%' : ''
      }`,
    });
  }
  for (const [id, value] of Object.entries(context ?? {})) {
    const def = template.context?.values?.[id];
    const cond = template.context?.conditionals?.[id];
    if (!def && !cond) continue;
    chips.push({ key: `x-${id}`, label: `${def?.label ?? cond?.label ?? id}: ${value}` });
  }

  const showViewBar =
    Boolean(onContext) ||
    Boolean(layout && allowedLayouts && onLayoutChange) ||
    chips.length > 0;

  return (
    <section className="overflow-clip rounded-[4px] border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-background px-4 py-2.5">
        <h2 className="m-0 text-[16px] font-semibold tracking-[-0.01em]">
          {result ? gameCopy.cockpit.bestBuilds : gameCopy.cockpit.currentBuild}
        </h2>
        {result ? (
          <SearchSummary stats={result.stats} />
        ) : (
          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
            {objective.name}
          </span>
        )}
      </div>

      {/*
        Vistas, layout y chips pegados bajo la barra de setup: al hacer scroll
        dentro de una ficha larga se puede seguir cambiando CRIT/Avg/reaccion
        sin volver arriba.
      */}
      {showViewBar ? (
        <div className="sticky top-[calc(4rem+var(--setup-bar-height,0px))] z-20 border-b border-line bg-background">
          {onContext || (layout && allowedLayouts && onLayoutChange) ? (
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-1.5">
              {onContext ? (
                <ViewTabs template={template} value={context ?? {}} onChange={onContext} />
              ) : null}
              {layout && allowedLayouts && onLayoutChange ? (
                <LayoutSwitcher layout={layout} allowed={allowedLayouts} onChange={onLayoutChange} />
              ) : null}
            </div>
          ) : null}

          {chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-4 py-1.5">
              {chips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-muted-foreground"
                >
                  {chip.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <ul
        className={
          layout === 'grid'
            ? 'm-0 grid list-none gap-2 p-2 sm:grid-cols-2'
            : 'm-0 list-none p-0'
        }
      >
        {rows.map((row) => {
          const key = row.equipped ? 'equipped' : `rank-${row.rank}`;
          return (
            <BuildRow
              key={key}
              dense={layout === 'compact'}
              card={layout === 'grid'}
              template={template}
              objectiveFormula={objective.formula}
              build={row.build}
              rank={row.rank}
              equipped={row.equipped}
              baseline={equipped}
              provenOptimal={result?.stats.provenOptimal ?? false}
              constraints={constraints}
              items={byId}
              open={openKey === key}
              onToggle={() => setOpenKey((current) => (current === key ? null : key))}
              onEquip={onEquip}
              onSave={onSave}
              profileName={profileName}
              evaluated={result?.stats.evaluated}
              elapsedMs={result?.stats.elapsedMs}
              objectiveValues={openObjectives}
            />
          );
        })}
      </ul>

      {result && template.ui?.plots?.length ? (
        <PlotPanel template={template} builds={result.builds} />
      ) : null}

      {result ? (
        <CompareBar
          template={template}
          objective={objective}
          builds={result.builds}
          items={items}
          equipped={equipped}
        />
      ) : null}

      {result ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-background px-4 py-2.5">
          <span className="label-caps">
            {gameCopy.cockpit.rowsShown(
              rows.length,
              Math.max(rows.length, expected ?? rows.length),
            )}
          </span>
          <span className="font-mono text-[9.5px] text-muted-foreground">
            {formatCount(result.stats.evaluated)} {gameCopy.cockpit.evaluatedNow}
          </span>
        </div>
      ) : null}
    </section>
  );
}
