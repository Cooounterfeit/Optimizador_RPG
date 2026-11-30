import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { WeaponPicker } from './WeaponPicker';

/**
 * Armas compatibles
 * =================
 * El fallo: el selector listaba TODAS las armas de la ranura, incluidas las que
 * el personaje no puede empuñar. Se marcaba un arco para una espadachina y la
 * busqueda no lo elegia nunca (el motor descarta la pieza), asi que el
 * resultado no coincidia con lo que el jugador habia marcado.
 */

const tpl = (): GameTemplate =>
  ({
    gameId: 't',
    name: 'T',
    stats: [],
    slots: [
      { id: 'weapon', name: 'Weapon' },
      { id: 'flower', name: 'Flower' },
    ],
    sets: [],
    derived: [],
    objectives: [],
    constrainableStats: [],
    baseProfiles: [
      { id: 'archer', name: 'Archer', base: { wt_bow: 1, wt_sword: 0 } },
      { id: 'sword', name: 'Sword', base: { wt_bow: 0, wt_sword: 1 } },
    ],
  }) as unknown as GameTemplate;

const arma = (id: string, name: string, requires?: Record<string, number>): Item =>
  ({ id, name, slot: 'weapon', setId: null, stats: {}, ...(requires ? { requires } : {}) }) as Item;

const inventario = (): Item[] => [
  arma('bow1', 'AmosBow', { wt_bow: 1 }),
  arma('sw1', 'AquilaFavonia', { wt_sword: 1 }),
  arma('libre', 'DullBlade'),
  { id: 'flor', name: 'Flor', slot: 'flower', setId: null, stats: {} } as Item,
];

const render_ = (profileId: string) =>
  render(
    <WeaponPicker
      template={tpl()}
      profileId={profileId}
      slotId="weapon"
      items={inventario()}
      chosen={[]}
      onChange={vi.fn()}
    />,
  );

describe('WeaponPicker', () => {
  it('un arquero NO ve armas de espada', () => {
    render_('archer');
    expect(screen.getByText(/AmosBow/)).toBeTruthy();
    expect(screen.queryByText(/AquilaFavonia/)).toBeNull();
  });

  it('un espadachin NO ve arcos', () => {
    render_('sword');
    expect(screen.getByText(/AquilaFavonia/)).toBeTruthy();
    expect(screen.queryByText(/AmosBow/)).toBeNull();
  });

  it('una pieza sin requisitos la ve cualquiera', () => {
    // Un arma "comun" no declara tipo, asi que se ofrece siempre.
    render_('archer');
    expect(screen.getByText(/DullBlade/)).toBeTruthy();
  });

  it('no lista piezas de otra ranura', () => {
    render_('archer');
    expect(screen.queryByText(/^Flor$/)).toBeNull();
  });

  it('el contador refleja solo las compatibles', () => {
    /**
     * Antes decia "4 in use" (todas las de la ranura); ahora son las que el
     * personaje admite de verdad. Se comprueba el numero, no el texto entero.
     */
    render_('archer');
    const cabecera = screen.getByText(/in use/i).textContent ?? '';
    // arquero: Amos + Dull Blade = 2 (la flor no es arma, la espada no vale).
    expect(cabecera).toMatch(/\b2\b/);
  });

  it('sin personaje no ofrece nada en vez de ofrecer todo', () => {
    /**
     * Preferible una lista vacia a una lista de armas que no se pueden usar: el
     * jugador marcaria una y no entenderia por que no la elige la busqueda.
     */
    render_('');
    expect(screen.queryByText(/AmosBow/)).toBeNull();
    expect(screen.queryByText(/AquilaFavonia/)).toBeNull();
  });

  it('cada arma lleva su icono', () => {
    /**
     * El selector solo pintaba texto. Con cuarenta nombres seguidos no se
     * reconoce un arma de un vistazo, que es justo lo que da el icono.
     *
     * Se comprueba que hay un `<img>` por arma listada, no el contenido: la
     * carga real depende de la red.
     */
    const { container } = render(
      <WeaponPicker
        template={conAssets()}
        profileId="archer"
        slotId="weapon"
        items={inventario()}
        chosen={[]}
        onChange={vi.fn()}
      />,
    );
    // La carta no envuelve el icono en un `label` como la lista anterior: se
    // busca el `<img>` dentro de la rejilla, que es donde vive ahora.
    const imagenes = container.querySelectorAll('.grid img');
    /**
     * El fixture solo declara icono para `AmosBow`; `DullBlade` cae al
     * monograma. Se fija que el arma CON icono lo pinta (la clave del mapa es el
     * nombre, no `goodKey`: `goodKey('Amos')` daba "amos" y no existia).
     */
    expect(imagenes.length).toBe(1);
    expect(imagenes[0].getAttribute('src')).toContain('UI_EquipIcon_Bow_Amos');
  });

  it('un arma sin icono cae al monograma, no a un hueco', () => {
    // `Dull Blade` no esta en el mapa de assets: se pinta el texto, no un <img>.
    render_('archer');
    expect(screen.getByText(/DullBlade/)).toBeTruthy();
  });
});

/** Assets con icono para Amos y ninguno para Dull Blade. */
const conAssets = (): GameTemplate => {
  const base = tpl();
  return {
    ...base,
    assets: {
      sources: ['https://cdn.example/'],
      weapons: { AmosBow: 'UI_EquipIcon_Bow_Amos.png' },
    },
  } as unknown as GameTemplate;
};
