import { startTransition, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { downloadJson, exportGame } from '@zenith/data-access';
import { currentLevel } from '@zenith/core-engine';
import { inventoryRules } from '@zenith/inventory';
import { formatModifier, modifierPointer } from '@zenith/shared-types';
import type { GameTemplate, Item } from '@zenith/shared-types';

import { Button, buttonVariants } from '../../components/ui/Button';
import { cn } from '../../lib/cn';
import { characterIconUrls, characterRarityOf, itemIconUrls } from '../../lib/images';
import { RollValueCell } from './RollValueCell';
import { EmptyState } from '../catalog/components/EmptyState';
import {
  getGameRepository,
  getImagesRepository,
  getInventoryRepository,
} from '../game/repositories';
import { profileStatsLine } from '../game/profileSummary';
import { useAllProfileBases } from '../game/useAllProfileBases';
import { useAllEquipment } from '../game/useAllEquipment';
import { ownerNamesOf } from '../game/item-owners';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';
import { CatalogPanel } from './CatalogPanel';
import { DuplicatesButton } from './DuplicatesButton';
import { InventoryCard } from './InventoryCard';
import { StatMultiSelect } from './StatMultiSelect';
import {
  readInventoryView,
  writeInventoryView,
  type InventoryView,
} from './inventory-view-preference';
import { inventoryCopy } from './copy';
import { ExportGoodButton } from './ExportGoodButton';
import { ImportPanel } from './ImportPanel';
import { BulkActions } from './BulkActions';
import { ItemForm } from './ItemForm';
import { ItemGlyph } from './ItemGlyph';
import {
  EMPTY_QUERY,
  availableFacets,
  queryInventory,
  type InventoryQuery,
} from './inventory-query';

type Tab = 'items' | 'catalog' | 'characters' | 'import';

const controlClass =
  'h-9 rounded-[2px] border border-line bg-surface px-3 text-[12.5px] text-foreground outline-none transition-colors focus:border-line-strong';

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

const messageOf = (cause: unknown): string =>
  cause instanceof Error && cause.message ? cause.message : inventoryCopy.errors.unknown;

const slotName = (template: GameTemplate, slotId: string): string =>
  template.slots.find((slot) => slot.id === slotId)?.name ?? slotId;

const setName = (template: GameTemplate, setId: string | null): string =>
  setId ? (template.sets.find((set) => set.id === setId)?.name ?? setId) : inventoryCopy.noSet;

const statsLine = (template: GameTemplate, item: Item): string => {
  const entries = Object.entries(item.stats).slice(0, 3);
  if (entries.length === 0) return inventoryCopy.statsSummary(0);

  return entries
    .map(([statId, value]) => {
      const definition = template.stats.find((stat) => stat.id === statId);
      const unit = definition?.unit === 'percent' ? '%' : '';
      return `${definition?.name ?? statId} ${numberFormat.format(value)}${unit}`;
    })
    .join(' · ');
};

const chipClass = (active: boolean) =>
  cn(
    'rounded-[2px] border px-2 py-1 text-[11px] transition-colors',
    active
      ? 'border-transparent bg-foreground font-bold text-background'
      : 'border-line bg-background text-muted-foreground hover:border-line-strong hover:text-foreground',
  );

function ActiveChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-raised px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.05em]">
      {label}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onClear}
        className="text-muted-foreground hover:text-foreground"
      >
        ×
      </button>
    </span>
  );
}

export function InventoryPage() {
  const { template, sampleItems, inventory } = useOptimizerWorkspace();

  const [searchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const [tab, setTab] = useState<Tab>(
    requested === 'catalog' || requested === 'characters' || requested === 'import'
      ? requested
      : 'items',
  );
  const [query, setQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState('');
  const [setFilter, setSetFilter] = useState('');
  const [charQuery, setCharQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  /**
   * Filtros y orden. `query` (texto), `slotFilter` y `setFilter` siguen siendo
   * estado propio porque ya existian y los usa el resto de la pantalla; lo
   * nuevo entra por `queryState` y se combina con ellos en `filtered`.
   */
  const [queryState, setQueryState] = useState<InventoryQuery>(EMPTY_QUERY);
  /** Piezas marcadas a mano. Vacio = las acciones actuan sobre lo filtrado. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** Vista del inventario: Cards / Compact / List; recordada por juego en Dexie. */
  const [view, setView] = useState<InventoryView>('cards');
  useEffect(() => {
    let alive = true;
    void readInventoryView(template?.gameId).then((stored) => {
      if (alive && stored) setView(stored);
    });
    return () => {
      alive = false;
    };
  }, [template?.gameId]);
  const changeView = (next: InventoryView) => {
    startTransition(() => setView(next));
    void writeInventoryView(template?.gameId, next);
  };
  /**
   * Render progresivo: con 2600 piezas, pintar todas de golpe congela la
   * pestana al cambiar de vista. Se pintan lotes y "Show more" trae el resto.
   */
  const [visibleLimit, setVisibleLimit] = useState(150);
  /** Buscador dentro del desplegable de sets (son muchos). */
  const [setSearch, setSetSearch] = useState('');
  /** Estado de propiedad: todos, equipada, libre o bloqueada. */
  const [ownership, setOwnership] = useState<'all' | 'equipped' | 'free' | 'locked'>('all');

  const items = inventory.items ?? [];
  const modifierDefinitions = useMemo(
    () => (template ? modifierPointer(template) : null),
    [template],
  );

  /**
   * Lo que el jugador tiene guardado: bases de perfil (nivel, talentos,
   * constelacion) y equipo puesto. La pestana de personajes pintaba solo la
   * plantilla publicada, asi que todo esto quedaba invisible.
   */
  const { bases } = useAllProfileBases(template?.gameId, template);
  const allEquipment = useAllEquipment(template?.gameId, template);
  /**
   * Quien lleva cada pieza, con nombre.
   *
   * Va en la lista y no en un detalle: si una pieza esta puesta en otro
   * personaje, se ve aqui, en el optimizador y en el selector de armas. Es la
   * misma informacion en todas las vistas, para no quitarle nada a nadie sin
   * darse cuenta.
   */
  const ownerNames = useMemo(
    () => ownerNamesOf(allEquipment.builds, template),
    [allEquipment.builds, template],
  );

  const facets = useMemo(
    () => (template ? availableFacets(template, items) : { rarities: [], mainStats: [] }),
    [template, items],
  );

  const filtered = useMemo(() => {
    if (!template) return [];
    const base = queryInventory(template, items, {
      ...queryState,
      ...(slotFilter ? { slot: slotFilter } : {}),
      ...(setFilter ? { set: setFilter } : {}),
      text: query,
    });
    if (ownership === 'all') return base;
    if (ownership === 'equipped') return base.filter((item) => ownerNames.has(item.id));
    if (ownership === 'free') return base.filter((item) => !ownerNames.has(item.id));
    return base.filter((item) => Boolean(item.lock));
  }, [items, query, slotFilter, setFilter, template, queryState, ownership, ownerNames]);

  const visibleItems = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  useEffect(() => {
    setVisibleLimit(150);
  }, [query, slotFilter, setFilter, queryState, ownership, view]);

  const characters = useMemo(() => {
    if (!template) return [];
    const needle = charQuery.trim().toLowerCase();
    if (!needle) return template.baseProfiles;
    return template.baseProfiles.filter((profile) => profile.name.toLowerCase().includes(needle));
  }, [template, charQuery]);

  if (!template) return null;

  /**
   * Las reglas del inventario declaran la escala de nivel de las piezas
   * (`itemLevelRange`). El filtro fijaba el tope en 90, que es el tope de UN
   * juego: un juego cuyas piezas llegan a 5 aceptaba escribir 90 y prometia un
   * rango que no existe.
   */
  const rules = inventoryRules(template);

  const closeForm = () => {
    setAdding(false);
    setEditing(null);
  };

  const openAdd = () => {
    setTab('items');
    setEditing(null);
    setAdding(true);
  };

  const openEdit = (item: Item) => {
    setTab('items');
    setAdding(false);
    setEditing(item);
  };

  /**
   * Bloquear o desbloquear lo filtrado.
   *
   * Se aplica solo a lo que esta a la vista: es lo que el jugador ve cuando
   * pulsa. Aplicarlo a todo el inventario haria que un filtro estrecho tuviera
   * un efecto enorme sin avisar.
   */
  const applyLock = (locked: boolean) => {
    const ids = filtered.map((i) => i.id);
    const objetivo = locked ? ids : filtered.filter((i) => i.lock).map((i) => i.id);
    void inventory.setLocked(objetivo, locked);
  };

  /**
   * Borrar. Las bloqueadas se quedan, y se dice cuantas.
   *
   * Nunca se borra una pieza con candado, ni siquiera con la accion masiva. Es
   * el equivalente al candado de GO y evita perder una pieza buena de un clic.
   */
  const applyDelete = (ids: readonly string[]) => {
    const protegidas = new Set(items.filter((i) => i.lock).map((i) => i.id));
    const borrables = ids.filter((id) => !protegidas.has(id));
    if (borrables.length === 0) return;
    const ok = window.confirm(
      inventoryCopy.bulk.confirmDelete.replace('{n}', String(borrables.length)),
    );
    if (!ok) return;
    setSelected(new Set());
    void inventory.removeMany(borrables);
  };

  const toggleSelected = (id: string) => {
    setSelected((previo) => {
      const siguiente = new Set(previo);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });
  };

  const save = async (item: Item) => {
    if (editing) await inventory.update(item);
    else await inventory.add(item);
    closeForm();
  };

  const loadSamples = async () => {
    if (!template || sampleItems.length === 0) return;
    setActionError(null);
    setLoadingSamples(true);
    try {
      for (const item of sampleItems) {
        await getInventoryRepository().addItem(item, template.gameId);
      }
      await inventory.reload();
    } catch (cause) {
      setActionError(messageOf(cause));
    } finally {
      setLoadingSamples(false);
    }
  };

  const remove = async (itemId: string) => {
    setActionError(null);
    try {
      await inventory.remove(itemId);
      setConfirming(null);
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  };

  const clearFilters = () => {
    setQuery('');
    setSlotFilter('');
    setSetFilter('');
  };

  const exportInventory = async () => {
    setActionError(null);
    try {
      const pkg = await exportGame(template.gameId, {
        games: getGameRepository(),
        inventory: getInventoryRepository(),
        images: getImagesRepository(),
      });
      const date = new Date().toISOString().slice(0, 10);
      downloadJson(`${template.gameId}-inventory-${date}.json`, pkg);
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  };

  const tabCount = inventory.items === null ? '' : ` (${items.length})`;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'items', label: `${inventoryCopy.tabs.items}${tabCount}` },
    { id: 'catalog', label: inventoryCopy.tabs.catalog },
    { id: 'characters', label: `${inventoryCopy.tabs.characters} (${template.baseProfiles.length})` },
    { id: 'import', label: inventoryCopy.tabs.import },
  ];

  return (
    <div className="mx-auto max-w-[1280px] px-6 pb-20 pt-6 max-[860px]:px-4">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div className="min-w-0">
          <p className="label-caps mb-1">{inventoryCopy.eyebrow}</p>
          <h1 className="m-0 text-2xl font-extrabold tracking-[-0.03em]">{template.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {inventoryCopy.itemCount(items.length)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={openAdd} disabled={adding || Boolean(editing)}>
            {inventoryCopy.addItem}
          </Button>
          <Button variant="outline" onClick={() => setTab('import')}>
            {inventoryCopy.importInventory}
          </Button>
          <Button variant="outline" onClick={() => void exportInventory()}>
            {inventoryCopy.exportInventory}
          </Button>
        </div>
      </header>

      {/*
        El export a GOOD va aparte del paquete de Zenith y no dentro del menu de
        acciones: uno sirve para volver a otra herramienta y el otro para
        duplicar el optimizador. Mezclarlos obligaria a explicar la diferencia
        en un dialogo cada vez.
      */}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-b border-line pb-3">
        <ExportGoodButton
          template={template}
          items={items}
          disabled={items.length === 0}
        />
        <p className="m-0 text-[12px] text-muted-foreground">{inventoryCopy.export.hint}</p>
      </div>

      <div
        className="mt-4 flex flex-wrap gap-1 border-b border-line"
        role="tablist"
        aria-label={inventoryCopy.tabs.label}
      >
        {tabs.map((entry) => {
          const active = tab === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(entry.id)}
              className={cn(
                'relative -mb-px border-b-2 px-3 py-2.5 text-[12.5px] transition-colors',
                active
                  ? 'border-foreground font-semibold text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {entry.label}
            </button>
          );
        })}
      </div>

      {adding || editing ? (
        <div className="mt-4">
          <ItemForm
            key={editing?.id ?? 'new'}
            template={template}
            initial={editing ?? undefined}
            onSubmit={save}
            onCancel={closeForm}
          />
        </div>
      ) : null}

      {actionError ? (
        <p
          className="mt-4 rounded-[2px] border border-[oklch(0.6_0.19_25)] px-3 py-2 text-[12.5px] text-[oklch(0.78_0.16_25)]"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}

      {tab === 'items' ? (
        <section className="mt-4 grid gap-3 min-[1000px]:grid-cols-[252px_minmax(0,1fr)]" role="tabpanel" aria-label={inventoryCopy.tabs.items}>
          <aside className="flex min-w-0 flex-col gap-2 rounded-[4px] border border-line bg-surface p-3" aria-label="Filters">
          <p className="label-caps m-0">Filters</p>
          <div className="flex flex-col items-stretch gap-2">
            <label className="sr-only" htmlFor="inventory-slot-filter">
              {inventoryCopy.filters.slot}
            </label>
            <select
              id="inventory-slot-filter"
              className="sr-only"
              value={slotFilter}
              onChange={(event) => setSlotFilter(event.target.value)}
            >
              <option value="">{inventoryCopy.filters.allSlots}</option>
              {template.slots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.name}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-1.5">
              {template.slots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  aria-pressed={slotFilter === slot.id}
                  onClick={() => setSlotFilter(slotFilter === slot.id ? '' : slot.id)}
                  className={chipClass(slotFilter === slot.id)}
                >
                  {slot.name}
                </button>
              ))}
            </div>

            <label className="sr-only" htmlFor="inventory-set-filter">
              {inventoryCopy.filters.set}
            </label>
            <details className="relative">
              <summary
                aria-label={inventoryCopy.filters.set}
                className={cn(controlClass, 'flex cursor-pointer list-none items-center gap-2')}
              >
                <span className="truncate">
                  {setFilter === ''
                    ? inventoryCopy.filters.allSets
                    : (template.sets.find((s) => s.id === setFilter)?.name ?? setFilter)}
                </span>
                <span className="ml-auto font-mono text-[9px] text-muted-foreground">▾</span>
              </summary>
              <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-[250px] rounded-[4px] border border-line-strong bg-raised p-1.5 shadow-2xl">
                <input
                  type="search"
                  aria-label="Set search"
                  placeholder="Search set…"
                  value={setSearch}
                  onChange={(event) => setSetSearch(event.target.value)}
                  className="mb-1 h-7 w-full rounded-[2px] border border-line bg-background px-2 text-[11.5px] outline-none focus:border-line-strong"
                />
                <div id="inventory-set-filter" className="flex max-h-[200px] flex-col overflow-y-auto">
                  <button
                    type="button"
                    aria-pressed={setFilter === ''}
                    onClick={() => setSetFilter('')}
                    className={cn(
                      'rounded-[2px] px-1.5 py-1 text-left text-[11.5px] hover:bg-surface',
                      setFilter === '' ? 'font-semibold text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {inventoryCopy.filters.allSets}
                  </button>
                  {[...template.sets]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .filter((set) =>
                      set.name.toLocaleLowerCase().includes(setSearch.trim().toLocaleLowerCase()),
                    )
                    .map((set) => (
                      <button
                        key={set.id}
                        type="button"
                        aria-pressed={setFilter === set.id}
                        onClick={() => setSetFilter(set.id)}
                        className={cn(
                          'rounded-[2px] px-1.5 py-1 text-left text-[11.5px] hover:bg-surface',
                          setFilter === set.id
                            ? 'bg-surface font-semibold text-foreground'
                            : 'text-muted-foreground',
                        )}
                      >
                        {set.name}
                      </button>
                    ))}
                </div>
              </div>
            </details>

            <label className="sr-only" htmlFor="inventory-search">
              {inventoryCopy.filters.search}
            </label>
            <input
              id="inventory-search"
              type="search"
              className={cn(controlClass, 'min-w-[180px] flex-1 sm:max-w-[280px]')}
              placeholder={inventoryCopy.filters.searchPlaceholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />

            <span className="ml-auto font-mono text-[10px] text-muted-foreground tabular-nums">
              {inventoryCopy.filters.shown(filtered.length, items.length)}
            </span>
          </div>

          {/*
            Rareza, nivel, stat principal y orden. Antes solo habia ranura, set
            y texto: con 2600 piezas no habia forma de acotar ni de ver primero
            lo mejor. Las opciones salen de lo que HAY en el inventario, para que
            no se pueda marcar un filtro que deja la lista vacia.
          */}
          <div className="flex flex-col items-stretch gap-2">
            <label className="sr-only" htmlFor="inventory-rarity-filter">
              {inventoryCopy.filters.rarity}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {facets.rarities.map((r) => {
                const active = queryState.rarities.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setQueryState((previo) => ({
                        ...previo,
                        rarities: active
                          ? previo.rarities.filter((value) => value !== r)
                          : [...previo.rarities, r],
                      }))
                    }
                    className={chipClass(active)}
                  >
                    {inventoryCopy.filters.rarityOption(r)}
                  </button>
                );
              })}
            </div>

            <label className="sr-only" htmlFor="inventory-mainstat-filter">
              {inventoryCopy.filters.mainStat}
            </label>
            <StatMultiSelect
              label={inventoryCopy.filters.mainStat}
              allLabel={inventoryCopy.filters.allMainStats}
              options={facets.mainStats.map((id) => ({
                id,
                name: template.stats.find((s) => s.id === id)?.name ?? id,
              }))}
              value={queryState.mainStats}
              onChange={(mainStats) => setQueryState((previo) => ({ ...previo, mainStats }))}
            />

            <StatMultiSelect
              label="Substats"
              allLabel="Any substat"
              options={template.stats.map((s) => ({ id: s.id, name: s.name }))}
              value={queryState.substats ?? []}
              onChange={(substats) => setQueryState((previo) => ({ ...previo, substats }))}
            />

            <div className="flex flex-wrap gap-1.5" role="group" aria-label={inventoryCopy.filters.minLevel}>
              {[
                ...new Set(
                  [0.6, 0.8, 1].map((share) =>
                    Math.round((rules?.itemLevelRange.max ?? 20) * share),
                  ),
                ),
              ].map((level) => {
                const active = queryState.minLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setQueryState((previo) => ({
                        ...previo,
                        minLevel: active ? null : level,
                      }))
                    }
                    className={chipClass(active)}
                  >
                    ≥ +{level}
                  </button>
                );
              })}
            </div>

            <label className="flex flex-col gap-1 text-[11.5px]" htmlFor="inventory-minrv-filter">
              <span>
                {inventoryCopy.filters.minRv}{' '}
                <b className="font-mono">{queryState.minRollValue ?? 0}%</b>
              </span>
              <input
                id="inventory-minrv-filter"
                type="range"
                min={0}
                max={100}
                step={5}
                value={queryState.minRollValue ?? 0}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setQueryState((previo) => ({
                    ...previo,
                    minRollValue: value === 0 ? null : value,
                  }));
                }}
                className="w-full accent-[oklch(0.72_0.13_250)]"
              />
            </label>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="State">
              {(['all', 'equipped', 'free', 'locked'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={ownership === option}
                  onClick={() => setOwnership(option)}
                  className={chipClass(ownership === option)}
                >
                  {option === 'all'
                    ? 'All'
                    : option === 'equipped'
                      ? 'Equipped'
                      : option === 'free'
                        ? 'Free'
                        : 'Locked'}
                </button>
              ))}
            </div>

            <label className="sr-only" htmlFor="inventory-sort">
              {inventoryCopy.filters.sort}
            </label>
            <select
              id="inventory-sort"
              className={controlClass}
              value={`${queryState.sort}:${queryState.ascending ? 'asc' : 'desc'}`}
              onChange={(event) => {
                const [sort, dir] = event.target.value.split(':');
                setQueryState((previo) => ({
                  ...previo,
                  sort: sort as typeof previo.sort,
                  ascending: dir === 'asc',
                }));
              }}
            >
              {inventoryCopy.filters.sorts.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          </aside>

          <div className="min-w-0">
          {(slotFilter ||
              setFilter ||
              query ||
              queryState.rarities.length ||
              queryState.mainStats.length ||
              (queryState.substats ?? []).length ||
              queryState.minLevel !== null ||
              queryState.minRollValue !== null ||
              ownership !== 'all') ? (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-[4px] border border-dashed border-line bg-surface px-2 py-1.5">
              {slotFilter ? (
                <ActiveChip
                  label={`Slot: ${template.slots.find((slot) => slot.id === slotFilter)?.name ?? slotFilter}`}
                  onClear={() => setSlotFilter('')}
                />
              ) : null}
              {setFilter ? (
                <ActiveChip
                  label={`Set: ${template.sets.find((set) => set.id === setFilter)?.name ?? setFilter}`}
                  onClear={() => setSetFilter('')}
                />
              ) : null}
              {query ? <ActiveChip label={`Search: ${query}`} onClear={() => setQuery('')} /> : null}
              {queryState.rarities.length ? (
                <ActiveChip
                  label={`Rarity: ${queryState.rarities.map(inventoryCopy.filters.rarityOption).join(', ')}`}
                  onClear={() =>
                    setQueryState((previo) => ({ ...previo, rarities: [] }))
                  }
                />
              ) : null}
              {queryState.mainStats.length ? (
                <ActiveChip
                  label={`Main: ${queryState.mainStats
                    .map((id) => template.stats.find((s) => s.id === id)?.name ?? id)
                    .join(', ')}`}
                  onClear={() =>
                    setQueryState((previo) => ({ ...previo, mainStats: [] }))
                  }
                />
              ) : null}
              {(queryState.substats ?? []).length ? (
                <ActiveChip
                  label={`Subs: ${(queryState.substats ?? [])
                    .map((id) => template.stats.find((s) => s.id === id)?.name ?? id)
                    .join(', ')}`}
                  onClear={() => setQueryState((previo) => ({ ...previo, substats: [] }))}
                />
              ) : null}
              {queryState.minLevel !== null ? (
                <ActiveChip
                  label={`Level ≥ +${queryState.minLevel}`}
                  onClear={() => setQueryState((previo) => ({ ...previo, minLevel: null }))}
                />
              ) : null}
              {queryState.minRollValue !== null ? (
                <ActiveChip
                  label={`RV ≥ ${queryState.minRollValue}%`}
                  onClear={() => setQueryState((previo) => ({ ...previo, minRollValue: null }))}
                />
              ) : null}
              {ownership !== 'all' ? (
                <ActiveChip label={`State: ${ownership}`} onClear={() => setOwnership('all')} />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setSlotFilter('');
                  setSetFilter('');
                  setQuery('');
                  setQueryState(EMPTY_QUERY);
                  setOwnership('all');
                }}
                className="rounded-full border border-dashed border-line-strong px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.05em] text-muted-foreground hover:text-foreground"
                aria-label="Clear all filters"
              >
                Clear all
              </button>
            </div>
          ) : null}

          {/*
            Acciones masivas. Van aqui y no en un menu porque su ambito —lo
            filtrado— tiene que estar a la vista: borrar "lo filtrado" cuando el
            filtro son 2600 piezas seria un desastre, y el boton dice cuantas
            son antes de pulsarlo.
          */}
          <BulkActions
            filtered={filtered.length}
            lockedInFilter={filtered.filter((i) => i.lock).length}
            selected={selected.size}
            onLockFiltered={() => void applyLock(true)}
            onUnlockFiltered={() => void applyLock(false)}
            onDeleteFiltered={() => void applyDelete(filtered.map((i) => i.id))}
            onDeleteSelected={() => void applyDelete([...selected])}
            onClearSelection={() => setSelected(new Set())}
          />

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-[2px] border border-line" role="group" aria-label="Inventory view">
              {(['cards', 'compact', 'list'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => changeView(option)}
                  className={cn(
                    'h-8 border-r border-line px-2.5 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors last:border-r-0',
                    view === option
                      ? 'bg-raised font-bold text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
            <DuplicatesButton items={items} onDelete={(ids) => void applyDelete(ids)} />
          </div>

          <div className="mt-3">
            {inventory.error ? (
              <EmptyState title={inventoryCopy.errorTitle} body={inventory.error}>
                <Button variant="outline" onClick={() => void inventory.reload()}>
                  {inventoryCopy.retry}
                </Button>
              </EmptyState>
            ) : inventory.items === null ? (
              <p className="py-16 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                {inventoryCopy.loading}
              </p>
            ) : items.length === 0 ? (
              <EmptyState title={inventoryCopy.emptyTitle} body={inventoryCopy.emptyBody}>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button type="button" className={buttonVariants()} onClick={openAdd}>
                    {inventoryCopy.addFirst}
                  </button>
                  {sampleItems.length > 0 ? (
                    <Button
                      variant="outline"
                      onClick={() => void loadSamples()}
                      disabled={loadingSamples}
                    >
                      {loadingSamples ? inventoryCopy.loadingSamples : inventoryCopy.loadSamples}
                    </Button>
                  ) : null}
                </div>
              </EmptyState>
            ) : filtered.length === 0 ? (
              <EmptyState
                title={inventoryCopy.emptyFiltered}
                body={inventoryCopy.emptyFilteredBody}
              >
                <Button variant="outline" onClick={clearFilters}>
                  {inventoryCopy.clearFilters}
                </Button>
              </EmptyState>
            ) : view === 'list' ? (
              <div className="overflow-hidden rounded-[4px] border border-line">
                {/*
                  Las columnas son FIJAS, no `auto`: con `auto` en la ultima,
                  la cabecera y la fila reparten distinto (el texto "Actions" y
                  los botones "Edit Delete" miden cosas distintas) y todas las
                  columnas intermedias se corren unas 28 px. Se ve como "RV" y
                  "STATS" pegados y los valores desalineados con su cabecera.
                */}
                <div className="hidden grid-cols-[44px_minmax(0,1.3fr)_100px_minmax(0,150px)_70px_56px_minmax(0,1fr)_104px] gap-3 border-b border-line bg-raised px-3 py-2 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground md:grid">
                  <span aria-hidden="true" />
                  <span>{inventoryCopy.table.item}</span>
                  <span>{inventoryCopy.table.slot}</span>
                  <span>{inventoryCopy.table.set}</span>
                  <span>{inventoryCopy.table.level}</span>
                  <span className="text-right" title={inventoryCopy.table.rollValueHint}>
                    {inventoryCopy.table.rollValue}
                  </span>
                  <span>{inventoryCopy.table.stats}</span>
                  <span className="text-right">{inventoryCopy.table.actions}</span>
                </div>

                <ul aria-label={inventoryCopy.tabs.items}>
                  {visibleItems.map((item) => (
                    <li
                      key={item.id}
                      className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0 md:grid-cols-[44px_minmax(0,1.3fr)_100px_minmax(0,150px)_70px_56px_minmax(0,1fr)_104px]"
                    >
                      <span className="flex w-[44px] flex-col items-center gap-1">
                        {/*
                          Casilla para marcar y candado para proteger. Son dos
                          cosas distintas: marcar elige sobre que actua el
                          borrado masivo; el candado hace que esa pieza no se
                          borre nunca.
                        */}
                        <div className="relative">
                          <ItemGlyph
                            name={item.name}
                            rarity={item.rarity}
                            sources={itemIconUrls(template.assets, item)}
                          />
                          <input
                            type="checkbox"
                            aria-label={`${inventoryCopy.select} ${item.name}`}
                            checked={selected.has(item.id)}
                            onChange={() => toggleSelected(item.id)}
                            className="absolute -left-1 -top-1 h-3.5 w-3.5"
                          />
                        </div>
                        <button
                          type="button"
                          aria-pressed={Boolean(item.lock)}
                          aria-label={item.lock ? inventoryCopy.bulk.unlock : inventoryCopy.bulk.lock}
                          title={item.lock ? inventoryCopy.bulk.unlock : inventoryCopy.bulk.lock}
                          onClick={() => void inventory.setLocked([item.id], !item.lock)}
                          className={cn(
                            'text-[11px] leading-none transition-colors',
                            item.lock
                              ? 'text-foreground'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {item.lock ? '🔒' : '🔓'}
                        </button>
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold">{item.name}</p>
                        {ownerNames.get(item.id) ? (
                          <p className="m-0 truncate">
                            <span className="rounded-[2px] border border-line px-1 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                              Equipped by {ownerNames.get(item.id)}
                            </span>
                          </p>
                        ) : null}
                        {modifierDefinitions && item.modifiers?.length ? (
                          <p className="truncate font-mono text-[9.5px] text-muted-foreground">
                            {item.modifiers
                              .map((applied) => formatModifier(modifierDefinitions, applied))
                              .join(' · ')}
                          </p>
                        ) : null}
                        <p className="truncate font-mono text-[9.5px] text-muted-foreground md:hidden">
                          {slotName(template, item.slot)} · {setName(template, item.setId)} ·{' '}
                          {inventoryCopy.level(item.level ?? 0)}
                        </p>
                      </div>

                      <span className="hidden truncate text-[12px] text-muted-foreground md:block">
                        {slotName(template, item.slot)}
                      </span>
                      <span className="hidden truncate text-[12px] text-muted-foreground md:block">
                        {setName(template, item.setId)}
                      </span>
                      <span className="hidden font-mono text-[11px] text-muted-foreground tabular-nums md:block">
                        {inventoryCopy.level(item.level ?? 0)}
                      </span>
                      {/*
                        Roll value: lo que vale la pieza contra lo que podria valer.
                        Sin `initialValue` no se puede calcular, y se pinta "—" en
                        vez de un 0, que se leeria como "pieza mala".
                      */}
                      <RollValueCell item={item} />
                      <span className="hidden truncate font-mono text-[10px] text-muted-foreground md:block">
                        {statsLine(template, item)}
                      </span>

                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          className="h-8 rounded-[2px] border border-line px-2.5 text-[11px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                          onClick={() => openEdit(item)}
                        >
                          {inventoryCopy.edit}
                        </button>

                        {confirming === item.id ? (
                          <>
                            <button
                              type="button"
                              className="h-8 rounded-[2px] border border-[oklch(0.6_0.19_25)] px-2.5 text-[11px] text-[oklch(0.78_0.16_25)] transition-colors hover:bg-[oklch(0.3_0.08_25)]"
                              onClick={() => void remove(item.id)}
                            >
                              {inventoryCopy.confirmDelete}
                            </button>
                            <button
                              type="button"
                              className="h-8 rounded-[2px] border border-line px-2.5 text-[11px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                              onClick={() => setConfirming(null)}
                            >
                              {inventoryCopy.cancel}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="h-8 rounded-[2px] border border-line px-2.5 text-[11px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                            onClick={() => setConfirming(item.id)}
                          >
                            {inventoryCopy.delete}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <ul
                aria-label={inventoryCopy.tabs.items}
                className={cn(
                  'm-0 grid list-none gap-2 p-0',
                  view === 'compact'
                    ? 'grid-cols-1 min-[900px]:grid-cols-2 min-[1400px]:grid-cols-4'
                    : 'grid-cols-1 min-[900px]:grid-cols-2 min-[1400px]:grid-cols-3',
                )}
              >
                {visibleItems.map((item) => (
                  <li key={item.id} className="contents">
                    <InventoryCard
                      template={template}
                      item={item}
                      ownerName={ownerNames.get(item.id)}
                      selected={selected.has(item.id)}
                      onSelect={() => toggleSelected(item.id)}
                      onToggleLock={() => void inventory.setLocked([item.id], !item.lock)}
                      onEdit={() => openEdit(item)}
                      confirming={confirming === item.id}
                      onAskDelete={() => setConfirming(item.id)}
                      onConfirmDelete={() => void remove(item.id)}
                      onCancelDelete={() => setConfirming(null)}
                    />
                  </li>
                ))}
              </ul>
            )}
            {filtered.length > visibleItems.length ? (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 200)}
                  className="h-9 rounded-[2px] border border-line px-4 text-[12px] font-semibold transition-colors hover:border-line-strong"
                >
                  Show more · {filtered.length - visibleItems.length} left
                </button>
              </div>
            ) : null}
          </div>
          </div>
        </section>
      ) : null}

      {tab === 'characters' ? (
        <section className="mt-4" role="tabpanel" aria-label={inventoryCopy.tabs.characters}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="character-search">
              {inventoryCopy.characters.search}
            </label>
            <input
              id="character-search"
              type="search"
              className={cn(controlClass, 'min-w-[200px] flex-1 sm:max-w-[320px]')}
              placeholder={inventoryCopy.characters.search}
              value={charQuery}
              onChange={(event) => setCharQuery(event.target.value)}
            />
            <span className="ml-auto font-mono text-[10px] text-muted-foreground tabular-nums">
              {inventoryCopy.filters.shown(characters.length, template.baseProfiles.length)}
            </span>
          </div>

          <p className="mt-3 max-w-[80ch] text-[12px] text-muted-foreground">
            {inventoryCopy.characters.note(template.baseProfiles.length)}
          </p>

          {characters.length === 0 ? (
            <EmptyState
              title={inventoryCopy.emptyFiltered}
              body={inventoryCopy.characters.empty}
            />
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {characters.map((profile) => {
                /**
                 * Se pinta el perfil EFECTIVO: la base publicada mas lo que el
                 * jugador tiene guardado (nivel, talentos, constelacion). Antes
                 * se pintaba la publicada, asi que despues de importar un GOOD
                 * todos los personajes salian a nivel 1 aunque el archivo dijera
                 * 90, y el jugador creia que el import no habia funcionado.
                 */
                const guardado = bases[profile.id];
                const efectivo = guardado ? { ...profile, base: { ...profile.base, ...guardado } } : profile;
                const nivel = currentLevel(template, efectivo);
                const piezas = allEquipment.builds[profile.id];
                const equipadas = piezas ? Object.values(piezas).filter(Boolean).length : 0;

                return (
                  <div
                    key={profile.id}
                    className="flex items-center gap-3 rounded-[4px] border border-line bg-surface px-3 py-2.5"
                  >
                    <ItemGlyph
                      name={profile.name}
                      rarity={characterRarityOf(template.assets, profile)}
                      sources={characterIconUrls(template.assets, profile)}
                      className="h-9 w-9 rounded-full text-[10px]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <p className="truncate text-[12.5px] font-semibold">{profile.name}</p>
                        {/* El nivel y las piezas: lo que el GOOD trae y antes no se veia. */}
                        {nivel !== null ? (
                          <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">
                            Lv. {nivel}
                          </span>
                        ) : null}
                        {equipadas > 0 ? (
                          <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">
                            · {equipadas}
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-[9.5px] text-muted-foreground tabular-nums">
                        {profileStatsLine(template, efectivo, inventoryCopy.characters.noStats)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {tab === 'catalog' ? (
        <CatalogPanel
          template={template}
          onAdd={async (item) => {
            await inventory.add(item);
          }}
        />
      ) : null}

      {tab === 'import' ? (
        <section className="mt-6" role="tabpanel" aria-label={inventoryCopy.tabs.import}>
          <ImportPanel template={template} onImported={() => void inventory.reload()} />
        </section>
      ) : null}
    </div>
  );
}
