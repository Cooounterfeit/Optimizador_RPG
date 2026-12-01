import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { ContextPanel } from './ContextPanel';

/**
 * El panel de contexto es lo que hace ALCANZABLE la Fase 4.
 *
 * Hasta que existio, el editor permitia declarar `context` y `enemies` pero
 * ningun consumidor podia elegirlos: `buildSolveRequest` no recibia el mapa, el
 * motor usaba siempre los valores por defecto y el bloque entero era
 * inalcanzable desde la pantalla de optimizar.
 */

const plantilla = (over: Partial<GameTemplate> = {}): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'atk', name: 'Attack', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'atk' }],
  baseProfiles: [{ id: 'p', name: 'P', base: {} }],
  constrainableStats: [],
  context: {
    values: {
      enemyDef: { label: 'Enemy defence', default: 0, min: 0, max: 200 },
      critMode: {
        label: 'Crit mode',
        default: 2,
        options: [
          { label: 'No crit', value: 0 },
          { label: 'Always crit', value: 1 },
          { label: 'Average', value: 2 },
        ],
      },
    },
    conditionals: { shield: { label: 'Shield up', default: 0 } },
  },
  ...over,
});

describe('ContextPanel', () => {
  it('sin contexto declarado no pinta nada', () => {
    const { container } = render(
      <ContextPanel
        template={plantilla({ context: undefined })}
        value={{}}
        onChange={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('pinta un campo por valor y una casilla por condicional', () => {
    render(<ContextPanel template={plantilla()} value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Enemy defence')).toBeTruthy();
    expect(screen.getByLabelText('Shield up')).toBeTruthy();
  });

  it('un valor con opciones se pinta como desplegable, no como numero', () => {
    render(<ContextPanel template={plantilla()} value={{}} onChange={vi.fn()} />);
    const select = screen.getByLabelText('Crit mode');
    expect(select.tagName).toBe('SELECT');
    // Arranca en el valor por defecto declarado.
    expect((select as HTMLSelectElement).value).toBe('2');
  });

  it('escribir un valor lo emite recortado al rango', () => {
    const onChange = vi.fn();
    render(<ContextPanel template={plantilla()} value={{}} onChange={onChange} />);
    // 999 esta fuera del maximo declarado (200): se recorta antes de salir.
    fireEvent.change(screen.getByLabelText('Enemy defence'), { target: { value: '999' } });
    expect(onChange).toHaveBeenCalledWith({ enemyDef: 200 });
  });

  it('marcar un condicional emite 1, no el valor de la casilla', () => {
    const onChange = vi.fn();
    render(<ContextPanel template={plantilla()} value={{}} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Shield up'));
    expect(onChange).toHaveBeenCalledWith({ shield: 1 });
  });

  it('un preset vuelca sus valores y deja intacto el resto', () => {
    const onChange = vi.fn();
    const template = plantilla({
      enemies: {
        presets: [{ id: 'big', name: 'Big enemy', stats: { enemyDef: 80 } }],
      },
    });
    render(
      <ContextPanel template={template} value={{ critMode: 1 }} onChange={onChange} />,
    );

    fireEvent.change(screen.getByLabelText('Against'), { target: { value: 'big' } });
    // Se aplica el preset y se conserva lo que el jugador ya habia ajustado.
    expect(onChange).toHaveBeenCalledWith({ critMode: 1, enemyDef: 80 });
  });

  it('el preset activo se refleja en el desplegable', () => {
    const template = plantilla({
      enemies: { presets: [{ id: 'big', name: 'Big enemy', stats: { enemyDef: 80 } }] },
    });
    render(
      <ContextPanel template={template} value={{ enemyDef: 80 }} onChange={vi.fn()} />,
    );
    expect((screen.getByLabelText('Against') as HTMLSelectElement).value).toBe('big');
  });

  it('un valor editado a mano deja el desplegable en "personalizado"', () => {
    const template = plantilla({
      enemies: { presets: [{ id: 'big', name: 'Big enemy', stats: { enemyDef: 80 } }] },
    });
    render(
      <ContextPanel template={template} value={{ enemyDef: 55 }} onChange={vi.fn()} />,
    );
    expect((screen.getByLabelText('Against') as HTMLSelectElement).value).toBe('');
  });

  it('un preset que menciona una clave inexistente no rompe', () => {
    const onChange = vi.fn();
    const template = plantilla({
      enemies: {
        presets: [{ id: 'viejo', name: 'Viejo', stats: { enemyDef: 50, yaNoExiste: 9 } }],
      },
    });
    render(<ContextPanel template={template} value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Against'), { target: { value: 'viejo' } });
    // La clave que el contexto no declara se descarta en vez de colarse.
    expect(onChange).toHaveBeenCalledWith({ enemyDef: 50 });
  });
});
