import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useVotesLive, VOTE_REFRESH_MS } from './useVotesLive';

interface FakeRealtime {
  client: SupabaseClient;
  change(payload?: unknown): void;
  status(state: string): void;
  removed: unknown[];
}

/**
 * Cliente de Realtime falso. Expone el handler de cambios y el de estado para
 * que cada prueba dispare el evento que le interesa, sin red ni websocket.
 */
function fakeRealtime(): FakeRealtime {
  let onChange: ((payload?: unknown) => void) | undefined;
  let onStatus: ((state: string) => void) | undefined;
  const removed: unknown[] = [];

  const channel = {
    on: (_event: string, _filter: unknown, handler: (payload?: unknown) => void) => {
      onChange = handler;
      return channel;
    },
    subscribe: (handler: (state: string) => void) => {
      onStatus = handler;
      return channel;
    },
  };

  const client = {
    channel: () => channel,
    removeChannel: async (target: unknown) => {
      removed.push(target);
      return 'ok';
    },
  } as unknown as SupabaseClient;

  return {
    client,
    change: (payload) => onChange?.(payload),
    status: (state) => onStatus?.(state),
    removed,
  };
}

describe('useVotesLive', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('agrupa una rafaga de votos en un solo refresco', () => {
    const fake = fakeRealtime();
    const onChange = vi.fn();
    renderHook(() => useVotesLive({ client: fake.client, onChange }));

    act(() => {
      fake.change();
      fake.change();
      fake.change();
      vi.advanceTimersByTime(VOTE_REFRESH_MS - 1);
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('entrega el usuario y el optimizador del evento', () => {
    const fake = fakeRealtime();
    const onChange = vi.fn();
    renderHook(() => useVotesLive({ client: fake.client, onChange }));

    act(() => {
      fake.change({
        eventType: 'DELETE',
        new: {},
        old: { user_id: 'u1', optimizer_id: 'o1' },
      });
      vi.advanceTimersByTime(VOTE_REFRESH_MS);
    });

    expect(onChange).toHaveBeenCalledWith({ event: 'DELETE', userId: 'u1', optimizerId: 'o1' });
  });

  it('la primera suscripcion no refresca, una reconexion si', () => {
    const fake = fakeRealtime();
    const onChange = vi.fn();
    renderHook(() => useVotesLive({ client: fake.client, onChange }));

    act(() => fake.status('SUBSCRIBED'));
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      fake.status('CHANNEL_ERROR');
      fake.status('SUBSCRIBED');
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('relee al recuperar el foco de la pestaña', () => {
    const fake = fakeRealtime();
    const onChange = vi.fn();
    renderHook(() => useVotesLive({ client: fake.client, onChange }));

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('cierra el canal al desmontar', () => {
    const fake = fakeRealtime();
    const { unmount } = renderHook(() =>
      useVotesLive({ client: fake.client, onChange: vi.fn() }),
    );

    unmount();
    expect(fake.removed).toHaveLength(1);
  });

  it('sin cliente no abre nada', () => {
    const onChange = vi.fn();
    expect(() =>
      renderHook(() => useVotesLive({ client: null, onChange })),
    ).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
  });
});
