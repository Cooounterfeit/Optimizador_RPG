import { render, screen } from '@testing-library/react';
import type { BuildResult, GameTemplate } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { PlotPanel } from './PlotPanel';

const template = (plots?: GameTemplate['ui']) =>
  ({
    derived: [{ id: 'erEff', name: 'Energy Recharge', formula: 'x' }],
    stats: [],
    ui: plots,
  }) as unknown as GameTemplate;

const build = (score: number, er: number) =>
  ({ score, itemIds: [], finalStats: {}, derivedStats: { erEff: er } }) as unknown as BuildResult;

describe('PlotPanel', () => {
  it('pinta un punto por build con los ejes declarados', () => {
    const { container } = render(
      <PlotPanel
        template={template({
          plots: [{ id: 'p', label: 'Score vs ER', x: 'erEff', y: 'score' }],
        })}
        builds={[build(1000, 120), build(900, 140), build(800, 160)]}
      />,
    );

    expect(screen.getByRole('img', { name: 'Score vs ER' })).toBeTruthy();
    expect(container.querySelectorAll('circle')).toHaveLength(3);
  });

  it('sin plots declarados no pinta nada', () => {
    const { container } = render(<PlotPanel template={template(undefined)} builds={[build(1, 1)]} />);
    expect(container.firstChild).toBeNull();
  });

  it('sin builds no pinta nada', () => {
    const { container } = render(
      <PlotPanel
        template={template({ plots: [{ id: 'p', label: 'X', x: 'erEff', y: 'score' }] })}
        builds={[]}
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});
