import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Button, buttonVariants } from '../../components/ui/Button';
import { supabase } from '../../lib/supabase';

import { getCatalogRepository } from './catalog-repository';
import { CatalogGrid } from './components/CatalogGrid';
import { DraftsRail } from './components/DraftsRail';
import { EmptyState } from './components/EmptyState';
import { FilterRail } from './components/FilterRail';
import { HeroBanner } from './components/HeroBanner';
import { UpdatesRail } from './components/UpdatesRail';
import { copy } from './copy';
import {
  genreFacets,
  filterOptimizers,
  initialFilterState,
  topRanks,
  type CatalogFilterState,
} from './filters';
import type { CatalogOptimizer } from './types';
import { useDrafts } from './useDrafts';
import { useVotes } from './useVotes';
import { useVotesLive } from './useVotesLive';

export function HomePage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';

  const [optimizers, setOptimizers] = useState<CatalogOptimizer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<CatalogFilterState>(initialFilterState);
  const drafts = useDrafts();
  const votes = useVotes(setOptimizers);
  const pendingIds = votes.pendingIds;

  /**
   * Relee el catalogo sin volver a montar la pantalla.
   *
   * Lo dispara Realtime cuando otro usuario vota. Se conservan las filas con un
   * voto propio en vuelo: si el refetch llega antes del commit, el numero del
   * servidor todavia es el viejo y la estrella parpadearia hacia atras.
   */
  const refresh = useCallback(async () => {
    try {
      const list = await getCatalogRepository().list();
      setOptimizers((previous) => {
        const keep = pendingIds();
        if (!previous || keep.size === 0) return list;
        const optimistic = new Map(
          previous
            .filter((optimizer) => keep.has(optimizer.id))
            .map((optimizer) => [optimizer.id, optimizer]),
        );
        return list.map((optimizer) => optimistic.get(optimizer.id) ?? optimizer);
      });
    } catch {
      // Se conserva la lista en pantalla: un fallo de red no vacia el catalogo.
    }
  }, [pendingIds]);

  useVotesLive({
    client: supabase,
    onChange: (change) => {
      votes.applyRemote(change);
      void refresh();
    },
  });

  useEffect(() => {
    let alive = true;
    setFailed(false);

    getCatalogRepository()
      .list()
      .then((list) => {
        if (alive) setOptimizers(list);
      })
      .catch(() => {
        if (alive) {
          setOptimizers(null);
          setFailed(true);
        }
      });

    return () => {
      alive = false;
    };
  }, [attempt]);

  const all = useMemo(() => optimizers ?? [], [optimizers]);
  const facets = useMemo(() => genreFacets(all), [all]);

  /**
   * Foto de los puntajes de esta visita.
   *
   * Sin esto cada voto, propio o ajeno, reordena las tarjetas bajo el cursor:
   * con varios usuarios votando a la vez el hub se vuelve imposible de clickear
   * y los puestos Top saltan solos. El contador sigue en vivo; el orden y el
   * filtro de mejor valorados se actualizan al recargar o al cambiar de filtro.
   *
   * Se toma con `useLayoutEffect` para que la primera pintura ya use el orden
   * congelado y no haya un parpadeo con el orden vivo.
   */
  const orderKey = `${state.genre}\u0000${state.sort}\u0000${state.topOnly}\u0000${query}\u0000${attempt}`;
  const [frozen, setFrozen] = useState<{
    key: string;
    scores: ReadonlyMap<string, number>;
  } | null>(null);

  useLayoutEffect(() => {
    if (optimizers === null) return;
    setFrozen((current) =>
      current?.key === orderKey
        ? current
        : { key: orderKey, scores: new Map(optimizers.map((o) => [o.id, o.score])) },
    );
  }, [optimizers, orderKey]);

  const scores = frozen?.key === orderKey ? frozen.scores : undefined;
  const ranks = useMemo(() => topRanks(all, 3, scores), [all, scores]);
  const visible = useMemo(
    () => filterOptimizers(all, { ...state, query }, scores),
    [all, state, query, scores],
  );

  const clear = () => {
    setState(initialFilterState);
    const next = new URLSearchParams(params);
    next.delete('q');
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto max-w-[1600px] px-6 pb-[72px] pt-6 max-[860px]:px-4">
      <HeroBanner />

      <div className="workspace">
        <FilterRail
          facets={facets}
          total={all.length}
          state={state}
          onGenre={(genre) => setState((current) => ({ ...current, genre }))}
          onSort={(sort) => setState((current) => ({ ...current, sort }))}
          onTopOnly={(topOnly) => setState((current) => ({ ...current, topOnly }))}
        />

        <section id="catalog" className="catalog" aria-labelledby="catalog-title">
          {drafts ? <DraftsRail drafts={drafts} /> : null}

          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4 border-b border-line pb-3">
            <h2 className="m-0 text-lg font-bold tracking-[-0.025em]" id="catalog-title">
              {copy.catalog.title}
            </h2>
            <p className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
              <span>
                <b className="font-semibold text-foreground">{visible.length}</b> {copy.catalog.of}{' '}
                <b className="font-semibold text-foreground">{all.length}</b> {copy.catalog.shown}
              </span>
            </p>
          </div>

          <p className="sr-only" role="status" aria-live="polite">
            {visible.length === 0
              ? 'No optimizers match the current filters'
              : `${visible.length} optimizers shown`}
          </p>

          {failed ? (
            <EmptyState title={copy.catalog.errorTitle} body={copy.catalog.errorBody}>
              <Button variant="outline" onClick={() => setAttempt((value) => value + 1)}>
                {copy.catalog.retry}
              </Button>
            </EmptyState>
          ) : optimizers === null ? (
            <p className="py-16 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              {copy.catalog.loading}
            </p>
          ) : all.length === 0 ? (
            <EmptyState
              title={copy.catalog.emptyCatalogTitle}
              body={copy.catalog.emptyCatalogBody}
            >
              <Link to="/crear" className={buttonVariants()}>
                {copy.catalog.createFirst}
              </Link>
            </EmptyState>
          ) : visible.length > 0 ? (
            <>
              {votes.failed ? (
                <p className="mb-4 text-[13px] text-[oklch(0.78_0.16_25)]" role="alert">
                  {copy.card.voteFailed}
                </p>
              ) : null}
              <CatalogGrid optimizers={visible} ranks={ranks} voteFor={votes.controlFor} />
            </>
          ) : (
            <EmptyState title={copy.catalog.emptyTitle} body={copy.catalog.emptyBody}>
              <Button variant="outline" onClick={clear}>
                {copy.catalog.clear}
              </Button>
            </EmptyState>
          )}
        </section>

        <UpdatesRail />
      </div>
    </div>
  );
}
