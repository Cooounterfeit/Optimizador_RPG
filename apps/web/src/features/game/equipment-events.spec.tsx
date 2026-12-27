import { act, renderHook, waitFor } from '@testing-library/react';
import type { EquipmentRepository } from '@zenith/data-access';
import type { GameTemplate } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { getEquipmentRepository, setEquipmentRepository } from './repositories';
import { useAllEquipment } from './useAllEquipment';
import { useEquipment } from './useEquipment';

/**
 * Equipar en una pantalla tiene que verse en las demas.
 *
 * El sintoma real: se optimiza, se pulsa "Equip", se vuelve a la vista de
 * personajes y sale la build vieja hasta recargar el navegador.
 */
const plantilla = { baseProfiles: [{ id: 'A', name: 'A' }] } as unknown as GameTemplate;

function repoDePrueba() {
  const datos = new Map<string, Record<string, string>>();
  const clave = (gameId: string, profileId: string) => `${gameId}|${profileId}`;

  const repo = {
    list: async (gameId: string) =>
      Object.fromEntries(
        [...datos.entries()]
          .filter(([k]) => k.startsWith(`${gameId}|`))
          .map(([k, slots]) => [k.slice(gameId.length + 1), slots]),
      ),
    get: async (gameId: string, profileId: string) => datos.get(clave(gameId, profileId)) ?? {},
    save: async (gameId: string, profileId: string, slots: Record<string, string>) => {
      datos.set(clave(gameId, profileId), slots);
    },
  };

  return repo as unknown as EquipmentRepository;
}

describe('aviso de cambio de equipamiento', () => {
  it('un guardado se ve en otra vista sin volver a montarla', async () => {
    const original = getEquipmentRepository();
    setEquipmentRepository(repoDePrueba());

    try {
      const todos = renderHook(() => useAllEquipment('juego', plantilla));
      const hoja = renderHook(() => useEquipment('juego', 'A'));

      await waitFor(() => expect(todos.result.current.ready).toBe(true));
      await waitFor(() => expect(hoja.result.current.ready).toBe(true));

      await act(async () => {
        await hoja.result.current.save({ weapon: 'weapon_471' });
      });

      await waitFor(() =>
        expect(todos.result.current.builds.A).toEqual({ weapon: 'weapon_471' }),
      );
    } finally {
      setEquipmentRepository(original);
    }
  });
});
