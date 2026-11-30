import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { render } from '@testing-library/react';

import { FormulaGraphSection } from './FormulaGraphSection';
import { buildSkeleton } from './skeleton';

/**
 * React Flow mide el lienzo con `ResizeObserver` y en jsdom no hay medidas, asi
 * que el grafo dibuja sus nodos pero no sus aristas. Lo que estas pruebas
 * comprueban es lo que si es determinista y es lo que importa: que la seccion
 * decide bien que dibujar y que los nodos llegan al DOM con su etiqueta
 * accesible. La geometria es del componente, no de esta seccion.
 */
const base = buildSkeleton({ name: 'Prueba' }, 'prueba');

const conObjetivos = (objectives: GameTemplate['objectives']): GameTemplate => ({
  ...base,
  stats: [
    { id: 'atk', name: 'Attack', unit: 'flat' },
    { id: 'crit', name: 'Crit', unit: 'percent' },
  ],
  slots: [{ id: 'arma', name: 'Weapon' }],
  derived: [
    { id: 'totalAtk', name: 'Total attack', formula: 'base_atk + atk' },
    { id: 'multi', name: 'Crit multiplier', formula: '1 + crit / 100' },
  ],
  objectives,
  baseProfiles: [{ id: 'uno', name: 'Uno', base: { atk: 10 } }],
});

describe('FormulaGraphSection', () => {
  it('sin objetivos no dibuja nada y lo dice', () => {
    render(<FormulaGraphSection template={conObjetivos([])} />);
    expect(
      screen.getByText(/Declare an objective first/i),
    ).toBeTruthy();
  });

  it('sin perfiles tampoco dibuja: no habria con que evaluar', () => {
    const template = { ...conObjetivos([{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'totalAtk' }]) };
    template.baseProfiles = [];
    render(<FormulaGraphSection template={template} />);
    expect(screen.getByText(/Declare an objective first/i)).toBeTruthy();
  });

  it('dibuja el arbol del objetivo con sus nodos etiquetados', () => {
    render(
      <FormulaGraphSection
        template={conObjetivos([
          { id: 'o', name: 'Damage', description: '', kind: 'nonlinear', formula: 'totalAtk * multi' },
        ])}
      />,
    );
    // El nodo del objetivo y los dos intermedios, por su nombre legible.
    expect(screen.getByLabelText(/objective: Damage/i)).toBeTruthy();
    expect(screen.getByLabelText(/intermediate: Total attack/i)).toBeTruthy();
    expect(screen.getByLabelText(/intermediate: Crit multiplier/i)).toBeTruthy();
  });

  it('con varios objetivos dibuja uno y permite cambiar de cual', () => {
    render(
      <FormulaGraphSection
        template={conObjetivos([
          { id: 'uno', name: 'Primero', description: '', kind: 'linear', formula: 'totalAtk' },
          { id: 'dos', name: 'Segundo', description: '', kind: 'linear', formula: 'multi' },
        ])}
      />,
    );
    // Arranca en el primero.
    expect(screen.getByLabelText(/objective: Primero/i)).toBeTruthy();

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'dos' } });

    expect(screen.getByLabelText(/objective: Segundo/i)).toBeTruthy();
    expect(screen.queryByLabelText(/objective: Primero/i)).toBeNull();
  });

  it('con un solo objetivo no muestra el selector', () => {
    render(
      <FormulaGraphSection
        template={conObjetivos([
          { id: 'o', name: 'Unico', description: '', kind: 'linear', formula: 'totalAtk' },
        ])}
      />,
    );
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
