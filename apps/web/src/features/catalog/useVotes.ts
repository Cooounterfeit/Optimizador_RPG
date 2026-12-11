import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthProvider';

import type { CatalogOptimizer } from './types';
import { getVoteRepository } from './vote-repository';

/** Lo que la tarjeta necesita saber para dibujar la estrella. */
export type VoteState = 'guest' | 'own' | 'open' | 'voted';

export interface VoteControl {
  state: VoteState;
  onToggle(): void;
}

/**
 * Votar y quitar el voto con el contador al instante. Se suma en pantalla antes
 * de que conteste el servidor, y si falla se deshace: esperar al servidor hace
 * que la estrella parezca rota en cada clic.
 */
export function useVotes(
  setOptimizers: Dispatch<SetStateAction<CatalogOptimizer[] | null>>,
): { failed: boolean; controlFor(optimizer: CatalogOptimizer): VoteControl | undefined } {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const userId = user?.id;

  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  // Un clic mientras el anterior no ha vuelto sumaria dos veces.
  const pending = useRef(new Set<string>());

  useEffect(() => {
    setMine(new Set());
    if (!userId) return;
    let alive = true;
    getVoteRepository()
      .mine(userId)
      .then((ids) => {
        if (alive) setMine(new Set(ids));
      })
      // Sin la lista se ven todas sin votar; votar de nuevo lo rechaza la clave primaria.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId]);

  const apply = useCallback(
    (id: string, voted: boolean) => {
      const delta = voted ? 1 : -1;
      setMine((current) => {
        const next = new Set(current);
        if (voted) next.add(id);
        else next.delete(id);
        return next;
      });
      setOptimizers((list) =>
        list?.map((o) =>
          o.id === id ? { ...o, score: o.score + delta, votesCount: o.votesCount + delta } : o,
        ) ?? list,
      );
    },
    [setOptimizers],
  );

  const toggle = useCallback(
    async (optimizer: CatalogOptimizer) => {
      if (!userId) {
        void navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      if (optimizer.author.id === userId || pending.current.has(optimizer.id)) return;

      const had = mine.has(optimizer.id);
      pending.current.add(optimizer.id);
      setFailed(false);
      apply(optimizer.id, !had);
      try {
        const repo = getVoteRepository();
        if (had) await repo.unvote(optimizer.id, userId);
        else await repo.vote(optimizer.id);
      } catch {
        apply(optimizer.id, had);
        setFailed(true);
      } finally {
        pending.current.delete(optimizer.id);
      }
    },
    [userId, mine, apply, navigate, location.pathname, location.search],
  );

  const controlFor = (optimizer: CatalogOptimizer): VoteControl | undefined => {
    // Sin cuentas configuradas o mientras se resuelve la sesion: solo el puntaje.
    if (status === 'unconfigured' || status === 'loading') return undefined;
    const state: VoteState = !userId
      ? 'guest'
      : optimizer.author.id === userId
        ? 'own'
        : mine.has(optimizer.id)
          ? 'voted'
          : 'open';
    return { state, onToggle: () => void toggle(optimizer) };
  };

  return { failed, controlFor };
}
