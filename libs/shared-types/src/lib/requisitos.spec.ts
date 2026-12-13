import { describe, expect, it } from 'vitest';

import { requisitosCumplidos, valoresDeRequisitos } from './requisitos.js';

/**
 * UN SOLO FILTRO DE REQUISITOS, Y GENERICO.
 *
 * POR QUE
 * -------
 * El motor tenia el mismo filtro escrito tres veces y cableado a dos nombres
 * (`ascension` / `constellation`): `optimizer.ts` dos veces y `hit-objectives.ts`
 * una. Un juego de rangos no podia exigir nada porque su clave no era ninguna de
 * las dos, y la tercera copia ademas leia `perfil.base.ascension` a pelo.
 *
 * Ahora `requires` es un mapa libre (`{ ascension: 2 }`, `{ rango: 3 }`, ...) y
 * este es el unico sitio que decide si se cumple: la clave se busca en el perfil
 * y, si no esta, en `ctx_<clave>` / `cond_<clave>` del contexto.
 */
describe('requisitosCumplidos', () => {
  it('una clave del perfil se compara contra su minimo', () => {
    const valores = { ascension: 6, rango: 3 };
    expect(requisitosCumplidos({ ascension: 4 }, valores)).toBe(true);
    expect(requisitosCumplidos({ ascension: 7 }, valores)).toBe(false);
    /** La forma vieja sigue siendo valida: es un mapa con una clave. */
    expect(requisitosCumplidos({ rango: 3 }, valores), 'clave propia del juego').toBe(true);
    expect(requisitosCumplidos({ rango: 4 }, valores), 'clave propia del juego').toBe(false);
  });

  it('se tienen que cumplir TODAS las claves', () => {
    const valores = { ascension: 6, rango: 0 };
    expect(requisitosCumplidos({ ascension: 6, rango: 1 }, valores)).toBe(false);
    expect(requisitosCumplidos({ ascension: 6, rango: 0 }, valores)).toBe(true);
  });

  it('sin requisitos se cumple siempre', () => {
    expect(requisitosCumplidos(undefined, {})).toBe(true);
    expect(requisitosCumplidos({}, {})).toBe(true);
  });

  /**
   * Un requisito que no es del personaje sino de la BUSQUEDA: para llevarlo hay
   * que encender un condicional o elegir un modo. El contexto ya expone esas
   * claves con prefijo, asi que el mismo filtro las encuentra.
   */
  it('lo que no esta en el perfil se busca en el contexto', () => {
    expect(requisitosCumplidos({ interruptor: 1 }, { ctx_interruptor: 1 })).toBe(true);
    expect(requisitosCumplidos({ interruptor: 1 }, { ctx_interruptor: 0 })).toBe(false);
    expect(requisitosCumplidos({ interruptor: 1 }, { cond_interruptor: 1 })).toBe(true);
    expect(requisitosCumplidos({ interruptor: 1 }, { cond_interruptor: 0 })).toBe(false);
  });

  it('una clave inexistente vale 0, no rompe', () => {
    expect(requisitosCumplidos({ fantasma: 1 }, {})).toBe(false);
    expect(requisitosCumplidos({ fantasma: 0 }, {})).toBe(true);
  });

  it('el perfil manda sobre el contexto con el mismo nombre', () => {
    expect(requisitosCumplidos({ rango: 2 }, { rango: 2, ctx_rango: 0 })).toBe(true);
  });
});

describe('valoresDeRequisitos', () => {
  it('lleva las claves del perfil y las del contexto', () => {
    const v = valoresDeRequisitos({ rango: 3 }, { contexto: { ctx_interruptor: 1 } });
    expect(v.rango).toBe(3);
    expect(v.ctx_interruptor).toBe(1);
  });

  /**
   * DOBLE LECTURA. Una plantilla guardada puede llamar `fase` a la clave de
   * ascension y seguir exigiendo con el nombre viejo (`requires.ascension`). La
   * clave declarada dice DONDE vive el dato; el nombre viejo se sigue leyendo.
   */
  it('`requires.ascension` sigue resolviendo con la clave declarada', () => {
    expect(requisitosCumplidos({ ascension: 4 }, valoresDeRequisitos({ fase: 4 }, { phaseKey: 'fase' }))).toBe(true);
    expect(requisitosCumplidos({ ascension: 5 }, valoresDeRequisitos({ fase: 4 }, { phaseKey: 'fase' }))).toBe(false);
    /** Sin declararla, `fase` no es la fase: el requisito no se cumple. */
    expect(requisitosCumplidos({ ascension: 1 }, valoresDeRequisitos({ fase: 4 }, {}))).toBe(false);
  });

  it('lo mismo con `requires.constellation` y `constellationKey`', () => {
    expect(requisitosCumplidos({ constellation: 2 }, valoresDeRequisitos({ rango: 2 }, { constellationKey: 'rango' }))).toBe(true);
    expect(requisitosCumplidos({ constellation: 3 }, valoresDeRequisitos({ rango: 2 }, { constellationKey: 'rango' }))).toBe(false);
  });
});
