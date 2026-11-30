import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { TeamPicker } from './TeamPicker';

/**
 * El panel de equipo, renderizado
 * ===============================
 * La logica pura ya tiene sus pruebas; lo que estos casos cubren es el cableado
 * del componente: marcar y desmarcar, que el limite del equipo corte al marcar,
 * que "vestir" solo se ofrezca a quien esta en el equipo, y que elegir una pieza
 * guarde la build del aliado limpia de duplicados.
 */

const tpl = (): GameTemplate =>
  ({
    schemaVersion: '0.1',
    gameId: 't',
    name: 'T',
    description: '',
    stats: [{ id: 'atk', name: 'ATK', unit: 'flat' }],
    slots: [
      { id: 'weapon', name: 'Weapon' },
      { id: 'slot_b', name: 'B' },
    ],
    sets: [],
    derived: [],
    objectives: [],
    baseProfiles: [
      { id: 'bow', name: 'Bow', base: { wt_bow: 1 } },
      { id: 'sword', name: 'Sword', base: { wt_sword: 1 } },
      { id: 'mute', name: 'Mute', base: {} },
    ],
    constrainableStats: [],
    team: { maxSize: 2, stacking: 'max' },
    allies: [
      { profileId: 'bow', buffs: [{ id: 'a', label: 'Rain', target: 'team' }] },
      { profileId: 'sword', buffs: [{ id: 'b', label: 'Shield', target: 'others' }] },
      { profileId: 'mute', buffs: [] },
    ],
  }) as unknown as GameTemplate;

const pieza = (id: string, slot: string, extra: Partial<Item> = {}): Item =>
  ({ id, name: id, slot, stats: {}, ...extra }) as Item;

const inventario = (): Item[] => [
  pieza('arco', 'weapon', { requires: { wt_bow: 1 }, rarity: 5 }),
  pieza('espada', 'weapon', { requires: { wt_sword: 1 }, rarity: 4 }),
  pieza('piece-a', 'slot_b', { rarity: 5, level: 20 }),
  pieza('piece-b', 'slot_b', { rarity: 4, level: 16 }),
];

const montar = (
  props: Partial<Parameters<typeof TeamPicker>[0]> = {},
): { onChange: ReturnType<typeof vi.fn>; onBuild: ReturnType<typeof vi.fn> } => {
  const onChange = vi.fn();
  const onBuild = vi.fn(async () => undefined);
  render(
    <TeamPicker
      template={tpl()}
      chosen={[]}
      onChange={onChange}
      builds={{}}
      onBuild={onBuild}
      items={inventario()}
      {...props}
    />,
  );
  return { onChange, onBuild };
};

describe('TeamPicker renderizado', () => {
  it('sin aliados declarados no pinta nada', () => {
    const { container } = render(
      <TeamPicker
        template={{ ...tpl(), allies: undefined } as never}
        chosen={[]}
        onChange={vi.fn()}
        builds={{}}
        onBuild={vi.fn(async () => undefined)}
        items={[]}
      />,
    );
    expect(container.textContent).toBe('');
  });

  it('muestra un aliado por fila, con su nombre y sus buffs', () => {
    montar();
    expect(screen.getByText('Bow')).toBeTruthy();
    expect(screen.getByText('Sword')).toBeTruthy();
    expect(screen.getByText(/Rain · team/)).toBeTruthy();
    // Un aliado sin buffs lo dice en vez de quedarse en blanco.
    expect(screen.getByText('no buffs declared')).toBeTruthy();
  });

  it('marcar a un aliado lo añade al equipo', () => {
    const { onChange } = montar();
    fireEvent.click(screen.getByLabelText('Bow, on the team'));
    expect(onChange).toHaveBeenCalledWith(['bow']);
  });

  it('desmarcar lo quita', () => {
    const { onChange } = montar({ chosen: ['bow'] });
    fireEvent.click(screen.getByLabelText('Bow, on the team'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('con el equipo lleno, el resto queda deshabilitado', () => {
    // maxSize es 2 y ya hay dos: un tercero no debe poder entrar.
    montar({ chosen: ['bow', 'sword'] });
    const tercero = screen.getByLabelText('Mute, on the team') as HTMLInputElement;
    expect(tercero.disabled).toBe(true);
  });

  it('"vestir" esta deshabilitado hasta que el aliado entra en el equipo', () => {
    montar();
    const botones = screen.getAllByRole('button', { name: 'Gear' });
    expect((botones[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it('al desplegar se ofrecen las ranuras del aliado', () => {
    montar({ chosen: ['bow'] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Gear' })[0]);

    // Dos ranuras para ese aliado, cada una con su selector.
    expect(screen.getByLabelText('bow Weapon')).toBeTruthy();
    expect(screen.getByLabelText('bow B')).toBeTruthy();
    // Y el boton pasa a decir "Hide".
    expect(screen.getAllByRole('button', { name: 'Hide' }).length).toBeGreaterThan(0);
  });

  it('solo ofrece las armas que ese aliado puede empuñar', () => {
    montar({ chosen: ['bow'] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Gear' })[0]);

    const arma = screen.getByLabelText('bow Weapon') as HTMLSelectElement;
    const opciones = within(arma).getAllByRole('option').map((o) => o.textContent);
    // La espada no aparece: el arquero no la puede llevar.
    expect(opciones.some((t) => t?.includes('arco'))).toBe(true);
    expect(opciones.some((t) => t?.includes('espada'))).toBe(false);
  });

  it('elegir una pieza guarda la build del aliado', () => {
    const { onBuild } = montar({ chosen: ['bow'] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Gear' })[0]);

    fireEvent.change(screen.getByLabelText('bow Weapon'), { target: { value: 'arco' } });

    expect(onBuild).toHaveBeenCalledWith('bow', { weapon: 'arco' });
  });

  it('elegir la misma pieza en otra ranura la mueve, no la duplica', () => {
    /**
     * Un arma no puede estar en dos sitios: el equipo es un mapa ranura -> pieza.
     * Si la misma pieza estaba en otra ranura, se quita de alli.
     */
    const { onBuild } = montar({ chosen: ['bow'], builds: { bow: { slot_b: 'arco' } } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Gear' })[0]);

    fireEvent.change(screen.getByLabelText('bow Weapon'), { target: { value: 'arco' } });

    expect(onBuild).toHaveBeenCalledWith('bow', { weapon: 'arco' });
  });

  it('elegir "vacio" quita la pieza de esa ranura', () => {
    const { onBuild } = montar({ chosen: ['bow'], builds: { bow: { weapon: 'arco' } } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Gear' })[0]);

    fireEvent.change(screen.getByLabelText('bow Weapon'), { target: { value: '' } });

    expect(onBuild).toHaveBeenCalledWith('bow', {});
  });

  it('cuenta las piezas puestas de cada aliado', () => {
    montar({ chosen: ['bow'], builds: { bow: { weapon: 'arco', slot_b: 'piece-a' } } });
    expect(screen.getByText('2 pieces')).toBeTruthy();
  });

  it('con `disabled` no deja marcar ni vestir', () => {
    montar({ disabled: true, chosen: ['bow'] });
    expect((screen.getByLabelText('Bow, on the team') as HTMLInputElement).disabled).toBe(true);
    expect(
      (screen.getAllByRole('button', { name: 'Gear' })[0] as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
