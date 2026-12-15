import type { BuildResult, Constraint, GameTemplate, Item } from '@zenith/shared-types';
import { rollValueOf } from '@zenith/shared-types';

import { cn } from '../../lib/cn';
import { itemIconUrls } from '../../lib/images';
import { gameCopy } from '../game/copy';
import { ItemGlyph } from '../inventory/ItemGlyph';
import { ItemHoverCard } from '../inventory/ItemHoverCard';
import { conditionResults } from './conditions';
import { scoreBreakdown } from './score-breakdown';
import { formatDelta, formatNumber, formatStat } from './stat-format';

interface BuildRowProps {
  template: GameTemplate;
  /** Formula del objetivo, para el desglose del puntaje. */
  objectiveFormula?: string;
  build: BuildResult;
  /** Posicion en el ranking; `null` para la build equipada. */
  rank: number | null;
  equipped: boolean;
  /** Build puesta, para los deltas y las condiciones. `null` si no hay nada puesto. */
  baseline: BuildResult | null;
  /** `true` cuando el motor demostro que la #1 es la mejor combinacion. */
  provenOptimal: boolean;
  /** Condiciones con las que corrio la busqueda. */
  constraints: Constraint[] | undefined;
  items: Map<string, Item>;
  open: boolean;
  onToggle: () => void;
  onEquip?: (build: BuildResult) => void;
  /** Guarda la build con nombre, sin equiparla. */
  onSave?: (build: BuildResult) => void;
  profileName?: string;
  evaluated?: number;
  elapsedMs?: number;
  /** Vista Compact: fila mas baja y letra mas pequena. */
  dense?: boolean;
  /** Vista Grid: la fila se pinta como tarjeta dentro de una rejilla. */
  card?: boolean;
  /** Objetivos de la plantilla evaluados para ESTA build (panel de dano). */
  objectiveValues?: Record<string, number>;
}

const MAX_SETS = 2;

/**
 * Valor de una estadistica TAL COMO SE ENSENA.
 *
 * `finalStats` guarda el acumulado interno, que no siempre es el numero que el
 * jugador reconoce: una estadistica puede ser "lo que suman las piezas" y el
 * valor real salir de aplicar la base y un porcentaje. Eso lo hace un derivado,
 * y pintar el acumulado crudo deja al jugador con una cifra que no cuadra con
 * la que ve en el juego.
 *
 * Que derivado representa a que stat lo declara la PLANTILLA en
 * `stats[].displayAs`, igual que declara las formulas. La interfaz no adivina
 * nada: si no hay mapeo, se devuelve el valor crudo.
 *
 * Se exporta porque el comparador usa la misma regla; dos criterios distintos
 * para el mismo numero es como aparecen las incoherencias entre pantallas.
 */
export function valorVisibleDe(
  build: BuildResult,
  template: GameTemplate,
  statId: string,
): number {
  const derivado = template.stats.find((s) => s.id === statId)?.displayAs;
  if (derivado) {
    const v = build.derivedStats?.[derivado];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return build.finalStats[statId] ?? 0;
}

/**
 * Una build de la lista: fila compacta y, al abrirla, piezas, stats con su
 * diferencia contra el equipo puesto y las condiciones que cumple. Reemplaza a
 * la tarjeta por build: la lista se lee como tabla, no como pila de cajas.
 */
export function BuildRow({
  template,
  objectiveFormula,
  build,
  rank,
  equipped,
  baseline,
  provenOptimal,
  constraints,
  items,
  open,
  onToggle,
  onEquip,
  onSave,
  profileName,
  evaluated,
  elapsedMs,
  dense = false,
  card = false,
  objectiveValues,
}: BuildRowProps) {
  const reports = template.ui?.reports ?? [];
  const slots = template.slots.map((slot, index) => ({
    slot,
    item: items.get(build.itemIds[index] ?? ''),
  }));
  const delta = baseline ? build.score - baseline.score : undefined;
  const showDelta = baseline !== null;
  const conditions = conditionResults(template, constraints, build.finalStats);

  /**
   * Valor que se PINTA por stat en "Current stats".
   *
   * `finalStats` es el acumulado interno, no lo que el jugador llama por su
   * nombre: puede ser "lo que suman las piezas" mientras el valor real sale de
   * aplicar la base y un porcentaje. Ensenar el crudo deja una cifra que no
   * cuadra con la del juego, y al comparar con otra herramienta parece una
   * diferencia enorme que no existe.
   *
   * El mapeo lo declara la PLANTILLA (`stats[].displayAs`), no este componente:
   * que stat representa a cual es conocimiento del juego, no de la interfaz. Si
   * la plantilla no lo declara, se pinta el valor crudo como siempre.
   */
  const valorVisible = (id: string): number => valorVisibleDe(build, template, id);

  const visibleStats = template.stats.filter((stat) => Math.abs(valorVisible(stat.id)) > 0.05);
  const sets = build.activeSets.slice(0, MAX_SETS);
  const moreSets = Math.max(0, build.activeSets.length - MAX_SETS);
  const panelId = `build-${rank ?? 'equipped'}-panel`;
  /** Los sumandos que la formula del objetivo usa, con su valor en esta build. */
  const desglose = objectiveFormula ? scoreBreakdown(template, objectiveFormula, build) : [];

  return (
    <li
      className={cn(
        card ? 'overflow-hidden rounded-[4px] border border-line bg-surface' : 'border-b border-line last:border-b-0',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={rank === null ? gameCopy.cockpit.equippedRow : `#${rank}`}
        className={cn(
          'grid w-full grid-cols-[12px_22px_1fr_auto] items-center gap-x-2.5 gap-y-1.5 px-4 py-2.5 text-left transition-colors hover:bg-raised',
          dense
            ? 'min-[861px]:h-[38px] min-[861px]:grid-cols-[12px_20px_84px_62px_minmax(0,1fr)_auto_72px] min-[861px]:py-0'
            : 'min-[861px]:h-[46px] min-[861px]:grid-cols-[12px_24px_96px_72px_minmax(0,1fr)_auto_84px] min-[861px]:py-0',
          open && 'bg-raised shadow-[inset_2px_0_0_var(--color-foreground)]',
          equipped && open && 'shadow-[inset_2px_0_0_var(--color-line-strong)]',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex text-muted-foreground transition-transform duration-150',
            open && 'rotate-90 text-foreground',
          )}
        >
          <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M8 5l5 5-5 5" />
          </svg>
        </span>

        <span className="font-mono text-[10.5px] text-muted-foreground">
          {rank === null ? '—' : String(rank).padStart(2, '0')}
        </span>

        <span className={cn('font-mono font-semibold tabular-nums', dense ? 'text-[13px]' : 'text-[14.5px]')}>
          {formatNumber(build.score)}
        </span>

        <span
          className={cn(
            'text-end font-mono text-[11px] tabular-nums',
            delta === undefined || Math.abs(delta) < 1e-9
              ? 'text-muted-foreground'
              : delta > 0
                ? 'text-[oklch(0.72_0.14_150)]'
                : 'text-[oklch(0.72_0.14_25)]',
          )}
        >
          {delta === undefined || Math.abs(delta) < 1e-9
            ? '—'
            : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta))}`}
        </span>

        <span className="col-span-full flex gap-1 min-[861px]:col-auto">
          {slots.map(({ slot, item }) => (
            <ItemHoverCard
              key={slot.id}
              as="span"
              className="grid h-[22px] w-[22px] place-items-center rounded-[2px] bg-muted text-muted-foreground"
              template={template}
              item={item}
            >
              {item ? (
                <ItemGlyph
                  name={item.name}
                  sources={itemIconUrls(template.assets, item)}
                  className="h-[22px] w-[22px] rounded-[2px] border-0 text-[7px]"
                />
              ) : (
                <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              )}
            </ItemHoverCard>
          ))}
        </span>

        <span className="hidden gap-1 min-[861px]:flex">
          {sets.map((set) => (
            <span
              key={set.setId}
              className="inline-flex h-[19px] items-center rounded-[2px] bg-muted px-1.5 font-mono text-[9.5px] whitespace-nowrap"
            >
              {set.pieces}× {set.name}
            </span>
          ))}
          {moreSets > 0 ? (
            <span className="inline-flex h-[19px] items-center rounded-[2px] bg-muted px-1.5 font-mono text-[9.5px]">
              +{moreSets}
            </span>
          ) : null}
        </span>

        <span
          className={cn(
            'hidden text-end font-mono text-[9px] uppercase tracking-[0.08em] min-[861px]:block',
            equipped
              ? 'text-foreground'
              : rank === 1 && provenOptimal
                ? 'text-[oklch(0.76_0.13_155)]'
                : 'text-muted-foreground',
          )}
        >
          {equipped
            ? gameCopy.cockpit.equippedRow
            : rank === 1 && provenOptimal
              ? gameCopy.cockpit.optimal
              : ''}
        </span>
      </button>

      <div
        id={panelId}
        role="region"
        aria-label={`${rank === null ? gameCopy.cockpit.equippedRow : `#${rank}`} build details`}
        hidden={!open}
      >
        {/*
          La fila plegable ya ensena rank, score, delta, sets y estado. Repetir
          todo eso aqui seria duplicarlo dos lineas mas abajo. Lo que la ficha
          necesita arriba son las ACCIONES: Equip y Save, sin tener que bajar
          hasta el final del desglose.
        */}
        {!equipped && onEquip ? (
          <div className="flex flex-wrap items-center justify-end gap-1.5 border-b border-line px-4 py-2">
            {rank === 1 && provenOptimal ? (
              <span className="mr-auto font-mono text-[9px] uppercase tracking-[0.08em] text-[oklch(0.76_0.13_155)]">
                {gameCopy.cockpit.optimal}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => onEquip(build)}
              className="inline-flex h-8 items-center justify-center rounded-[2px] border border-transparent bg-primary px-3 text-[12.5px] font-bold text-primary-foreground transition-colors hover:bg-[oklch(0.99_0_0)] active:scale-[0.98]"
            >
              {gameCopy.cockpit.equip}
            </button>
            {onSave ? (
              <button
                type="button"
                onClick={() => onSave(build)}
                className="inline-flex h-8 items-center justify-center rounded-[2px] border border-line px-3 text-[12.5px] font-semibold text-foreground transition-colors hover:border-line-strong"
              >
                {gameCopy.cockpit.saved.saveAs}
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-2.5 p-2.5 pt-0 min-[861px]:grid-cols-2 min-[1081px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_280px]">
          <div className="min-w-0 rounded-[4px] border border-line bg-background p-3 min-[861px]:col-span-2 min-[1081px]:col-span-3">
            <div className="mb-2 flex items-baseline justify-between gap-2.5">
              <span className="label-caps">{gameCopy.cockpit.pieces}</span>
              <span className="label-caps">{build.itemIds.filter(Boolean).length}</span>
            </div>

            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
              {slots.map(({ slot, item }) => (
                <ItemHoverCard
                  key={slot.id}
                  as="div"
                  className="min-w-0 rounded-[4px] border border-line bg-surface p-2"
                  template={template}
                  item={item}
                >
                  <div className="flex items-center gap-2">
                    <ItemGlyph
                      name={item?.name ?? slot.name}
                      rarity={item?.rarity}
                      sources={item ? itemIconUrls(template.assets, item) : []}
                      className="h-9 w-9 shrink-0 text-[8px]"
                    />
                    <div className="min-w-0">
                      <p className="m-0 truncate text-[11.5px] font-semibold leading-tight">
                        {item?.name ?? gameCopy.cockpit.emptySlot}
                      </p>
                      <p className="m-0 truncate font-mono text-[8.5px] uppercase tracking-[0.06em] text-muted-foreground">
                        {slot.name}
                        {item?.level === undefined ? '' : ` · Lv. ${item.level}`}
                      </p>
                    </div>
                  </div>
                  {item ? (
                    <>
                      <ul className="m-0 mt-2 list-none space-y-0.5 p-0">
                        {Object.entries(item.stats).map(([statId, value]) => {
                          const stat = template.stats.find((entry) => entry.id === statId);
                          return (
                            <li
                              key={statId}
                              className="flex items-baseline justify-between gap-2 font-mono text-[9.5px]"
                            >
                              <span className="min-w-0 truncate text-muted-foreground">
                                {stat?.name ?? statId}
                              </span>
                              <span className="shrink-0 tabular-nums text-foreground">
                                {formatStat(value, stat)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      {(() => {
                        const rv = rollValueOf(item, template.efficiency);
                        if (rv === undefined) return null;
                        return (
                          <p className="m-0 mt-2 flex items-baseline justify-between border-t border-line pt-1.5 font-mono text-[9px]">
                            <span className="text-muted-foreground">RV</span>
                            <span className="font-semibold tabular-nums text-[oklch(0.75_0.13_250)]">
                              {rv.toFixed(1)}
                            </span>
                          </p>
                        );
                      })()}
                    </>
                  ) : null}
                </ItemHoverCard>
              ))}
            </div>
          </div>

          <div className="min-w-0 rounded-[4px] border border-line bg-background p-3">
            <div className="mb-2 flex items-baseline justify-between gap-2.5">
              <span className="label-caps">{gameCopy.cockpit.currentStats}</span>
              {showDelta ? (
                <span className="label-caps">{gameCopy.cockpit.deltaEquipped}</span>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              {visibleStats.map((stat) => {
                const value = valorVisible(stat.id);
                const previo = baseline ? valorVisibleDe(baseline, template, stat.id) : undefined;
                const diff = previo === undefined ? undefined : value - previo;
                return (
                  <div
                    key={stat.id}
                    className={`grid items-baseline gap-2 text-[12px] ${
                      showDelta
                        ? 'grid-cols-[minmax(0,1fr)_76px_56px]'
                        : 'grid-cols-[minmax(0,1fr)_76px]'
                    }`}
                  >
                    <span className="truncate text-muted-foreground">{stat.name}</span>
                    <span className="text-end font-mono text-[12px] tabular-nums">
                      {formatStat(value, stat)}
                    </span>
                    {showDelta ? (
                      <span
                        className={cn(
                          'text-end font-mono text-[10.5px] tabular-nums',
                          diff === undefined || Math.abs(diff) < 1e-9
                            ? 'text-muted-foreground'
                            : diff > 0
                              ? 'text-[oklch(0.72_0.14_150)]'
                              : 'text-[oklch(0.72_0.14_25)]',
                        )}
                      >
                        {diff === undefined ? '—' : formatDelta(diff, stat)}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {conditions.length > 0 ? (
              <div className="mt-2.5 flex flex-col gap-1 border-t border-line pt-2">
                {conditions.map((condition) => (
                  <div
                    key={`${condition.statId}-${condition.kind}`}
                    className="grid grid-cols-[12px_minmax(0,1fr)_auto] items-baseline gap-2 text-[11.5px]"
                    title={
                      condition.met
                        ? gameCopy.cockpit.conditionMet
                        : gameCopy.cockpit.conditionMissed
                    }
                  >
                    <span
                      className={cn(
                        'font-mono text-[10px]',
                        condition.met
                          ? 'text-[oklch(0.72_0.14_150)]'
                          : 'text-[oklch(0.72_0.14_25)]',
                      )}
                      aria-hidden="true"
                    >
                      {condition.met ? '✓' : '✕'}
                    </span>
                    <span className="min-w-0 truncate text-muted-foreground">
                      {condition.name} ·{' '}
                      {condition.kind === 'max'
                        ? gameCopy.cockpit.constraintMost
                        : gameCopy.cockpit.constraintLeast}{' '}
                      {formatStat(condition.limit, template.stats.find((s) => s.id === condition.statId))}
                    </span>
                    <span className="text-end font-mono text-[10.5px] tabular-nums">
                      {formatStat(
                        condition.actual,
                        template.stats.find((s) => s.id === condition.statId),
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {reports.length > 0 && objectiveValues ? (
            <div className="min-w-0 rounded-[4px] border border-line bg-background p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2.5">
                <span className="label-caps">{gameCopy.cockpit.damage}</span>
              </div>
              <div className="flex flex-col gap-3">
                {reports.map((report) => (
                  <div key={report.id}>
                    <p className="m-0 mb-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                      {report.label}
                    </p>
                    <div className="flex flex-col gap-1">
                      {report.objectives.map((id) => {
                        const value = objectiveValues[id];
                        if (value === undefined) return null;
                        const obj = template.objectives.find((entry) => entry.id === id);
                        return (
                          <div
                            key={id}
                            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 text-[11.5px]"
                          >
                            <span className="truncate text-muted-foreground">
                              {obj?.name ?? id}
                            </span>
                            <span className="font-mono text-[11.5px] tabular-nums">
                              {formatNumber(value)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div
            className={cn(
              'flex min-w-0 flex-col rounded-[4px] border border-line bg-background p-3',
              reports.length === 0 || !objectiveValues ? 'min-[1081px]:col-span-2' : undefined,
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="label-caps">{gameCopy.cockpit.score}</span>
              <span className="font-mono text-[11px] tabular-nums text-foreground">
                {formatNumber(build.score)}
              </span>
            </div>

            {/*
              Desglose: los sumandos que la formula del objetivo usa, con su
              valor en ESTA build. No se reparte el puntaje entre ellos porque
              una formula multiplicativa no se descompone en sumandos, y dar
              porcentajes de aporte seria inventar.
            */}
            {desglose.length >= 2 ? (
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                {desglose.map((fila) => (
                  <div key={fila.id} className="contents">
                    <dt
                      className={cn(
                        'm-0 truncate text-[11px]',
                        fila.fromStats ? 'text-muted-foreground' : 'text-foreground',
                      )}
                      title={fila.fromStats ? undefined : 'Derived value'}
                    >
                      {fila.label}
                    </dt>
                    <dd className="m-0 text-end font-mono text-[11px] tabular-nums">
                      {formatNumber(fila.value)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                {gameCopy.cockpit.scoreWipNote}
              </p>
            )}

            {equipped ? (
              <p className="mt-2 text-[12px] text-muted-foreground">
                {profileName
                  ? gameCopy.cockpit.alreadyOn(profileName)
                  : gameCopy.cockpit.equippedRow}
              </p>
            ) : null}

            {evaluated === undefined ? null : (
              <p className="mt-auto pt-3 font-mono text-[9px] text-muted-foreground">
                {formatNumber(evaluated)} {gameCopy.cockpit.evaluatedNow} ·{' '}
                {((elapsedMs ?? 0) / 1000).toFixed(1)} s
              </p>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
