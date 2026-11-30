import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { gameCopy } from '../../game/copy';
import { DEFAULT_INVENTORY_FILTER } from '../inventory-filter';

import { InventoryFilterPanel, mainStatsOf } from './InventoryFilterPanel';

/**
 * Que piezas entran en la busqueda
 * ================================
 * Dos cosas se fijan aqui:
 *
 *  - el principal solo se puede fijar a valores que el INVENTARIO tiene. Ofrecer
 *    uno que no existe devuelve podio vacio y el jugador cree que esta roto;
 *  - el valor viaja como `{ slotId: statId }` y vaciarlo BORRA la clave, en vez
 *    de dejarla como cadena vacia (que el motor no reconoceria como "cualquiera").
 */

const template = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 'g',
    name: 'G',
    description: '',
    stats: [
      { id: 'critRate', name: 'Crit Rate', unit: 'percent' },
      { id: 'atk', name: 'ATK', unit: 'flat' },
      { id: 'critDMG', name: 'Crit DMG', unit: 'percent' },
    ],
    slots: [
      { id: 'crown', name: 'Crown' },
      { id: 'cup', name: 'Cup' },
    ],
    sets: [],
    derived: [],
    objectives: [],
    profiles: [],
    baseProfiles: [],
    constrainableStats: [],
  }) as unknown as GameTemplate;

const pieza = (id: string, slot: string, mainStatKey?: string): Item =>
  ({ id, slot, name: id, stats: {}, ...(mainStatKey ? { mainStatKey } : {}) }) as Item;

const inventario = (): Item[] => [
  pieza('c1', 'crown', 'critRate'),
  pieza('c2', 'crown', 'atk'),
  pieza('c3', 'crown'), // sin principal declarado
  pieza('u1', 'cup', 'critDMG'),
];

const montar = (props: Partial<Parameters<typeof InventoryFilterPanel>[0]> = {}) => {
  const onMainStatPin = vi.fn();
  const onChange = vi.fn();
  render(
    <InventoryFilterPanel
      items={inventario()}
      filter={DEFAULT_INVENTORY_FILTER}
      onChange={onChange}
      owners={new Map()}
      template={template()}
      mainStatPin={{}}
      onMainStatPin={onMainStatPin}
      {...props}
    />,
  );
  return { onMainStatPin, onChange };
};

describe('mainStatsOf', () => {
  it('devuelve solo los principales que el inventario tiene, sin repetir', () => {
    expect(mainStatsOf(inventario(), 'crown')).toEqual(['atk', 'critRate']);
  });

  it('las piezas sin principal no aportan ninguna opcion', () => {
    expect(mainStatsOf([pieza('x', 'crown')], 'crown')).toEqual([]);
  });

  it('incluye las piezas flexibles que caben en esa ranura', () => {
    const flex = { ...pieza('f', 'crown', 'atk'), slots: ['crown', 'cup'] } as Item;
    expect(mainStatsOf([flex], 'cup')).toEqual(['atk']);
  });
});

describe('InventoryFilterPanel · principal fijado', () => {
  it('ofrece un selector por ranura con principales distintos', () => {
    montar();
    expect(screen.getByLabelText('Crown main stat')).toBeTruthy();
    // La copa solo tiene UN principal: un desplegable de una opcion no aporta.
    expect(screen.queryByLabelText('Cup main stat')).toBeNull();
  });

  it('fijar un principal avisa con la ranura y el stat', () => {
    const { onMainStatPin } = montar();
    fireEvent.change(screen.getByLabelText('Crown main stat'), {
      target: { value: 'critRate' },
    });
    expect(onMainStatPin).toHaveBeenCalledWith({ crown: 'critRate' });
  });

  it('volver a "Any" BORRA la clave, no la deja vacia', () => {
    const { onMainStatPin } = montar({ mainStatPin: { crown: 'critRate', cup: 'critDMG' } });
    fireEvent.change(screen.getByLabelText('Crown main stat'), { target: { value: '' } });

    // `cup` se conserva; `crown` desaparece. Dejar `crown: ''` haria que el motor
    // buscara un principal llamado cadena vacia y no encontrara nada.
    expect(onMainStatPin).toHaveBeenCalledWith({ cup: 'critDMG' });
  });

  it('con la busqueda en marcha no se puede cambiar', () => {
    montar({ disabled: true });
    expect((screen.getByLabelText('Crown main stat') as HTMLSelectElement).disabled).toBe(true);
  });

  it('el desplegable de filtros de inventario sigue estando', () => {
    montar();
    expect(screen.getByText(gameCopy.cockpit.pool.title)).toBeTruthy();
    expect(screen.getByText(gameCopy.cockpit.pool.pinMain)).toBeTruthy();
  });
});
