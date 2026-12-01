import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { render } from '@testing-library/react';

import { TableImport } from './TableImport';

const plantilla: GameTemplate = {
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'critRate_', name: 'Crit Rate', unit: 'percent' },
  ],
  slots: [
    { id: 'weapon', name: 'Weapon' },
    { id: 'ring', name: 'Ring' },
  ],
  sets: [],
  derived: [],
  objectives: [{ id: 'dps', name: 'Dps', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [{ id: 'hero', name: 'Hero', base: {} }],
  constrainableStats: [],
};

const pegar = (text: string) =>
  fireEvent.change(screen.getByLabelText('Table'), { target: { value: text } });

describe('TableImport', () => {
  it('sin tabla solo pide el texto', () => {
    render(<TableImport template={plantilla} onReady={vi.fn()} />);
    expect(screen.getByLabelText('Table')).toBeTruthy();
    expect(screen.queryByText(/Column mapping/)).toBeNull();
  });

  it('al pegar, muestra columnas detectadas y el mapeo editable', () => {
    render(<TableImport template={plantilla} onReady={vi.fn()} />);
    pegar('Name\tSlot\tAttack\nSword\tWeapon\t10\nBand\tRing\t5');

    expect(screen.getByText(/3 columns, 2 rows/)).toBeTruthy();
    // Una fila de mapeo por columna, con su nombre accesible.
    expect(screen.getByLabelText('Column mapping: Name')).toBeTruthy();
    expect(screen.getByLabelText('Column mapping: Slot')).toBeTruthy();
    expect(screen.getByLabelText('Column mapping: Attack')).toBeTruthy();
  });

  it('anuncia cuantas piezas se importarian y cuales se descartan', () => {
    render(<TableImport template={plantilla} onReady={vi.fn()} />);
    pegar('Name\tSlot\tAttack\nBuena\tRing\t10\nMala\tCasco\t99');

    // "1" sale dos veces: una pieza entra y otra se descarta. Las dos cuentan
    // lo mismo desde lados distintos, y por eso se comprueban las dos.
    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Casco/)).toBeTruthy();
  });

  it('entrega las piezas construidas al confirmar', () => {
    const onReady = vi.fn();
    render(<TableImport template={plantilla} onReady={onReady} />);
    pegar('Name\tSlot\tAttack\nSword\tWeapon\t10\nBand\tRing\t5');

    fireEvent.click(screen.getByRole('button', { name: /Import 2 items/ }));

    expect(onReady).toHaveBeenCalledTimes(1);
    const [items] = onReady.mock.calls[0];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ slot: 'weapon', stats: { atk: 10 } });
  });

  it('deja corregir una columna mal mapeada', () => {
    const onReady = vi.fn();
    render(<TableImport template={plantilla} onReady={onReady} />);
    // "Attack" se mapea sola a la estadistica; se cambia a ignorar.
    pegar('Name\tSlot\tAttack\nSword\tWeapon\t10');

    fireEvent.change(screen.getByLabelText('Column mapping: Attack'), {
      target: { value: 'ignore' },
    });

    // Sin columnas de estadistica, no hay nada que importar.
    expect(screen.getByText(/Ninguna columna/)).toBeTruthy();
    const boton = screen.getByRole('button', { name: /Import 1 items/ }) as HTMLButtonElement;
    fireEvent.click(boton);
    // El objeto se importa igual, solo que sin stats; lo que se comprueba es
    // que el mapeo manual manda sobre la heuristica.
    expect(onReady.mock.calls[0][0][0].stats).toEqual({});
  });

  it('permite deshacer el mapeo manual', () => {
    render(<TableImport template={plantilla} onReady={vi.fn()} />);
    pegar('Name\tSlot\tAttack\nSword\tWeapon\t10');

    fireEvent.change(screen.getByLabelText('Column mapping: Attack'), {
      target: { value: 'ignore' },
    });
    expect(screen.getByRole('button', { name: 'Reset the mapping' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reset the mapping' }));
    expect(screen.queryByRole('button', { name: 'Reset the mapping' })).toBeNull();
  });

  it('con cero piezas utiles el boton queda deshabilitado', () => {
    render(<TableImport template={plantilla} onReady={vi.fn()} />);
    pegar('Name\tSlot\tAttack\nA\tCasco\t1');
    const boton = screen.getByRole('button', { name: /Import 0 items/ }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
  });
});
