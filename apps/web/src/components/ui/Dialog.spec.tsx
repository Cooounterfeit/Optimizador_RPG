import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { Dialog } from './Dialog';
import { ItemCard } from '../../features/inventory/ItemCard';

/**
 * La trampa de foco del dialogo.
 *
 * Sin ella, Tab sale al contenido de atras: quien navega con teclado queda
 * detras de un modal que dice ser modal, y al cerrar el foco vuelve desde un
 * sitio que no era el de origen. Es justo el hueco que el plan anticipaba.
 */
describe('Dialog: trampa de foco', () => {
  const Abrible = () => {
    const [abierto, setAbierto] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setAbierto(true)}>
          abrir
        </button>
        {abierto ? (
          <Dialog titleId="t" onClose={() => setAbierto(false)}>
            <h2 id="t">Titulo</h2>
            <button type="button">primero</button>
            <button type="button">ultimo</button>
          </Dialog>
        ) : null}
      </>
    );
  };

  it('el foco entra al abrir y vuelve al origen al cerrar', () => {
    render(<Abrible />);
    const dialogo = screen.getByRole('dialog');
    expect(dialogo.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('Tab en el ultimo control vuelve al primero', () => {
    render(<Abrible />);
    const botones = screen.getAllByRole('button').filter((b) => b.textContent !== 'abrir');
    const primero = botones[0];
    const ultimo = botones[botones.length - 1];

    ultimo.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(primero);
  });

  it('Shift+Tab en el primero va al ultimo', () => {
    render(<Abrible />);
    const botones = screen.getAllByRole('button').filter((b) => b.textContent !== 'abrir');
    const primero = botones[0];
    const ultimo = botones[botones.length - 1];

    primero.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(ultimo);
  });
});

const template = {
  slots: [{ id: 'flower', name: 'Flower' }],
  stats: [
    { id: 'hp', name: 'HP' },
    { id: 'critRate_', name: 'CRIT Rate', unit: 'percent' },
  ],
  sets: [{ id: 'glad', name: "Gladiator's Finale", tiers: [] }],
  assets: {},
} as unknown as GameTemplate;

const pieza: Item = {
  id: 'i1',
  slot: 'flower',
  setId: 'glad',
  name: 'Flower',
  rarity: 5,
  level: 20,
  stats: { hp: 4780, critRate_: 10.5 },
};

describe('ItemCard', () => {
  it('muestra set, nivel, rareza y los dos stats con mas peso', () => {
    render(<ItemCard template={template} item={pieza} />);
    expect(screen.getByText(/Gladiator's Finale · Lv\. 20 · 5★/)).toBeTruthy();
    expect(screen.getByText('HP')).toBeTruthy();
    expect(screen.getByText('4,780')).toBeTruthy();
    expect(screen.getByText('10.5%')).toBeTruthy();
  });

  it('es un boton y avisa si esta elegida cuando se puede pulsar', () => {
    render(<ItemCard template={template} item={pieza} selected onClick={() => undefined} />);
    const boton = screen.getByRole('button');
    expect(boton.getAttribute('aria-pressed')).toBe('true');
  });

  it('sin onClick es contenido, no un boton sin accion', () => {
    render(<ItemCard template={template} item={pieza} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
