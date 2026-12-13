import { describe, expect, it } from 'vitest';

import { hidratarPerfiles } from './hidratar.js';

/**
 * Rellenar los `base` desde el dataset.
 *
 * El riesgo que fija este test es concreto: si la plantilla deja de llevar los
 * numeros y la hidratacion no los pone, `teamContext` lanza
 * `Cannot convert undefined or null to object` y el equipo deja de aportar.
 */

const dataset = (entries: unknown[]) => ({ count: entries.length, entries });

type PerfilDePrueba = {
  id: string;
  name: string;
  assetKey?: string;
  base?: Record<string, number>;
};

const plantilla = (): { gameId: string; baseProfiles: PerfilDePrueba[] } => ({
  gameId: 'prueba',
  baseProfiles: [
    { id: 'Furina', name: 'Furina · Sword', assetKey: 'Furina' },
    { id: 'HuTao', name: 'Hu Tao · Polearm', assetKey: 'HuTao' },
    { id: 'Traveler', name: 'Traveler · Sword', assetKey: 'Traveler' },
  ],
});

describe('hidratarPerfiles', () => {
  it('rellena los base de los perfiles que emparejan por nombre', () => {
    const { template, report } = hidratarPerfiles(
      plantilla(),
      dataset([
        { id: 10000089, name: 'Furina', base: { hp: 1191.65, atk: 18.9924 } },
        { id: 10000046, name: 'Hu Tao', base: { hp: 1210.7164, atk: 8.2859 } },
      ]),
    );

    expect(report.hidratados).toBe(2);
    expect(template.baseProfiles[0].base).toEqual({ hp: 1191.65, atk: 18.9924 });
    /** El id de la plantilla pierde el espacio: `HuTao` vs "Hu Tao". */
    expect(template.baseProfiles[1].base?.hp).toBe(1210.7164);
  });

  it('no muta la plantilla original', () => {
    const original = plantilla();
    hidratarPerfiles(original, dataset([{ name: 'Furina', base: { hp: 1 } }]));
    expect(original.baseProfiles[0].base).toBeUndefined();
  });

  it('deja intactos los perfiles que no estan en el dataset', () => {
    const { template, report } = hidratarPerfiles(
      plantilla(),
      dataset([{ name: 'Furina', base: { hp: 1191.65 } }]),
    );
    expect(template.baseProfiles[1].base).toBeUndefined();
    expect(report.sinDatos).toEqual(['HuTao', 'Traveler']);
  });

  /**
   * Si el dataset no llega, la plantilla conserva lo que traiga. Es lo que
   * permite "tolerar y avisar": el juego sigue con lo que hubiera, no revienta.
   */
  it('sin contenido no toca nada y lo reporta', () => {
    const { template, report } = hidratarPerfiles(plantilla(), null);
    expect(template.baseProfiles[0].base).toBeUndefined();
    expect(report.hidratados).toBe(0);
    expect(report.sinDatos).toHaveLength(3);
  });

  it('no borra un base que ya traia la plantilla', () => {
    const conBase = {
      gameId: 'x',
      baseProfiles: [{ id: 'Furina', name: 'Furina', base: { hp: 1, extra: 7 } }],
    };
    const { template } = hidratarPerfiles(conBase, dataset([{ name: 'Furina', base: { hp: 1191.65 } }]));
    /** Lo del dataset manda en las claves que trae; el resto se conserva. */
    expect(template.baseProfiles[0].base).toEqual({ hp: 1191.65, extra: 7 });
  });

  /**
   * Cuando el perfil declara variante en el id, se elige ESA entrada.
   *
   * Sin esto, las 14 variantes del Viajero emparejaban por nombre y se tomaba la
   * primera: un Viajero Dendro se hidrataba con los flags del Pyro.
   */
  it('un perfil con sufijo elige la variante que coincide', () => {
    const { template, report } = hidratarPerfiles(
      {
        gameId: 'prueba',
        baseProfiles: [
          { id: 'Traveler-dendro', name: 'Traveler · Dendro', assetKey: 'Traveler' },
          { id: 'Traveler-pyro', name: 'Traveler · Pyro', assetKey: 'Traveler' },
        ] as PerfilDePrueba[],
      },
      dataset([
        { id: '10000005-pyro', name: 'Traveler', base: { sel_pyro: 1, sel_dendro: 0 } },
        { id: '10000005-dendro', name: 'Traveler', base: { sel_pyro: 0, sel_dendro: 1 } },
      ]),
    );

    expect(template.baseProfiles[0].base).toEqual({ sel_pyro: 0, sel_dendro: 1 });
    expect(template.baseProfiles[1].base).toEqual({ sel_pyro: 1, sel_dendro: 0 });
    /** Las dos formas base comparten stats: sigue siendo ambiguo, pero igual. */
    expect(report.ambiguos.every((a) => a.basesIguales)).toBe(true);
  });

  it('sin sufijo en el perfil se queda con el primero, como antes', () => {
    const { template } = hidratarPerfiles(
      { gameId: 'prueba', baseProfiles: [{ id: 'Traveler', name: 'Traveler' }] as PerfilDePrueba[] },
      dataset([
        { id: '10000005-pyro', name: 'Traveler', base: { sel_pyro: 1 } },
        { id: '10000005-dendro', name: 'Traveler', base: { sel_dendro: 1 } },
      ]),
    );
    expect(template.baseProfiles[0].base).toEqual({ sel_pyro: 1 });
  });

  it('con varios candidatos iguales, hidrata y lo reporta como ambiguo pero igual', () => {
    const { template, report } = hidratarPerfiles(
      plantilla(),
      dataset([
        { id: '10000005-pyro', name: 'Traveler', base: { hp: 911.791, atk: 17.808 } },
        { id: '10000005-hydro', name: 'Traveler', base: { hp: 911.791, atk: 17.808 } },
        { id: '10000005-anemo', name: 'Traveler', base: { hp: 911.791, atk: 17.808 } },
      ]),
    );
    const traveler = template.baseProfiles[2];
    expect(traveler.base?.hp).toBe(911.791);
    expect(report.ambiguos).toEqual([{ perfil: 'Traveler', candidatos: 3, basesIguales: true }]);
  });

  it('si los candidatos difieren, lo reporta como NO iguales', () => {
    const { report } = hidratarPerfiles(
      plantilla(),
      dataset([
        { id: 'a', name: 'Traveler', base: { hp: 100 } },
        { id: 'b', name: 'Traveler', base: { hp: 200 } },
      ]),
    );
    expect(report.ambiguos[0]?.basesIguales).toBe(false);
  });

  /**
   * EL NIVEL DEL JUGADOR NO TIENE NOMBRE FIJO: LO DECLARA LA PLANTILLA.
   *
   * `DEL_JUGADOR` era una lista constante con `'level'` dentro. Una plantilla
   * que llama `nivel` a esa clave guardaba el nivel del jugador (90) y el
   * catalogo (nivel 1, ascension 0) lo pisaba, porque el nombre del jugador no
   * estaba en la lista de exclusiones. El sintoma es un personaje de nivel 90
   * con las estadisticas de nivel 1, sin ningun error.
   */
  it('no pisa el nivel del jugador cuando la plantilla lo llama `nivel`', () => {
    const { template } = hidratarPerfiles(
      {
        gameId: 'prueba',
        leveling: { levelKey: 'nivel' },
        baseProfiles: [{ id: 'Furina', name: 'Furina', base: { nivel: 90, hp: 10 } }],
      },
      dataset([{ name: 'Furina', base: { nivel: 1, hp: 1191.65 } }]),
    );
    /** El nivel es del jugador (90); el resto sale del catalogo. */
    expect(template.baseProfiles[0].base).toEqual({ nivel: 90, hp: 1191.65 });
  });

  it('sin `leveling` la clave del jugador sigue siendo `level`', () => {
    const { template } = hidratarPerfiles(
      {
        gameId: 'prueba',
        baseProfiles: [{ id: 'Furina', name: 'Furina', base: { level: 80, hp: 10 } }],
      },
      dataset([{ name: 'Furina', base: { level: 1, hp: 1191.65 } }]),
    );
    expect(template.baseProfiles[0].base).toEqual({ level: 80, hp: 1191.65 });
  });

  it('la ascension declarada con otro nombre tampoco se pisa', () => {
    const { template } = hidratarPerfiles(
      {
        gameId: 'prueba',
        leveling: { levelKey: 'nivel', ascensionKey: 'fase' },
        baseProfiles: [{ id: 'Furina', name: 'Furina', base: { nivel: 80, fase: 6 } }],
      },
      dataset([{ name: 'Furina', base: { nivel: 1, fase: 0, hp: 1191.65 } }]),
    );
    expect(template.baseProfiles[0].base).toEqual({ nivel: 80, fase: 6, hp: 1191.65 });
  });

  it('ignora valores de base que no son numeros', () => {
    const { template } = hidratarPerfiles(
      plantilla(),
      dataset([{ name: 'Furina', base: { hp: 1191.65, curve_hp: 'GROW_CURVE_HP_S5' } }]),
    );
    /** `curve_hp` es el NOMBRE de la curva, no un stat: no entra en `base`. */
    expect(template.baseProfiles[0].base).toEqual({ hp: 1191.65 });
  });

  /**
   * EL NIVEL DE TALENTO TAMBIEN ES DEL JUGADOR, Y SU CLAVE LA DECLARA LA PLANTILLA.
   *
   * Los tres nombres (`talent_auto`, `talent_skill`, `talent_burst`) eran literales
   * de `hidratar.ts`. Una plantilla que llame de otra forma a esos niveles veia el
   * valor del catalogo (siempre el minimo) pisar el de la ficha, sin ningun error.
   */
  it('respeta el nivel de talento con las claves que declara la plantilla', () => {
    const { template } = hidratarPerfiles(
      {
        gameId: 'prueba',
        talentVars: { talentLevelKeys: ['nivel_arma'] },
        baseProfiles: [{ id: 'Furina', name: 'Furina', base: { nivel_arma: 9, hp: 10 } }],
      },
      dataset([{ name: 'Furina', base: { nivel_arma: 1, hp: 1191.65 } }]),
    );
    expect(template.baseProfiles[0].base).toEqual({ nivel_arma: 9, hp: 1191.65 });
  });

  /** Sin declararlas, los tres nombres de siempre siguen siendo del jugador. */
  it('sin declarar claves, los talentos de siempre siguen siendo del jugador', () => {
    const { template } = hidratarPerfiles(
      {
        gameId: 'prueba',
        baseProfiles: [{ id: 'Furina', name: 'Furina', base: { talent_auto: 8, hp: 10 } }],
      },
      dataset([{ name: 'Furina', base: { talent_auto: 1, hp: 1191.65 } }]),
    );
    expect(template.baseProfiles[0].base).toEqual({ talent_auto: 8, hp: 1191.65 });
  });
});
