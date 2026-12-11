import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { EffectSelection, GameTemplate } from '@zenith/shared-types';

import { gameCopy } from '../game/copy';
import { EffectsPanel } from './EffectsPanel';

const effectsExtension = {
  kind: 'effects',
  labels: { singular: 'Potion', plural: 'Potions', level: 'Amplifier' },
  definitions: [
    {
      id: 'strength',
      name: 'Strength',
      maxLevel: 2,
      exclusiveGroup: 'melee',
      perLevel: [{ stat: 'power', perLevel: 3 }],
    },
    {
      id: 'weakness',
      name: 'Weakness',
      maxLevel: 2,
      exclusiveGroup: 'melee',
      perLevel: [{ stat: 'power', perLevel: -2 }],
    },
    {
      id: 'haste',
      name: 'Haste',
      maxLevel: 2,
      exclusiveGroup: 'melee',
      perLevel: [{ stat: 'power', perLevel: 1 }],
    },
    {
      id: 'speed',
      name: 'Speed',
      maxLevel: 1,
      immunityFrom: ['slowness'],
      perLevel: [],
    },
    {
      id: 'slowness',
      name: 'Slowness',
      maxLevel: 2,
      perLevel: [{ stat: 'power', perLevel: -5 }],
    },
  ],
};

const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test',
  description: '',
  stats: [{ id: 'power', name: 'Power', unit: 'flat' }],
  slots: [{ id: 'weapon', name: 'Weapon' }],
  sets: [],
  derived: [],
  objectives: [{ id: 'o', name: 'O', description: '', kind: 'linear', formula: 'power' }],
  baseProfiles: [{ id: 'p', name: 'P', base: {} }],
  constrainableStats: [],
  extensions: { effects: effectsExtension },
});

const renderPanel = (selection: EffectSelection[]) => {
  const onChange = vi.fn();
  const view = render(
    <EffectsPanel template={plantilla()} selection={selection} onChange={onChange} />,
  );
  return { onChange, ...view };
};

const openPicker = () => {
  fireEvent.click(screen.getByRole('button', { name: gameCopy.effects.choose }));
};

describe('EffectsPanel', () => {
  it('sin extensions.effects no pinta nada', () => {
    const sin = { ...plantilla(), extensions: {} };
    const { container } = render(
      <EffectsPanel template={sin} selection={[]} onChange={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('el dropdown solo lista efectos con perLevel', () => {
    renderPanel([]);
    openPicker();

    expect(screen.getByRole('option', { name: /Strength/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /Slowness/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Speed/ })).toBeNull();
  });

  it('elegir un efecto lo agrega con nivel 1', () => {
    const { onChange } = renderPanel([]);
    openPicker();
    fireEvent.click(screen.getByRole('option', { name: /Strength/ }));

    expect(onChange).toHaveBeenCalledWith([{ id: 'strength', level: 1 }]);
  });

  it('quitar una tarjeta no cambia el nivel de las demas', () => {
    const { onChange } = renderPanel([
      { id: 'strength', level: 2 },
      { id: 'slowness', level: 1 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Slowness' }));

    expect(onChange).toHaveBeenCalledWith([{ id: 'strength', level: 2 }]);
  });

  it('cambiar el nivel usa el maximo declarado', () => {
    const { onChange } = renderPanel([{ id: 'strength', level: 1 }]);

    fireEvent.change(screen.getByLabelText('Amplifier Strength'), { target: { value: '2' } });

    expect(onChange).toHaveBeenCalledWith([{ id: 'strength', level: 2 }]);
  });

  it('un efecto binario no muestra selector de nivel', () => {
    renderPanel([{ id: 'speed', level: 1 }]);

    expect(screen.queryByLabelText('Amplifier Speed')).toBeNull();
    expect(screen.getByText(gameCopy.effects.noModeled)).toBeTruthy();
  });

  it('activar otro del grupo exclusivo reemplaza al anterior', () => {
    const { onChange } = renderPanel([{ id: 'weakness', level: 2 }]);
    openPicker();
    fireEvent.click(screen.getByRole('option', { name: /Haste/ }));

    expect(onChange).toHaveBeenCalledWith([{ id: 'haste', level: 1 }]);
  });

  it('un efecto anulado por otro activo se avisa, no se esconde', () => {
    renderPanel([
      { id: 'speed', level: 1 },
      { id: 'slowness', level: 1 },
    ]);

    expect(screen.getByText(gameCopy.effects.ignored('Speed'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Slowness' })).toBeTruthy();
  });

  it('sin el que anula, el aviso desaparece', () => {
    renderPanel([{ id: 'slowness', level: 1 }]);

    expect(screen.queryByText(/Ignored while/)).toBeNull();
  });

  it('una seleccion vieja sin perLevel se muestra y se puede quitar', () => {
    const { onChange } = renderPanel([{ id: 'speed', level: 1 }]);

    expect(screen.getByText(gameCopy.effects.noModeled)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Speed' }));

    expect(onChange).toHaveBeenCalledWith([]);
  });
});
