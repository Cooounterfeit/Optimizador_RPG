import {
  inventoryPointer,
  loadInventoryCatalog,
  type InventoryCatalog,
} from '@zenith/inventory';
import type { GameTemplate } from '@zenith/shared-types';
import { useCallback, useEffect, useMemo, useState } from 'react';

export type InventoryCatalogState =
  | { status: 'idle'; catalog: null; error: null }
  | { status: 'loading'; catalog: null; error: null }
  | { status: 'ready'; catalog: InventoryCatalog; error: null }
  | { status: 'error'; catalog: null; error: string };

const messageOf = (cause: unknown): string =>
  cause instanceof Error && cause.message
    ? cause.message
    : 'Could not load the inventory catalog.';

/**
 * Carga bajo demanda el catalogo apuntado por la plantilla. Solo las pantallas
 * que lo necesitan montan este hook; el resto del optimizador no lo descarga.
 */
export function useInventoryCatalog(template: GameTemplate | undefined) {
  const pointer = useMemo(() => (template ? inventoryPointer(template) : null), [template]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<InventoryCatalogState>({
    status: pointer ? 'loading' : 'idle',
    catalog: null,
    error: null,
  });

  useEffect(() => {
    if (!pointer) {
      setState({ status: 'idle', catalog: null, error: null });
      return;
    }

    let alive = true;
    setState({ status: 'loading', catalog: null, error: null });

    // La clave incluye el juego: un catalogo embebido vive dentro de la
    // plantilla, asi que sin esto dos juegos distintos compartirian entrada.
    loadInventoryCatalog(pointer, fetch, template?.gameId ?? '')
      .then((catalog) => {
        if (alive) setState({ status: 'ready', catalog, error: null });
      })
      .catch((cause) => {
        if (alive) setState({ status: 'error', catalog: null, error: messageOf(cause) });
      });

    return () => {
      alive = false;
    };
  }, [pointer, attempt, template?.gameId]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...state, retry };
}
