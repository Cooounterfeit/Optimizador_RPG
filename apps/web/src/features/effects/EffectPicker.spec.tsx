import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { EffectSelection, GameTemplate } from '@zenith/shared-types';
import { effectPointer } from '@zenith/shared-types';

import { gameCopy } from '../game/copy';
import { EffectPicker } from './EffectPicker';

const effectsExtension = {
  kind: 'effects',
  labels: { singular: 'Potion', plural: 'Potions', level: 'Amplifier' },
  definitions: [
    { id: 'strength', name: 'Strength', maxLevel: 2, perLevel: [{ stat: 'power', perLevel: 3 }] },
    { id: 'haste', name: 'Haste', maxLevel: 2, perLevel: [{ stat: 'power', perLevel: 1 }] },
    { id: 'speed', name: 'Speed', maxLevel: 1, perLevel: [] },
  ],
};

const template = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'power', name: 'Power', unit: 'flat' }],
  slots: [],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'power' }],
  baseProfiles: [{ id: 'p', name: 'P', base: {} }],
  constrainableStats: [],
  extensions: { effects: effectsExtension },
});

const renderPicker = (selection: EffectSelection[] = []) => {
  const onSelect = vi.fn();
  const view = render(
    <EffectPicker
      template={template()}
      pointer={effectPointer(template())!}
      selection={selection}
      onSelect={onSelect}
    />,
  );
  return { onSelect, ...view };
};

const open = () => {
  fireEvent.click(screen.getByRole('button', { name: gameCopy.effects.choose }));
};

describe('EffectPicker', () => {
  it('abre un listbox y solo lista efectos con stats', () => {
    renderPicker();
    const trigger = screen.getByRole('button', { name: gameCopy.effects.choose });

    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    open();

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('option', { name: /Strength/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Speed/ })).toBeNull();
  });

  it('muestra nombre y estadistica en la opcion', () => {
    renderPicker();
    open();

    const option = screen.getByRole('option', { name: /Strength/ });
    expect(option.textContent).toContain('Strength');
    expect(option.textContent).toContain('+3 Power');
  });

  it('elegir una opcion la entrega y cierra', () => {
    const { onSelect } = renderPicker();
    open();
    fireEvent.click(screen.getByRole('option', { name: /Strength/ }));

    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'strength', name: 'Strength' }),
    );
    expect(screen.queryByRole('option')).toBeNull();
  });

  it('una opcion ya elegida se marca y no se duplica', () => {
    const { onSelect } = renderPicker([{ id: 'strength', level: 1 }]);
    open();

    const option = screen.getByRole('option', { name: /Strength/ });
    expect(option.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(option);

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('Escape cierra el listbox', () => {
    renderPicker();
    open();
    fireEvent.keyDown(screen.getByRole('option', { name: /Strength/ }), { key: 'Escape' });

    expect(screen.queryByRole('option')).toBeNull();
  });

  it('las flechas mueven el foco entre opciones', () => {
    renderPicker();
    open();

    const first = screen.getByRole('option', { name: /Strength/ });
    const second = screen.getByRole('option', { name: /Haste/ });
    fireEvent.keyDown(first, { key: 'ArrowDown' });

    expect(document.activeElement).toBe(second);
  });
});
