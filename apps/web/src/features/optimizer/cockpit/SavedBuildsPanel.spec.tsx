import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SavedBuild } from '@zenith/data-access';

import { gameCopy } from '../../game/copy';

import { SavedBuildsPanel } from './SavedBuildsPanel';

/**
 * Builds guardadas
 * ================
 * El contrato que importa: guardar/equipar/comparar/duplicar/borrar son cinco
 * actos distintos, y una build que apunta a una pieza ya borrada lo DICE sin
 * dejar de poder equiparse. Callarlo haria que el jugador viera una build
 * distinta de la que guardo sin entender por que.
 */

const build = (id: string, extra: Partial<SavedBuild> = {}): SavedBuild =>
  ({
    id,
    name: `Build ${id}`,
    slots: { weapon: 'w1' },
    score: 1234.6,
    updatedAt: 0,
    ...extra,
  }) as SavedBuild;

const montar = (props: Partial<Parameters<typeof SavedBuildsPanel>[0]> = {}) => {
  const cb = {
    onEquip: vi.fn(),
    onRename: vi.fn(),
    onDuplicate: vi.fn(),
    onRemove: vi.fn(),
    onCompare: vi.fn(),
  };
  render(
    <SavedBuildsPanel
      builds={[build('a')]}
      ready
      error={null}
      known={new Set(['w1'])}
      comparing={[]}
      {...cb}
      {...props}
    />,
  );
  return cb;
};

describe('SavedBuildsPanel', () => {
  it('mientras carga lo dice en vez de pintar una lista vacia', () => {
    montar({ ready: false, builds: [] });
    expect(screen.getByText(gameCopy.loading)).toBeTruthy();
  });

  it('sin builds explica que esta vacio', () => {
    montar({ builds: [] });
    expect(screen.getByText(gameCopy.cockpit.saved.empty)).toBeTruthy();
  });

  it('un error del almacen se muestra como alerta', () => {
    montar({ error: 'no se pudo leer' });
    expect(screen.getByRole('alert').textContent).toBe('no se pudo leer');
  });

  it('cuenta las piezas de la build y su puntuacion redondeada', () => {
    montar({ builds: [build('a', { slots: { weapon: 'w1', head: 'h1' } })] });
    expect(screen.getByText('2 pieces')).toBeTruthy();
    // 1234.6 -> 1235
    expect(screen.getByText(/1235/)).toBeTruthy();
  });

  it('avisa de las piezas que ya no existen', () => {
    // `h1` no esta en `known`: la build apunta a algo borrado.
    montar({ builds: [build('a', { slots: { weapon: 'w1', head: 'h1' } })] });
    expect(screen.getByText(/1 missing/)).toBeTruthy();
  });

  it('equipar entrega las ranuras de ESA build', () => {
    const cb = montar();
    fireEvent.click(screen.getByRole('button', { name: gameCopy.cockpit.saved.equip }));
    expect(cb.onEquip).toHaveBeenCalledWith({ weapon: 'w1' });
  });

  it('comparar avisa con el id y refleja el estado en `aria-pressed`', () => {
    const cb = montar();
    const boton = screen.getByRole('button', { name: gameCopy.cockpit.saved.compare });
    expect(boton.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(boton);
    expect(cb.onCompare).toHaveBeenCalledWith('a');
  });

  it('una build ya marcada se pinta como comparando', () => {
    montar({ comparing: ['a'] });
    expect(
      screen.getByRole('button', { name: gameCopy.cockpit.saved.compare }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('con dos marcadas lo dice: no se comparan mas de dos', () => {
    montar({ comparing: ['a', 'b'] });
    expect(screen.getByText(gameCopy.cockpit.saved.comparing)).toBeTruthy();
  });

  it('duplicar y borrar avisan con el id de la build', () => {
    const cb = montar();
    fireEvent.click(screen.getByRole('button', { name: gameCopy.cockpit.saved.duplicate }));
    fireEvent.click(screen.getByRole('button', { name: gameCopy.cockpit.saved.remove }));
    expect(cb.onDuplicate).toHaveBeenCalledWith('a');
    expect(cb.onRemove).toHaveBeenCalledWith('a');
  });

  it('renombrar: el nombre se edita en linea y se confirma al salir', () => {
    const cb = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Build a' }));

    const campo = screen.getByLabelText(gameCopy.cockpit.saved.nameLabel) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '  Mejor build  ' } });
    fireEvent.blur(campo);

    // Se recorta el espacio: un nombre con espacios sobrantes es un nombre mal escrito.
    expect(cb.onRename).toHaveBeenCalledWith('a', 'Mejor build');
  });

  it('renombrar a vacio no cambia nada', () => {
    const cb = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Build a' }));

    const campo = screen.getByLabelText(gameCopy.cockpit.saved.nameLabel);
    fireEvent.change(campo, { target: { value: '   ' } });
    fireEvent.blur(campo);

    expect(cb.onRename).not.toHaveBeenCalled();
  });

  it('Escape cancela la edicion sin renombrar', () => {
    const cb = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Build a' }));

    const campo = screen.getByLabelText(gameCopy.cockpit.saved.nameLabel);
    fireEvent.change(campo, { target: { value: 'otro' } });
    fireEvent.keyDown(campo, { key: 'Escape' });

    expect(cb.onRename).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Build a' })).toBeTruthy();
  });

  it('Enter confirma la edicion', () => {
    const cb = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Build a' }));

    const campo = screen.getByLabelText(gameCopy.cockpit.saved.nameLabel);
    fireEvent.change(campo, { target: { value: 'nueva' } });
    fireEvent.keyDown(campo, { key: 'Enter' });

    // Enter hace blur, y el blur es el que confirma.
    fireEvent.blur(campo);
    expect(cb.onRename).toHaveBeenCalledWith('a', 'nueva');
  });

  it('con `disabled` no se puede tocar ninguna accion', () => {
    montar({ disabled: true });
    for (const nombre of [
      gameCopy.cockpit.saved.equip,
      gameCopy.cockpit.saved.compare,
      gameCopy.cockpit.saved.duplicate,
      gameCopy.cockpit.saved.remove,
    ]) {
      expect((screen.getByRole('button', { name: nombre }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole('button', { name: 'Build a' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('una build sin puntuacion no pinta el numero', () => {
    montar({ builds: [build('a', { score: undefined })] });
    expect(screen.queryByText(/·\s*\d+/)).toBeNull();
  });
});
