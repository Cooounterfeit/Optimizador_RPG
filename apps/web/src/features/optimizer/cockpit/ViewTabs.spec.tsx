import { fireEvent, render, screen } from '@testing-library/react';
import type { GameTemplate } from '@zenith/shared-types';
import { describe, expect, it, vi } from 'vitest';

import { ViewTabs, activeViewOf, applyView, groupViews } from './ViewTabs';

const plantilla = {
  ui: {
    views: [
      { id: 'no-crit', group: 'crit', label: 'Non-CRIT', context: { crit_mode: 0 } },
      { id: 'crit', group: 'crit', label: 'CRIT', context: { crit_mode: 1 } },
      { id: 'no-reaction', group: 'reaction', label: 'No reaction', context: { reaction_type: 0 } },
      { id: 'amplify', group: 'reaction', label: 'Amplify', context: { reaction_type: 1 } },
    ],
  },
  context: {
    values: {
      crit_mode: { default: 1 },
      reaction_type: { default: 1 },
    },
  },
} as unknown as GameTemplate;

describe('ViewTabs', () => {
  it('pinta las vistas declaradas y marca la activa segun los defaults', () => {
    render(<ViewTabs template={plantilla} value={{}} onChange={vi.fn()} />);

    const crit = screen.getByRole('button', { name: 'CRIT' });
    const noCrit = screen.getByRole('button', { name: 'Non-CRIT' });
    expect(crit.getAttribute('aria-pressed')).toBe('true');
    expect(noCrit.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Amplify' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('al pulsar una vista escribe su contexto sin tocar valores ajenos', () => {
    const onChange = vi.fn();
    render(
      <ViewTabs template={plantilla} value={{ enemy_level: 100 }} onChange={onChange} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Non-CRIT' }));
    expect(onChange).toHaveBeenCalledWith({ enemy_level: 100, crit_mode: 0 });
  });

  it('no pinta nada si la plantilla no declara vistas', () => {
    const sinUi = { context: { values: {} } } as unknown as GameTemplate;
    const { container } = render(<ViewTabs template={sinUi} value={{}} onChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('groupViews agrupa por group y applyView reemplaza solo las claves del grupo', () => {
    const groups = groupViews(plantilla.ui?.views ?? []);
    expect(groups.map((g) => g.group)).toEqual(['crit', 'reaction']);

    const next = applyView(groups[0].views, groups[0].views[0], {
      crit_mode: 1,
      reaction_type: 1,
      enemy_level: 100,
    });
    expect(next).toEqual({ crit_mode: 0, reaction_type: 1, enemy_level: 100 });
  });

  it('activeViewOf no autoselecciona una vista sin contexto', () => {
    expect(activeViewOf([{ id: 'x', label: 'X' }], { crit_mode: 1 })).toBeUndefined();
  });
});
