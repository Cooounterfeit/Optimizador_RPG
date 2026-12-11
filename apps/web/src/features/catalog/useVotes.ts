import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthProvider';

import type { CatalogOptimizer } from './types';
import type { VoteChange } from './useVotesLive';
import { getVoteRepository } from './vote-repository';

/**
 * Enfriamiento del boton de voto, en milisegundos.
 *
 * Con clics muy seguidos, un INSERT podia salir cuando la fila anterior
 * todavia estaba en vuelo y Postgres contestaba 409 (clave primaria repetida).
 * Durante la ventana se ignoran los clics y los ecos del propio voto, y el
 * boton se muestra deshabilitado.
 */
export const VOTE_COOLDOWN_MS = 1000;

/** Lo que la tarjeta necesita saber para dibujar la estrella. */
export type VoteState = 'guest' | 'own' | 'open' | 'voted';

export interface VoteControl {
  state: VoteState;
  /** Enfriamiento en curso: el boton no acepta clics. */
  disabled?: boolean;
  onToggle(): void;
}

export interface VoteStateResult {
  failed: boolean;
  controlFor(optimizer: CatalogOptimizer): VoteControl | undefined;
  /**
   * Ids cuyo voto todavia no volvio del servidor.
   *
   * Quien refresca el contador despues de un evento de Realtime los conserva:
   * si el refetch llega antes del commit, el numero autoritativo todavia es el
   * viejo y la estrella parpadearia hacia atras.
   */
  pendingIds(): ReadonlySet<string>;
  /**
   * Aplica un cambio de Realtime al estado "ya vote".
   *
   * El contador se relee, pero el voto propio no viaja en `optimizer_cards`:
   * sin esto, retirar el voto en una pestaña deja la estrella encendida en la
   * otra aunque el numero baje.
   */
  applyRemote(change?: VoteChange): void;
}

/**
 * El comportamiento de la estrella, sin saber donde vive el contador.
 *
 * Quien lo usa decide como aplicar el cambio: el hub lo reparte sobre la lista
 * de tarjetas y el detalle sobre la ficha unica. Toda la logica delicada
 * (optimismo, rollback, doble clic, sesion) vive aqui una sola vez.
 */
export function useVoteState(onDelta: (id: string, delta: 1 | -1) => void): VoteStateResult {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const userId = user?.id;

  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [cooling, setCooling] = useState<ReadonlySet<string>>(new Set());
  // Un clic mientras el anterior no ha vuelto sumaria dos veces.
  const pending = useRef(new Set<string>());
  // Espejo sincronico de `mine`: en un clic, el estado de React puede ir atras.
  const mineRef = useRef<ReadonlySet<string>>(new Set());
  // Cada cambio local invalida las lecturas que ya estaban en vuelo.
  const version = useRef(0);
  const lastAction = useRef(new Map<string, number>());
  const cooldownTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // El llamador puede pasar una funcion nueva en cada render sin re-suscribir.
  const onDeltaRef = useRef(onDelta);
  onDeltaRef.current = onDelta;

  const inCooldown = useCallback(
    (id: string) => Date.now() - (lastAction.current.get(id) ?? 0) < VOTE_COOLDOWN_MS,
    [],
  );

  const startCooldown = useCallback((id: string) => {
    lastAction.current.set(id, Date.now());
    setCooling((current) => {
      if (current.has(id)) return current;
      const next = new Set(current);
      next.add(id);
      return next;
    });

    const previous = cooldownTimers.current.get(id);
    if (previous) clearTimeout(previous);
    cooldownTimers.current.set(
      id,
      setTimeout(() => {
        cooldownTimers.current.delete(id);
        setCooling((current) => {
          if (!current.has(id)) return current;
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, VOTE_COOLDOWN_MS),
    );
  }, []);

  useEffect(
    () => () => {
      for (const timer of cooldownTimers.current.values()) clearTimeout(timer);
      cooldownTimers.current.clear();
    },
    [],
  );

  useEffect(() => {
    mineRef.current = new Set();
    setMine(new Set());
    if (!userId) return;

    const before = version.current;
    let alive = true;
    getVoteRepository()
      .mine(userId)
      .then((ids) => {
        // Si hubo un clic mientras la lectura viajaba, manda el clic.
        if (!alive || version.current !== before) return;
        mineRef.current = new Set(ids);
        setMine(mineRef.current);
      })
      // Sin la lista se ven todas sin votar; votar de nuevo lo rechaza la clave primaria.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId]);

  const apply = useCallback((id: string, voted: boolean) => {
    version.current += 1;
    const next = new Set(mineRef.current);
    if (voted) next.add(id);
    else next.delete(id);
    mineRef.current = next;
    setMine(next);
    onDeltaRef.current(id, voted ? 1 : -1);
  }, []);

  const toggle = useCallback(
    async (optimizer: CatalogOptimizer) => {
      const { id } = optimizer;
      if (!userId) {
        void navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      if (optimizer.author.id === userId || pending.current.has(id) || inCooldown(id)) return;

      const had = mineRef.current.has(id);
      pending.current.add(id);
      startCooldown(id);
      setFailed(false);
      apply(id, !had);
      try {
        const repo = getVoteRepository();
        if (had) await repo.unvote(id, userId);
        else await repo.vote(id);
      } catch {
        apply(id, had);
        setFailed(true);
      } finally {
        pending.current.delete(id);
      }
    },
    [userId, apply, inCooldown, startCooldown, navigate, location.pathname, location.search],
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
    return {
      state,
      disabled: cooling.has(optimizer.id),
      onToggle: () => void toggle(optimizer),
    };
  };

  const pendingIds = useCallback(() => pending.current, []);

  const applyRemote = useCallback(
    (change?: VoteChange) => {
      const id = change?.optimizerId;
      if (!userId || !id || change?.userId !== userId) return;
      // Un clic propio manda: ni el eco ni una lectura vieja deben pisarlo.
      if (pending.current.has(id) || inCooldown(id)) return;

      const voted = change.event !== 'DELETE';
      if (mineRef.current.has(id) === voted) return;

      version.current += 1;
      const next = new Set(mineRef.current);
      if (voted) next.add(id);
      else next.delete(id);
      mineRef.current = next;
      setMine(next);
    },
    [userId, inCooldown],
  );

  return { failed, controlFor, pendingIds, applyRemote };
}

/**
 * Votar y quitar el voto con el contador al instante. Se suma en pantalla antes
 * de que conteste el servidor, y si falla se deshace: esperar al servidor hace
 * que la estrella parezca rota en cada clic.
 */
export function useVotes(
  setOptimizers: Dispatch<SetStateAction<CatalogOptimizer[] | null>>,
): VoteStateResult {
  const onDelta = useCallback(
    (id: string, delta: 1 | -1) => {
      setOptimizers((list) =>
        list?.map((o) =>
          o.id === id ? { ...o, score: o.score + delta, votesCount: o.votesCount + delta } : o,
        ) ?? list,
      );
    },
    [setOptimizers],
  );

  return useVoteState(onDelta);
}
