import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { ItemForm } from './ItemForm';
import { ItemHoverCard } from './ItemHoverCard';
import { ModifierPicker } from './ModifierPicker';

const modifiers = {
  kind: 'modifiers',
  labels: { singular: 'Enchantment', plural: 'Enchantments', rank: 'Level' },
  definitions: [
    { id: 'protection', name: 'Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
    { id: 'blast_protection', name: 'Blast Protection', maxRank: 4, effectsPerRank: { protection: 1 }, exclusiveGroup: 'protection' },
    { id: 'unbreaking', name: 'Unbreaking', maxRank: 3, effectsPerRank: { durability: 1 } },
  ],
  pools: { armor: ['protection', 'blast_protection', 'unbreaking'] },
  slots: { helmet: { modifierSlots: 2, pools: ['armor'] } },
};

const template = (withModifiers = true): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'test',
  name: 'Test game',
  description: '',
  stats: [
    { id: 'armor', name: 'Armor', unit: 'flat' },
    { id: 'protection', name: 'Protection', unit: 'flat' },
    { id: 'durability', name: 'Durability', unit: 'flat' },
  ],
  slots: [
    { id: 'helmet', name: 'Helmet' },
    { id: 'boots', name: 'Boots' },
  ],
  sets: [],
  derived: [],
  objectives: [{ id: 'score', name: 'Score', description: '', kind: 'linear', formula: 'armor' }],
  baseProfiles: [{ id: 'base', name: 'Base', base: { armor: 0 } }],
  constrainableStats: [],
  extensions: {
    inventory: {
      kind: 'inventory',
      catalogUrl: '/catalog.json',
      rules: {
        format: 'good',
        slots: { helmet: 'helmet', boots: 'boots' },
        stats: { armor: 'armor', protection: 'protection' },
        rarities: [1],
        artifactLevelRange: { min: 0, max: 1 },
        itemLevelRange: { min: 0, max: 1 },
      },
    },
    ...(withModifiers ? { modifiers } : {}),
  },
});

const renderForm = (onSubmit = vi.fn(async () => undefined), current = template()) =>
  render(
    <ItemForm template={current} onSubmit={onSubmit} onCancel={() => undefined} />,
  );

const chooseHelmet = () =>
  fireEvent.change(screen.getByLabelText('Slot'), { target: { value: 'helmet' } });

const nameIt = (value = 'Iron Helmet') =>
  fireEvent.change(screen.getByLabelText('Name'), { target: { value } });

describe('ItemForm · modificadores', () => {
  it('sin declaracion no muestra el selector', () => {
    renderForm(vi.fn(), template(false));
    chooseHelmet();
    expect(screen.queryByText('Enchantments')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add modifier' })).toBeNull();
  });

  it('con declaracion muestra el selector solo en una ranura que los admite', () => {
    renderForm();
    fireEvent.change(screen.getByLabelText('Slot'), { target: { value: 'boots' } });
    expect(screen.queryByText('Enchantments')).toBeNull();
  });

  it('agrega, nivela y guarda el modificador', async () => {
    const onSubmit = vi.fn(async () => undefined);
    renderForm(onSubmit);
    chooseHelmet();
    nameIt();

    fireEvent.click(screen.getByRole('button', { name: 'Add modifier' }));
    fireEvent.change(screen.getByLabelText('Level 1'), { target: { value: '3' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save item' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const item = (onSubmit.mock.calls[0] as unknown as [Item])[0];
    expect(item.modifiers).toEqual([{ id: 'protection', rank: 3 }]);
  });

  it('no permite dos modificadores del mismo grupo exclusivo al agregar', () => {
    renderForm();
    chooseHelmet();
    fireEvent.click(screen.getByRole('button', { name: 'Add modifier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add modifier' }));

    // El segundo no puede ser blast_protection (mismo grupo que protection).
    expect(screen.getByLabelText('Enchantments 2')).toHaveProperty('value', 'unbreaking');
  });

  it('respeta la capacidad de la pieza', () => {
    renderForm();
    chooseHelmet();
    fireEvent.click(screen.getByRole('button', { name: 'Add modifier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add modifier' }));
    expect(screen.queryByRole('button', { name: 'Add modifier' })).toBeNull();
  });
});

describe('ModifierPicker', () => {
  it('no se renderiza si no hay capacidad o no hay definiciones legales', () => {
    const { container } = render(
      <ModifierPicker
        pointer={modifiers as never}
        pools={['armor']}
        capacity={0}
        value={[]}
        onChange={() => undefined}
        idPrefix="t"
      />,
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('ItemHoverCard · modificadores', () => {
  it('muestra el modificador como procedencia', async () => {
    const item: Item = {
      id: 'helmet',
      slot: 'helmet',
      setId: null,
      name: 'Iron Helmet',
      stats: { armor: 2 },
      modifiers: [{ id: 'protection', rank: 3 }],
    };

    render(
      <ItemHoverCard template={template()} item={item} openDelayMs={0}>
        <span>anchor</span>
      </ItemHoverCard>,
    );

    fireEvent.mouseEnter(screen.getByText('anchor'));
    expect(await screen.findByText('Enchantments')).toBeTruthy();
    expect(screen.getByText('Protection')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });
});
