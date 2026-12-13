import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { BaseProfile, GameTemplate } from '@zenith/shared-types';

import { CharacterPanel } from './CharacterPanel';

const template = {
  stats: [
    { id: 'atk', name: 'ATK', unit: 'flat' },
    { id: 'hp', name: 'HP', unit: 'flat' },
  ],
  baseProfiles: [{ id: 'nova', name: 'Nova', base: { nivel: 1, atk: 10, hp: 100 } }],
  leveling: {
    levelKey: 'nivel',
    min: 1,
    max: 10,
    growth: { atk: '10', hp: '100' },
  },
} as unknown as GameTemplate;

const profile = {
  id: 'nova',
  name: 'Nova',
  base: { nivel: 1, atk: 10, hp: 100 },
} as unknown as BaseProfile;

const rows = () => screen.getAllByRole('term').map((row) => row.textContent);
const levelInput = () => screen.getByLabelText('Character level') as HTMLInputElement;

describe('CharacterPanel', () => {
  it('lista la base en el orden de la plantilla', () => {
    render(<CharacterPanel template={template} profile={profile} />);

    expect(rows()).toEqual(['ATK', 'HP']);
  });

  it('fija el nivel escrito al salir del campo y guarda la base derivada', async () => {
    const onSaveBase = vi.fn(async () => undefined);
    render(<CharacterPanel template={template} profile={profile} onSaveBase={onSaveBase} />);

    expect(levelInput().type).toBe('text');
    expect(levelInput().inputMode).toBe('numeric');
    expect(levelInput().value).toBe('1');

    fireEvent.change(levelInput(), { target: { value: '3' } });
    expect(onSaveBase).not.toHaveBeenCalled();

    fireEvent.blur(levelInput());

    await waitFor(() =>
      expect(onSaveBase).toHaveBeenCalledWith(expect.objectContaining({ nivel: 3, atk: 30, hp: 300 })),
    );
  });

  it('permite bajar el nivel de un perfil que ya subió', async () => {
    const onSaveBase = vi.fn(async () => undefined);
    const high = { ...profile, base: { nivel: 9, atk: 90, hp: 900 } } as BaseProfile;
    render(<CharacterPanel template={template} profile={high} onSaveBase={onSaveBase} />);

    fireEvent.change(levelInput(), { target: { value: '2' } });
    fireEvent.blur(levelInput());

    await waitFor(() =>
      expect(onSaveBase).toHaveBeenCalledWith(expect.objectContaining({ nivel: 2, atk: 20, hp: 200 })),
    );
  });

  it('recorta el nivel al rango de la escala', async () => {
    const onSaveBase = vi.fn(async () => undefined);
    render(<CharacterPanel template={template} profile={profile} onSaveBase={onSaveBase} />);

    fireEvent.change(levelInput(), { target: { value: '99' } });
    fireEvent.blur(levelInput());

    await waitFor(() =>
      expect(onSaveBase).toHaveBeenCalledWith(expect.objectContaining({ nivel: 10 })),
    );
    expect(levelInput().value).toBe('10');
  });

  it('explica cuando el juego no define niveles', () => {
    const sinNiveles = { stats: template.stats } as unknown as GameTemplate;
    render(<CharacterPanel template={sinNiveles} profile={profile} onSaveBase={vi.fn()} />);

    expect(screen.getByText(/Levels are not available/)).toBeTruthy();
    expect(levelInput().disabled).toBe(true);
  });

  it('muestra un mensaje si el perfil no tiene stats', () => {
    const sinStats = { ...profile, base: { nivel: 1 } } as BaseProfile;
    render(<CharacterPanel template={template} profile={sinStats} />);

    expect(screen.getByText(/This game has no stats/)).toBeTruthy();
  });

  it('cambia de personaje desde el retrato', () => {
    const onChangeCharacter = vi.fn();
    render(
      <CharacterPanel
        template={template}
        profile={profile}
        onChangeCharacter={onChangeCharacter}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));

    expect(onChangeCharacter).toHaveBeenCalledTimes(1);
  });

  /**
   * AJUSTES DEL PERSONAJE: QUE CLAVES Y CON QUE TOPE LO DICE LA PLANTILLA
   * ---------------------------------------------------------------------
   * Antes estaban cableados (`constellation` 0..6 y los tres `talent_*` 0..15),
   * que es el vocabulario y la escala de un juego. Ahora salen de las
   * `declaradas` (rangos), del contexto de nivel de talento (topes) y de
   * `context.values[].from.profileKey` (claves que la plantilla resuelve desde
   * el perfil).
   */
  const conRangos = {
    ...template,
    declaradas: {
      nova: [
        { id: 'c1', name: 'First', requires: { constellation: 6 }, effects: [{ kind: 'stat', statId: 'atk', value: 1 }] },
      ],
    },
  } as unknown as GameTemplate;

  const perfilConRango = {
    ...profile,
    base: { nivel: 1, atk: 10, hp: 100, constellation: 3 },
  } as unknown as BaseProfile;

  it('ofrece el rango con el tope que declaran las declaradas', () => {
    const onSaveBase = vi.fn(async () => undefined);
    render(<CharacterPanel template={conRangos} profile={perfilConRango} onSaveBase={onSaveBase} />);

    const select = screen.getByLabelText('Constellation') as HTMLSelectElement;
    expect(select.value).toBe('3');
    // 0..6: el tope lo pone la plantilla, no un 6 escrito en el panel.
    expect(select.options).toHaveLength(7);

    fireEvent.change(select, { target: { value: '5' } });
    expect(onSaveBase).toHaveBeenCalledWith(expect.objectContaining({ constellation: 5 }));
  });

  /** Sin ninguna clave declarada el bloque no aparece: no hay "ajustes" vacios. */
  it('sin claves declaradas no pinta el bloque de ajustes', () => {
    render(<CharacterPanel template={template} profile={perfilConRango} onSaveBase={vi.fn()} />);

    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
  });

  it('los niveles de talento usan el tope del contexto que los lleva', () => {
    const conTalentos = {
      ...template,
      talentVars: {
        dataset: 'talents',
        levelContext: 'talent_level',
        abilities: ['burst'],
        prefix: 't',
      },
      context: {
        values: { talent_level: { label: 'Talent level', default: 10, min: 0, max: 15 } },
        conditionals: {},
      },
    } as unknown as GameTemplate;
    const perfil = {
      ...profile,
      base: { nivel: 1, atk: 10, hp: 100, talent_auto: 8 },
    } as unknown as BaseProfile;

    render(<CharacterPanel template={conTalentos} profile={perfil} onSaveBase={vi.fn()} />);

    const select = screen.getByLabelText('Normal attack') as HTMLSelectElement;
    expect(select.value).toBe('8');
    expect(select.options).toHaveLength(16);
  });

  /** Un valor guardado fuera de escala se ve igual en vez de dejar el select vacio. */
  it('el tope nunca queda por debajo del valor guardado', () => {
    const perfilFuera = {
      ...profile,
      base: { nivel: 1, atk: 10, hp: 100, constellation: 9 },
    } as unknown as BaseProfile;

    render(<CharacterPanel template={conRangos} profile={perfilFuera} onSaveBase={vi.fn()} />);

    const select = screen.getByLabelText('Constellation') as HTMLSelectElement;
    expect(select.value).toBe('9');
    expect(select.options[select.options.length - 1].value).toBe('9');
  });
});
