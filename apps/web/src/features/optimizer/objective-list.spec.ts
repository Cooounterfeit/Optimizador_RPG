import type { GameTemplate, ObjectiveDef } from '@zenith/shared-types';
import { describe, expect, it } from 'vitest';

import { objectivesFor, resolveObjective } from './objective-list';

const objetivo = (id: string, perfiles?: string[]): ObjectiveDef => ({
  id,
  name: id,
  description: '',
  kind: 'linear',
  formula: 'atk',
  ...(perfiles ? { scope: { profiles: perfiles } } : {}),
});

const plantilla = (objectives: ObjectiveDef[]): Pick<GameTemplate, 'objectives'> => ({ objectives });

describe('objectivesFor', () => {
  it('sin scope el objetivo es global y lo ve cualquiera', () => {
    const t = plantilla([objetivo('global')]);
    expect(objectivesFor(t, 'furina').map((o) => o.id)).toEqual(['global']);
    expect(objectivesFor(t, undefined).map((o) => o.id)).toEqual(['global']);
  });

  it('un objetivo con scope solo aparece para sus perfiles', () => {
    const t = plantilla([objetivo('global'), objetivo('furina-only', ['furina'])]);
    expect(objectivesFor(t, 'furina').map((o) => o.id)).toEqual(['global', 'furina-only']);
    expect(objectivesFor(t, 'bennett').map((o) => o.id)).toEqual(['global']);
  });

  it('sin perfil elegido, los objetivos con scope no se ofrecen', () => {
    const t = plantilla([objetivo('global'), objetivo('furina-only', ['furina'])]);
    expect(objectivesFor(t, undefined).map((o) => o.id)).toEqual(['global']);
  });

  /**
   * Una lista vacia es un objetivo mal declarado: esta limitado pero no dice a
   * quien. Tratarlo como "para todos" seria lo comodo y justo lo contrario de
   * lo que el autor escribio.
   */
  it('un scope con lista vacia no se ofrece a nadie', () => {
    const t = plantilla([objetivo('global'), objetivo('roto', [])]);
    expect(objectivesFor(t, 'furina').map((o) => o.id)).toEqual(['global']);
  });

  it('si el filtro deja la lista vacia, se usa la plantilla entera', () => {
    // Un unico objetivo, limitado a otro perfil: sin esto la pantalla se
    // quedaria sin ningun objetivo que calcular.
    const t = plantilla([objetivo('furina-only', ['furina'])]);
    expect(objectivesFor(t, 'bennett').map((o) => o.id)).toEqual(['furina-only']);
  });
});

describe('resolveObjective', () => {
  const t = plantilla([objetivo('global'), objetivo('furina-only', ['furina'])]);

  it('respeta el objetivo elegido si sigue disponible', () => {
    expect(resolveObjective(t, 'furina', 'furina-only')?.id).toBe('furina-only');
  });

  it('si dejo de estar disponible, cae al primero de la lista filtrada', () => {
    // Cambiar de personaje no debe dejar un objetivo que la pantalla no muestra.
    expect(resolveObjective(t, 'bennett', 'furina-only')?.id).toBe('global');
  });

  it('sin eleccion devuelve el primero', () => {
    expect(resolveObjective(t, 'furina', '')?.id).toBe('global');
  });

  it('sin objetivos devuelve undefined', () => {
    expect(resolveObjective(plantilla([]), 'furina', '')).toBeUndefined();
  });
});
