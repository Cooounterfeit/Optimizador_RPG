import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import type { Evaluacion } from '@zenith/core-engine';
import type {
  BaseProfile,
  Constraint,
  EffectSelection,
  Equipment,
  GameTemplate,
  Item,
  SkillSelection,
} from '@zenith/shared-types';
import { effectPointer } from '@zenith/shared-types';

import { gameCopy } from '../../game/copy';
import { EffectsPanel } from '../../effects/EffectsPanel';
import { ItemGlyph } from '../../inventory/ItemGlyph';
import { ItemHoverCard } from '../../inventory/ItemHoverCard';
import { itemIconUrls } from '../../../lib/images';
import { CharacterPanel } from '../CharacterPanel';
import { ConstraintEditor } from '../ConstraintEditor';
import type { ConstraintImpact } from '../constraints-impact';
import { objectivesFor, resolveObjective } from '../objective-list';
import { ContextPanel } from './ContextPanel';
import { WeaponPicker } from './WeaponPicker';
import { TeamPicker, declaredAllies } from './TeamPicker';
import { TalentPanel } from './TalentPanel';
import { InventoryFilterPanel } from './InventoryFilterPanel';
import { SavedBuildsPanel } from './SavedBuildsPanel';
import type { InventoryFilter } from '../inventory-filter';
import type { SavedBuild } from '@zenith/data-access';
import { formatStat } from '../stat-format';
import { overBudget } from '../skill-points';
import type { SkillPoints } from '../skill-points';

interface SetupSheetProps {
  id: string;
  template: GameTemplate;
  profile: (BaseProfile & { base: Record<string, number> }) | undefined;
  open: boolean;
  focusBlock: 'character' | 'constraints' | 'weapons' | null;
  objectiveId: string;
  onObjective: (id: string) => void;
  constraints: Constraint[];
  onConstraints: (next: Constraint[]) => void;
  /** Impacto de quitar cada condicion, ya calculado (mismo orden). */
  constraintImpact?: ConstraintImpact[] | null;
  onComputeConstraintImpact?: () => void;
  /** Ranura de arma del juego, si declara una. Sin ella no hay selector. */
  weaponSlot: string | undefined;
  chosenWeapons: readonly string[];
  onWeapons: (ids: string[]) => void;
  /** Aliados elegidos. Vacio = ninguno aporta. */
  chosenAllies: readonly string[];
  onAllies: (ids: string[]) => void;
  /** Build puesta de cada aliado, para decir si aporta o no. */
  allyBuilds: Record<string, Equipment>;
  /** Guarda la build de un aliado: es lo que da valor a su buff. */
  onAllyBuild: (profileId: string, slots: Equipment) => Promise<void>;
  /** Talentos elegidos y su guardado. Sin talentos declarados no se dibuja. */
  talents?: { selection: Record<string, number>; onChange: (next: Record<string, number>) => void };
  /** Que piezas entran en la busqueda. */
  pool?: {
    filter: InventoryFilter;
    onChange: (next: InventoryFilter) => void;
    owners: Map<string, string>;
    /** Principal fijado por ranura: es decision de esta busqueda. */
    mainStatPin: Record<string, string | string[]>;
    onMainStatPin: (next: Record<string, string | string[]>) => void;
  };
  /** Builds guardadas del personaje. */
  saved?: {
    builds: SavedBuild[];
    ready: boolean;
    error: string | null;
    known: ReadonlySet<string>;
    onEquip: (slots: Equipment) => void;
    onRename: (id: string, name: string) => void;
    onDuplicate: (id: string) => void;
    onRemove: (id: string) => void;
    comparing: readonly string[];
    onCompare: (id: string) => void;
    onSaveCurrent: () => void;
  };
  equipment: Equipment;
  items: Item[];
  equipmentReady: boolean;
  evaluation: Evaluacion | null;
  skillsSelection: SkillSelection | undefined;
  skillPoints: SkillPoints | undefined;
  running: boolean;
  onChangeCharacter: () => void;
  /** Contexto elegido, por id SIN prefijo. */
  context: Record<string, number>;
  onContext: (next: Record<string, number>) => void;
  /** Efectos activos (pociones, buffs). Vacio = ninguno. */
  effects: readonly EffectSelection[];
  onEffects: (next: EffectSelection[]) => void;
  onSaveBase: (base: Record<string, number>) => Promise<void> | void;
}

/**
 * Hoja de setup: los tres bloques que no se editan a diario (personaje, equipo
 * puesto y reglas completas). Se abre desde la barra y crece hacia abajo; en
 * pantallas altas scrollea sola para no empujar la lista fuera de vista.
 */
export function SetupSheet({
  id,
  template,
  profile,
  open,
  focusBlock,
  objectiveId,
  onObjective,
  constraints,
  onConstraints,
  constraintImpact,
  onComputeConstraintImpact,
  weaponSlot,
  chosenWeapons,
  onWeapons,
  chosenAllies,
  onAllies,
  allyBuilds,
  onAllyBuild,
  talents,
  pool,
  saved,
  equipment,
  items,
  equipmentReady,
  evaluation,
  skillsSelection,
  skillPoints,
  running,
  onChangeCharacter,
  context,
  onContext,
  effects,
  onEffects,
  onSaveBase,
}: SetupSheetProps) {
  const character = useRef<HTMLDivElement | null>(null);
  const constraintsBlock = useRef<HTMLDivElement | null>(null);
  const weaponsBlock = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !focusBlock) return;
    const target =
      focusBlock === 'character'
        ? character.current
        : focusBlock === 'weapons'
          ? weaponsBlock.current
          : constraintsBlock.current;
    target?.focus();
  }, [open, focusBlock]);

  const byId = new Map(items.map((item) => [item.id, item]));
  const pieces = template.slots.map((slot) => ({ slot, item: byId.get(equipment[slot.id] ?? '') }));
  const equippedCount = pieces.filter(({ item }) => item !== undefined).length;
  const objetivos = objectivesFor(template, profile?.id);
  const objective = resolveObjective(template, profile?.id, objectiveId);
  const nodes = (template.skillTrees ?? []).flatMap((tree) => tree.nodes);
  const over = overBudget(skillPoints);
  /**
   * Sin contexto declarado no hay bloque que pintar. Es lo que mantiene la
   * pantalla igual de corta en los juegos que no lo usan.
   */
  const hasContext =
    Object.keys(template.context?.values ?? {}).length > 0 ||
    Object.keys(template.context?.conditionals ?? {}).length > 0;
  /**
   * Los efectos van al lado del contexto: los dos son "el mundo contra el que
   * se mide la build". Sin declaracion no hay bloque, y la hoja queda igual.
   */
  const effectsPointer = effectPointer(template);
  const effectLabels = effectsPointer?.definitions.length
    ? (effectsPointer.labels ?? {})
    : null;
  const hasModeledEffects =
    effectsPointer?.definitions.some((definition) => definition.perLevel.length > 0) ?? false;
  const showEffects = Boolean(effectLabels) && (hasModeledEffects || effects.length > 0);
  const chosen = Object.entries(skillsSelection ?? {})
    .filter(([, rank]) => rank > 0)
    .map(([nodeId, rank]) => {
      const node = nodes.find((entry) => entry.id === nodeId);
      return node ? { node, rank } : null;
    })
    .filter((entry): entry is { node: (typeof nodes)[number]; rank: number } => entry !== null);

  return (
    <div
      id="setup-sheet"
      className={`grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none ${
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
      }`}
    >
      <div className="min-h-0 overflow-hidden">
        {open ? (
          <div className="grid gap-2.5 border-x border-b border-line bg-background p-2.5 rounded-b-[4px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:max-h-[min(62dvh,560px)] lg:overflow-y-auto xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div
            ref={character}
            id="setup-character"
            tabIndex={-1}
            className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 outline-none"
          >
            <div className="mb-2.5 flex items-baseline justify-between gap-2.5">
              <span className="label-caps">{gameCopy.cockpit.character}</span>
              <span className="label-caps">{gameCopy.cockpit.baseStats}</span>
            </div>

            {profile ? (
              <CharacterPanel
                template={template}
                profile={profile}
                onChangeCharacter={onChangeCharacter}
                onSaveBase={onSaveBase}
              />
            ) : null}
          </div>

          <div className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5">
            <div className="mb-2.5 flex items-baseline justify-between gap-2.5">
              <span className="label-caps">{gameCopy.cockpit.currentBuildTitle}</span>
              <span className="label-caps">
                {gameCopy.cockpit.currentBuildPieces(
                  equippedCount,
                  evaluation?.conjuntos.length ?? 0,
                )}
              </span>
            </div>

            {!equipmentReady ? (
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {gameCopy.loading}
              </p>
            ) : equippedCount === 0 ? (
              <p className="text-[12px] text-muted-foreground">
                {gameCopy.cockpit.nothingEquipped}{' '}
                <Link
                  to={`/optimizer/${id}/personaje`}
                  className="font-semibold text-foreground hover:underline"
                >
                  {gameCopy.cockpit.equipPieces}
                </Link>
              </p>
            ) : (
              <div className="grid gap-2 min-[1241px]:grid-cols-2">
                {pieces.map(({ slot, item }) => (
                  <ItemHoverCard
                    key={slot.id}
                    as="div"
                    className="flex items-center gap-2.5 rounded-[2px] border border-line bg-background px-2.5 py-2"
                    template={template}
                    item={item}
                  >
                    <ItemGlyph
                      name={item?.name ?? slot.name}
                      rarity={item?.rarity}
                      sources={item ? itemIconUrls(template.assets, item) : []}
                      className="h-7 w-7 text-[8px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-[12px] font-semibold leading-tight">
                        {item?.name ?? gameCopy.cockpit.emptySlot}
                      </p>
                      <p className="m-0 truncate font-mono text-[8.5px] uppercase tracking-[0.04em] text-muted-foreground">
                        {slot.name}
                        {item?.level === undefined ? '' : ` · Lv. ${item.level}`}
                      </p>
                    </div>
                    {item ? (
                      <span className="shrink-0 font-mono text-[10px] leading-tight text-muted-foreground">
                        {Object.entries(item.stats)
                          .slice(0, 2)
                          .map(([statId, value]) => (
                            <b key={statId} className="block font-normal text-foreground">
                              {formatStat(
                                value,
                                template.stats.find((stat) => stat.id === statId),
                              )}{' '}
                              {template.stats.find((stat) => stat.id === statId)?.name ?? statId}
                            </b>
                          ))}
                      </span>
                    ) : null}
                  </ItemHoverCard>
                ))}
              </div>
            )}

            {template.skillTrees && template.skillTrees.length > 0 ? (
              <>
                <div className="my-3 h-px bg-line" aria-hidden="true" />
                <div className="mb-2 flex items-baseline justify-between gap-2.5">
                  <span className="label-caps">{gameCopy.cockpit.skills}</span>
                  <Link
                    to={`/optimizer/${id}/habilidades`}
                    className="text-[11.5px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {gameCopy.cockpit.editSkills}
                  </Link>
                </div>

                {chosen.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground">{gameCopy.cockpit.noSkills}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {chosen.map(({ node, rank }) => (
                      <span
                        key={node.id}
                        className="inline-flex h-[26px] items-center gap-1.5 rounded-[2px] border border-line bg-background px-2 text-[11.5px]"
                      >
                        {node.name}
                        <span className="font-mono text-[9.5px] text-muted-foreground">
                          {rank}/{Math.max(1, Math.floor(node.maxRank ?? 1))}
                        </span>
                      </span>
                    ))}
                    {skillPoints?.free ? (
                      <span className="inline-flex h-[26px] items-center rounded-[2px] border border-dashed border-line-strong px-2 text-[11.5px] text-muted-foreground">
                        {gameCopy.cockpit.freePoints(skillPoints.free)}
                      </span>
                    ) : null}
                  </div>
                )}

                {over ? (
                  <p
                    role="status"
                    className="mt-1.5 text-[11px] text-[oklch(0.78_0.16_25)]"
                  >
                    {gameCopy.cockpit.pointsOverBudget(over.spent, over.budget)}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>

          {/*
            Equipo: que aliados acompañan al personaje. Va en la PRIMERA fila,
            junto al personaje y la build, y no debajo de las restricciones: la
            hoja tiene scroll interno, y lo que cae en la segunda fila queda
            fuera de la vista al abrir. Es justo la confusion que hizo pensar
            que el panel no existia.
          */}
          {declaredAllies(template).length > 0 ? (
            <div className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 xl:col-span-1">
              <TeamPicker
                template={template}
                chosen={chosenAllies}
                onChange={onAllies}
                builds={allyBuilds}
                onBuild={onAllyBuild}
                items={items}
                disabled={running}
              />
            </div>
          ) : null}

          <div
            ref={constraintsBlock}
            id="setup-constraints"
            tabIndex={-1}
            className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 outline-none lg:col-span-2 xl:col-span-2"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex flex-col gap-1">
                <span className="label-caps">{gameCopy.cockpit.target}</span>
                {objetivos.length > 1 ? (
                  <select
                    aria-label={gameCopy.cockpit.target}
                    className="h-7 min-w-[176px] rounded-[2px] border border-line bg-background px-2 text-[12.5px] font-semibold text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-60"
                    value={objective?.id ?? ''}
                    disabled={running}
                    onChange={(event) => onObjective(event.target.value)}
                  >
                    {objetivos.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                        {entry.scope?.profiles ? ` · ${gameCopy.cockpit.forCharacter}` : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="flex h-7 items-center text-[12.5px] font-semibold">
                    {objective?.name ?? '—'}
                  </span>
                )}
              </div>

              <span className="hidden w-px self-stretch bg-line min-[861px]:block" aria-hidden="true" />

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="label-caps">{gameCopy.cockpit.constraints}</span>
                <ConstraintEditor
                  template={template}
                  constraints={constraints}
                  onChange={onConstraints}
                  layout="column"
                  impacts={constraintImpact ?? undefined}
                  onComputeImpact={onComputeConstraintImpact}
                />
              </div>
            </div>

            {/*
              Talentos: van DENTRO del bloque de restricciones y objetivo porque
              son otra entrada del calculo, no una condicion sobre la build. En
              GO estan en la misma pantalla que el objetivo, y por la misma
              razon: subirlos cambia el numero que se maximiza.
            */}
            {talents ? (
              <div className="mt-3 border-t border-line pt-3">
                <TalentPanel
                  template={template}
                  selection={talents.selection}
                  onChange={talents.onChange}
                  disabled={running}
                />
              </div>
            ) : null}
          </div>

          {/*
            Builds guardadas. Debajo de lo que se decide porque es el RESULTADO
            de esa decision, no otra entrada.
          */}
          {saved ? (
            <div className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 lg:col-span-2 xl:col-span-3">
              <SavedBuildsPanel
                builds={saved.builds}
                ready={saved.ready}
                error={saved.error}
                known={saved.known}
                onEquip={saved.onEquip}
                onRename={saved.onRename}
                onDuplicate={saved.onDuplicate}
                onRemove={saved.onRemove}
                comparing={saved.comparing}
                onCompare={saved.onCompare}
                disabled={running}
              />
              <button
                type="button"
                disabled={running || equippedCount === 0}
                onClick={saved.onSaveCurrent}
                className="mt-2 h-7 rounded-[2px] border border-line px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-line-strong disabled:opacity-40"
              >
                {gameCopy.cockpit.saved.saveCurrent}
              </button>
            </div>
          ) : null}

          {/*
            Que piezas entran en la busqueda. Va antes que las armas porque es
            una decision MAS GLOBAL: el arma limita una ranura, esto decide sobre
            todo el inventario. Y es la que puede hacer que el resultado sea
            inmontable si se ignora.
          */}
          {pool ? (
            <div className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 lg:col-span-2 xl:col-span-3">
              <InventoryFilterPanel
                items={items}
                filter={pool.filter}
                onChange={pool.onChange}
                owners={pool.owners}
                template={template}
                mainStatPin={pool.mainStatPin}
                onMainStatPin={pool.onMainStatPin}
                disabled={running}
              />
            </div>
          ) : null}

          {/*
            Armas: va como bloque propio porque es una decision de la BUSQUEDA y
            no una condicion sobre la build. Fijar una dice "construye alrededor
            de esta"; marcar varias, "dime cual de estas gana".
          */}
          {weaponSlot ? (
            <div
              ref={weaponsBlock}
              tabIndex={-1}
              className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 lg:col-span-2 xl:col-span-3"
            >
              <WeaponPicker
                template={template}
                profileId={profile?.id}
                slotId={weaponSlot}
                items={items}
                chosen={chosenWeapons}
                onChange={onWeapons}
                owners={pool?.owners}
                disabled={running}
              />
            </div>
          ) : null}

          {/*
            El contexto va como bloque propio y no dentro de "condiciones":
            una restriccion es un limite sobre la build, y el contexto es el
            mundo contra el que se mide. Mezclarlos haria creer que cambiar el
            enemigo cambia lo que la build puede llevar.
          */}
          {hasContext ? (
            <div className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 lg:col-span-2 xl:col-span-3">
              <div className="mb-2.5 flex items-baseline justify-between gap-2.5">
                <span className="label-caps">{gameCopy.context.title}</span>
                {template.enemies?.presets?.length ? (
                  <span className="label-caps">
                    {gameCopy.context.presets(template.enemies.presets.length)}
                  </span>
                ) : null}
              </div>
              <ContextPanel
                template={template}
                value={context}
                onChange={onContext}
                disabled={running}
              />
            </div>
          ) : null}
          {showEffects ? (
            <div className="min-w-0 rounded-[4px] border border-line bg-surface p-3.5 lg:col-span-2 xl:col-span-3">
              <div className="mb-2.5 flex items-baseline justify-between gap-2.5">
                <span className="label-caps">
                  {effectLabels?.plural ?? gameCopy.effects.title}
                </span>
                {effects.length > 0 ? (
                  <span className="label-caps">{gameCopy.effects.active(effects.length)}</span>
                ) : null}
              </div>
              <EffectsPanel
                template={template}
                selection={effects}
                onChange={onEffects}
                disabled={running}
              />
            </div>
          ) : null}
        </div>
        ) : null}
      </div>
    </div>
  );
}
