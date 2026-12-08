/**
 * EL TOPE DEL BONO TIENE QUE RECORTAR DE VERDAD.
 *
 * La A2 de Alhaitham da 0,1 % por punto de EM con un máximo de 100 %. Eso significa:
 *
 *   EM  400  ->  40 %   (por debajo del tope)
 *   EM  999  ->  99,9 % (justo debajo)
 *   EM 1000  -> 100 %   (toca el tope)
 *   EM 2000  -> 100 %   (SE QUEDA, no sube a 200 %)
 *
 * Sin el `min(...)` la formula daria 200 % y el error seria enorme justo en las builds de
 * EM alto, que son las que llevan a Alhaitham.
 *
 * Se mide por `evaluar` con la plantilla real: no se recalcula la formula a mano.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { bonosDeDanoDe, hidratarPerfiles, talentContextValues, talentVarsOf } from '@zenith/datasets';

import { hitObjectivesOf } from './hit-objectives';
import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const cruda = leer(rutaPlantillaDeReferencia()).template;
const talentos = leer(`${rutaDatosDelJuego()}/talents.json`);
const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);

/** El primer golpe de proyeccion evaluado con un EM dado, con el equipo vacio. */
function proyeccionConEm(em: number): number {
  const { template } = hidratarPerfiles(cruda, personajes);
  const perfil = template.baseProfiles.find((p: { id: string }) => p.id === 'Alhaitham');
  if (!perfil) throw new Error('sin perfil de Alhaitham');

  /**
   * El EM va en `eleMas`, que es lo que aportan las piezas y los bonos.
   *
   * OJO CON `base_eleMas`: `emTotal = base_eleMas + eleMas`, pero `base_eleMas` NO existe en
   * ningun perfil (0 de 131) ni en el dataset (0 de 138). Se midio y esta en
   * `docs/emTotal-campo-inexistente.md`. Poniendo el EM de prueba en `base_eleMas` el total
   * sale 0, el bono sale 0 y la prueba compara ceros: pasaria sin medir nada.
   */
  const base = { ...perfil.base, ascension: 4, constellation: 0, eleMas: em, level: 90 };
  const conFicha = {
    ...template,
    baseProfiles: template.baseProfiles.map((p: { id: string }) => (p.id === perfil.id ? { ...p, base } : p)),
  };

  const vars = talentVarsOf(talentos, 'Alhaitham', conFicha.talentVars, {
    perfilId: perfil.id,
    scaling: conFicha.statScaling,
    base,
    alwaysElemental: conFicha.alwaysElemental,
  });

  /** Los bonos se sacan del propio `declaradas`, no de una copia escrita en el test. */
  const declarada = conFicha.declaradas?.Alhaitham?.[0];
  const efecto = declarada?.effects?.find((e: { kind?: string }) => e.kind === 'dmgBonus');
  if (!efecto) throw new Error('no hay efecto dmgBonus declarado en Alhaitham');

  /**
   * El bono se genera con `bonosDeDanoDe`, la MISMA funcion que usa la app. Reconstruirlo a
   * mano es lo que hacia que la prueba no midiera el `min`: se escribia la formula sin tope
   * y el test pasaba con los dos EM dando el doble.
   */
  const bonos = bonosDeDanoDe(declarada);

  const objetivos = hitObjectivesOf(vars, perfil.id, [], bonos);
  const proj = objetivos.find((o) => /Projection/.test(o.name));
  if (!proj) throw new Error('sin golpe de proyeccion');

  /**
   * El multiplicador del golpe, indexado por la RUTA que espera el motor
   * (`skill.1-Mirror Projection Attack DMG (1/2)`).
   *
   * Sin esto `ctx_t_skill_param4` vale 0 por su `default`, el golpe sale 0 y la prueba
   * pasaria sin medir nada: un cero compara igual con cero. Ya paso al escribir esto.
   */
  const talentValues: Record<string, number[]> = {};
  const entrada = talentos.entries.find((x: { name: string }) => /alhaitham/i.test(x.name));
  for (const v of vars) {
    const [hab, ...resto] = v.path.split('.');
    const p = entrada?.abilities?.[hab]?.params?.find((x: { id: string }) => x.id === resto.join('.'));
    if (p?.values?.length) talentValues[v.path] = p.values;
  }
  expect(Object.keys(talentValues).length, 'sin multiplicadores de talento').toBeGreaterThan(0);

  /**
   * `ObjectiveDef` no lleva `path`: su id es `hit_<varId>`. Se busca la variable por id
   * para obtener la ruta real, en vez de reconstruirla a mano.
   */
  const varId = proj.id.replace(/^hit_/, '');
  const variable = vars.find((v) => v.id === varId);
  expect(variable, `sin variable para ${proj.id}`).toBeDefined();
  const valoresDelGolpe = talentValues[variable!.path];
  expect(valoresDelGolpe?.length, `sin valores para ${variable!.path}`).toBeGreaterThan(0);

  /**
   * EL CONTEXTO DE TALENTO SE DECLARA EN LA PLANTILLA, no se pasa por `request`.
   *
   * El motor solo indexa las claves que estan en `template.context.values`, y rellena cada
   * una con el valor pedido o su `default`. Una clave pasada en `request.context` que no
   * este declarada NO existe para el compilador de formulas: da "Variable desconocida".
   *
   * Es el mismo fallo que el error 80 con el RES shred. La app lo resuelve con
   * `withHitObjectives`, que escribe las claves; aqui se hace igual.
   */
  const valoresDeTalento = talentContextValues(conFicha.talentVars, vars);
  const conContexto = {
    ...conFicha,
    objectives: [proj],
    context: {
      values: { ...(conFicha.context?.values ?? {}), ...valoresDeTalento },
      conditionals: conFicha.context?.conditionals ?? {},
    },
  };

  const ev = evaluar(
    conContexto as never,
    [] as never,
    {} as never,
    perfil.id,
    {},
    {
      talentValues,
      /**
       * `talent_level` es OBLIGATORIO: sin el vale 0 y el multiplicador se corta a 0. Fue
       * lo que hacia que esta prueba diera `0` y el cociente saliera `NaN`: un cero no
       * se puede comparar consigo mismo.
       */
      context: { talent_level: 8, crit_mode: 1, enemy_level: 100, enemy_res: 10 },
    },
  );
  if (typeof ev === 'string') throw new Error(ev);
  const v = ev.objetivos[proj.id];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`no devolvio numero: ${v}`);
  return v;
}

/**
 * EL TOPE SE PRUEBA CON EL BONO SOLO, NO CON EL GOLPE ENTERO.
 *
 * POR QUE NO SE MIDE EL DAÑO DEL GOLPE
 * ------------------------------------
 * Los golpes de `skill` y `burst` de Alhaitham escalan con `ATK + EM` SUMADOS, y el dataset lo
 * declara en el texto (`"{param1:F1P} ATK+{param2:F1P} Elemental Mastery"`). El clasificador
 * elige uno de los dos y tira el otro, asi que el daño del golpe sube con el EM por una razon
 * que NO es el bono. Medir el tope a traves del golpe confunde las dos cosas: es lo que me
 * paso al escribir esta prueba, y daba "el doble" con el tope funcionando.
 *
 * Ver `docs/escalado-doble-bloqueo.md`.
 *
 * Asi que aqui se comprueba el BONO en si: `min(0.1 * emTotal, 100)`. Que es exactamente lo
 * que produce `bonosDeDanoDe` y lo que el motor evalua.
 */
describe('el tope de 100 % del bono de EM', () => {
  /** El bono que emite `bonosDeDanoDe` para la A2 declarada, evaluado con un EM dado. */
  const bonoConEm = (em: number): number => {
    const { template } = hidratarPerfiles(cruda, personajes);
    const declarada = template.declaradas?.Alhaitham?.[0];
    expect(declarada, 'Alhaitham sin declaradas').toBeDefined();

    const bonos = bonosDeDanoDe(declarada);
    expect(bonos.length, 'la A2 no emitio ningun bono').toBe(1);
    expect(bonos[0].formula, 'el bono no lleva tope').toContain('min(');

    /**
     * La formula del bono se evalua CON EL MOTOR, envolviendola en un objetivo minimo: es
     * el mismo compilador que la usara dentro del golpe. `emTotal` se fija por el perfil.
     */
    const perfil = template.baseProfiles.find((p: { id: string }) => p.id === 'Alhaitham');
    if (!perfil) throw new Error('sin perfil de Alhaitham');

    const conEm = {
      ...template,
      baseProfiles: template.baseProfiles.map((p: { id: string }) =>
        p.id === perfil.id ? { ...p, base: { ...p.base, eleMas: em } } : p,
      ),
      objectives: [{ id: 'bono', name: 'bono', formula: bonos[0].formula, kind: 'linear' as const }],
    };

    const ev = evaluar(conEm as never, [] as never, {} as never, perfil.id, {}, {
      context: { crit_mode: 1, enemy_level: 100, enemy_res: 10 },
    });
    if (typeof ev === 'string') throw new Error(ev);
    const valor = ev.objetivos.bono;
    if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`el bono no dio numero: ${valor}`);
    return valor;
  };

  it('con EM 400 el bono es 40 %', () => {
    expect(bonoConEm(400)).toBeCloseTo(40, 6);
  });

  it('con EM 1000 el bono es 100 %, el tope', () => {
    expect(bonoConEm(1000)).toBeCloseTo(100, 6);
  });

  it('con EM 2000 el bono SIGUE en 100 %: no sube a 200', () => {
    expect(bonoConEm(2000), 'sin tope daria 200').toBeCloseTo(100, 6);
  });

  it('el bono crece hasta el tope y ahi se para', () => {
    const puntos = [0, 200, 400, 800, 1000, 1500, 3000].map((em) => bonoConEm(em));
    expect(puntos[0], 'EM 0').toBeCloseTo(0, 6);
    /** Sube hasta el tope... */
    expect(puntos[1]).toBeGreaterThan(puntos[0]);
    expect(puntos[2]).toBeGreaterThan(puntos[1]);
    /** ...y a partir de EM 1000 todos valen lo mismo. */
    expect(puntos[4]).toBeCloseTo(100, 6);
    expect(puntos[5]).toBeCloseTo(100, 6);
    expect(puntos[6]).toBeCloseTo(100, 6);
  });
});
