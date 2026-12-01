import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Codex } from '@zenith/datasets';

import { sheetCopy } from './copy';

import { ConstellationsPanel } from './ConstellationsPanel';

/**
 * Constelaciones y pasivas
 * ========================
 * El texto NO vive en la plantilla: sale del dataset `codex` por id. Lo que se
 * fija aqui: que se diga cuando el dataset no ha cargado (un panel vacio haria
 * pensar que el personaje no tiene constelaciones), que la activa se marque, y
 * que las que NO llegan se sigan viendo: saber que da la C6 es parte de decidir
 * si merece la pena.
 */

const codex = (): Codex =>
  ({
    version: '1',
    profiles: {
      hero: {
        title: 'Hero',
        description: 'A test character.',
        entries: [
          { id: 'c1', name: 'First', kind: 'constellation', rank: 1, description: 'Uno' },
          { id: 'c2', name: 'Second', kind: 'constellation', rank: 2, description: 'Dos' },
          { id: 'c6', name: 'Sixth', kind: 'constellation', rank: 6 },
          { id: 'p1', name: 'Passive one', kind: 'passive', description: 'Se sube sola' },
        ],
      },
    },
    items: {},
    sets: {},
  }) as unknown as Codex;

const montar = (props: Partial<Parameters<typeof ConstellationsPanel>[0]> = {}) => {
  const onChange = vi.fn();
  render(
    <ConstellationsPanel
      codex={codex()}
      profileKey="hero"
      constellation={0}
      onChange={onChange}
      {...props}
    />,
  );
  return onChange;
};

describe('ConstellationsPanel', () => {
  it('sin codex dice que esta cargando en vez de quedarse vacio', () => {
    montar({ codex: undefined });
    expect(screen.getByText(sheetCopy.codex.loading)).toBeTruthy();
  });

  it('sin entrada para ese personaje lo dice', () => {
    montar({ profileKey: 'fantasma' });
    expect(screen.getByText(sheetCopy.codex.empty)).toBeTruthy();
  });

  it('sin clave de personaje tampoco inventa texto', () => {
    montar({ profileKey: undefined });
    expect(screen.getByText(sheetCopy.codex.empty)).toBeTruthy();
  });

  it('muestra el titulo y la descripcion del personaje', () => {
    montar();
    expect(screen.getByText('Hero')).toBeTruthy();
    expect(screen.getByText('A test character.')).toBeTruthy();
  });

  it('ofrece los siete niveles y marca el elegido', () => {
    montar({ constellation: 2 });
    expect(
      screen.getByRole('button', { name: sheetCopy.codex.none }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(screen.getByRole('button', { name: 'C2' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'C6' })).toBeTruthy();
  });

  it('pulsar un nivel avisa con el numero', () => {
    const onChange = montar();
    fireEvent.click(screen.getByRole('button', { name: 'C2' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it('las constelaciones que no llegan se siguen viendo', () => {
    // Con C1 activa, la C6 no esta activa pero debe leerse igual.
    montar({ constellation: 1 });
    expect(screen.getByText('First')).toBeTruthy();
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.getByText('Sixth')).toBeTruthy();
  });

  it('las pasivas se listan aparte', () => {
    montar();
    expect(screen.getByText(sheetCopy.codex.passives)).toBeTruthy();
    expect(screen.getByText('Passive one')).toBeTruthy();
  });

  it('sin pasivas no se pinta esa seccion', () => {
    const sinPasivas = codex();
    sinPasivas.profiles['hero'].entries = sinPasivas.profiles['hero'].entries?.filter(
      (e) => e.kind !== 'passive',
    );
    montar({ codex: sinPasivas });
    expect(screen.queryByText(sheetCopy.codex.passives)).toBeNull();
  });

  it('con `disabled` no se puede cambiar el nivel', () => {
    montar({ disabled: true });
    expect(
      (screen.getByRole('button', { name: 'C1' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
