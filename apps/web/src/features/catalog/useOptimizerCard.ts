import { useCallback, useEffect, useState } from 'react';

import { getCatalogRepository } from './catalog-repository';
import type { CatalogOptimizer } from './types';

/**
 * La ficha de un optimizador publicado, para el detalle.
 *
 * El workspace carga la plantilla completa, pero la plantilla no trae autor,
 * puntaje ni conteo: eso vive en `optimizer_cards`. Esta ficha es lo que la
 * estrella necesita para saber de quien es y cuanto vale.
 *
 * `enabled` existe porque el workspace tambien abre juegos locales y borradores
 * que no estan en la vista: ahi no hay tarjeta ni voto.
 */
export function useOptimizerCard(id: string, enabled: boolean) {
  const [card, setCard] = useState<CatalogOptimizer | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) {
      setCard(null);
      return;
    }
    try {
      const found = await getCatalogRepository().get(id);
      setCard(found ?? null);
    } catch {
      // Se conserva lo que ya esta en pantalla: un fallo de red no borra la ficha.
    }
  }, [id, enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { card, setCard, reload };
}
