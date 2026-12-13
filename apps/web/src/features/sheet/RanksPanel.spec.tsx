import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Codex } from '@zenith/datasets';

import { sheetCopy } from './copy';
import { RanksPanel } from './RanksPanel';
import type { RankPlan } from './sections';

/**
 * Rangos y texto del personaje
 * ============================
 * El texto NO vive en la plantilla: sale del dataset `codex` por id. Lo que se
 * fija aqui: cuantos rangos se pintan (los que declara la plantilla, no siete),
 * que se diga cuando el dataset no ha cargado, que el activo se marque, que los
 * que NO llegan se sigan viendo, y —lo que el comentario de la ficha prometia y
 * no existia— que SIN clave en el perfil no se pinte el selector ni se escriba
 * nada.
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

/** Lo que arma la ficha: seis rangos declarados por las `declaradas`. */
const plan = (overrides: Partial<RankPlan> = {}): RankPlan => ({
  key: 'constellation',
  max: 6,
  label: sheetCopy.ranks.label,
  prefix: sheetCopy.ranks.prefix,
  ...overrides,
});

const montar = (props: Partial<Parameters<typeof RanksPanel>[0]> = {}) => {
  const onChange = vi.fn();
  render(
    <RanksPanel codex={codex()} profileKey="hero" plan={plan()} rank={0} onChange={onChange} {...props} />,
  );
  return onChange;
};

describe('RanksPanel', () => {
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

  it('pinta tantos rangos como declara la plantilla, no siete', () => {
    montar({ plan: plan({ max: 3, label: 'Stages', prefix: 'S' }) });
    expect(screen.getByText('Stages')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'S3' })).toBeTruthy();
    // El cuarto no existe: `max` manda.
    expect(screen.queryByRole('button', { name: 'S4' })).toBeNull();
  });

  it('marca el rango elegido y avisa con el numero', () => {
    const onChange = montar({ rank: 2 });
    expect(screen.getByRole('button', { name: 'None' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'C2' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'C2' }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  /**
   * SIN CLAVE EN EL PERFIL NO SE PINTA EL SELECTOR.
   *
   * Es la guarda que el comentario de la ficha prometia: escribir
   * `constellation` en un perfil que no la declara es escribir una clave que el
   * motor no lee, y el numero se pierde sin ningun error.
   */
  it('sin la clave en el perfil no pinta el selector y lo explica', () => {
    const onChange = montar({ rank: undefined });
    expect(screen.queryByRole('button', { name: 'C1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'None' })).toBeNull();
    expect(screen.getByText(sheetCopy.ranks.unavailable)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('sin rangos declarados tampoco hay selector', () => {
    montar({ plan: plan({ max: 0 }) });
    expect(screen.queryByRole('button', { name: 'C1' })).toBeNull();
  });

  it('los rangos que no llegan se siguen viendo', () => {
    // Con el rango 1 activo, el 6 no esta activo pero debe leerse igual.
    montar({ rank: 1 });
    expect(screen.getByText('First')).toBeTruthy();
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.getByText('Sixth')).toBeTruthy();
  });

  /** Las entradas sin rango (pasivas) se listan aparte, no como rango. */
  it('las entradas sin rango se listan aparte', () => {
    montar();
    expect(screen.getByText(sheetCopy.codex.others)).toBeTruthy();
    expect(screen.getByText('Passive one')).toBeTruthy();
  });

  it('sin entradas sueltas no se pinta esa seccion', () => {
    const sinPasivas = codex();
    sinPasivas.profiles['hero'].entries = sinPasivas.profiles['hero'].entries?.filter(
      (e) => typeof e.rank === 'number',
    );
    montar({ codex: sinPasivas });
    expect(screen.queryByText(sheetCopy.codex.others)).toBeNull();
  });

  it('con `disabled` no se puede cambiar el rango', () => {
    montar({ disabled: true });
    expect((screen.getByRole('button', { name: 'C1' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
