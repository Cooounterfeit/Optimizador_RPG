import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluar, projectProfile } from '@zenith/core-engine';
import { hidratarPerfiles, talentVarsOf, talentContextValues } from '@zenith/datasets';
import { importGood } from '@zenith/inventory';
import type { BaseProfile } from '@zenith/shared-types';

import { hitObjectivesOf } from './hit-objectives';
import { rutaDatosDelJuego, rutaGoodDePrueba, rutaPlantillaDeReferencia } from './referencia';

/**
 * EULA: LA REGRESION CONTRA EL PANEL DE GO.
 *
 * POR QUE ESTA PRUEBA, Y POR QUE CON ESTE PERSONAJE
 * ------------------------------------------------
 * Es el unico caso medido con EQUIPO COMPLETO contra el producto de referencia. Las
 * pruebas de `leveling` usan un personaje desnudo; esta pasa por la cadena entera:
 * dataset -> hidratacion -> proyeccion -> importador del GOOD -> motor.
 *
 * USA LOS MODULOS DE LA APP, NO COPIAS.
 * -------------------------------------
 * La primera version definia su propio objetivo de golpe y montaba la ficha a mano.
 * Pasaba en verde, pero al romper a proposito `hit-objectives.ts` la prueba SEGUIA
 * verde: medía mi copia, no el producto. Reescrita para llamar a `hitObjectivesOf`
 * de verdad, y con la ficha guardada en el perfil antes de hidratar (como la app).
 *
 * Los numeros esperados son los que GO muestra en su panel, copiados de ahi. No se
 * calcularon aqui: derivarlos del motor seria medir que el motor coincide consigo.
 *
 * LOS TRES DEFECTOS QUE CAZA
 * --------------------------
 * 1. La fase de ascension derivada del nivel (Eula: nivel 80, ascension 6).
 * 2. La hidratacion dejando que el catalogo pise la ficha del jugador.
 * 3. El golpe sin defensa ni resistencia enemigas.
 *
 * Ficha (del GOOD): nivel 80, ascension 6, C0, talentos 8/8/9.
 * Arma: Waster Greatsword nivel 70, R1.
 */
describe('Eula contra el panel de GO', () => {
  const DATOS = rutaDatosDelJuego();
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const norm = (t: unknown) => String(t ?? '').toLowerCase().replace(/\s+/g, '');

  /** Lo que GO muestra en su panel. Copiado, no calculado. */
  const GO = {
    totalHp: 17064,
    totalAtk: 1286.4,
    totalDef: 698.09,
    emTotal: 111.89,
    critRate: 46.2,
    critDmg: 131.9,
    primerGolpe: 3575.7,
  };

  const montar = () => {
    const good = leer(rutaGoodDePrueba());
    const talentos = leer(resolve(DATOS, 'talents.json'));
    const personajes = leer(resolve(DATOS, 'characters.json'));
    const catalogo = leer(resolve(DATOS, 'catalog.json'));
    const cruda = leer(rutaPlantillaDeReferencia()).template;

    const enGood = good.characters.find((c: { key: string }) => norm(c.key) === 'eula');

    /**
     * LA MISMA CADENA QUE `ImportPanel.tsx:234-241`.
     *
     * 1. Hidratar con el catalogo: cada perfil queda a su nivel de catalogo.
     * 2. Proyectar del nivel del catalogo al nivel del jugador, y SOLO si sube.
     * 3. Escribir encima ascension, constelacion y talentos: son numeros del
     *    personaje, no estadisticas que crezcan con el nivel.
     *
     * Hacerlo al reves (escribir la ficha y luego hidratar) deja el nivel ya en 80,
     * `projectProfile` rechaza porque no sube, y los stats se quedan en los del
     * catalogo. Eso fue el error 78.
     */
    const { template: hidratada } = hidratarPerfiles(cruda, personajes);
    const perfil = hidratada.baseProfiles.find(
      (p: { id: string; name: string }) => norm(p.id) === 'eula' || norm(p.name.split('·')[0]) === 'eula',
    );

    const nivelBase = Number((perfil.base as Record<string, number>)?.level ?? 1);

    /**
     * LA ASCENSION VA ANTES DE PROYECTAR.
     *
     * `statFromTable` lee `base.ascension` en cada llamada, y `projectProfile` la usa
     * para calcular el stat en el nivel destino. Si el perfil que se proyecta tiene
     * `ascension: 0` (el valor del catalogo), el resultado sale sin ascension:
     * 26.6266 * 7.836 = 208.65 en vez de 317.98.
     *
     * Medido: con `ascension: 6` en el perfil, `statFromTable(atk, 80)` da 317.98.
     */
    const perfilConFicha = {
      ...perfil,
      base: { ...(perfil.base as Record<string, number>), ascension: enGood.ascension },
    };

    let proyectada = { ...(perfil.base as Record<string, number>) };
    if (enGood.level > nivelBase) {
      const r = projectProfile(hidratada, perfilConFicha, enGood.level);
      expect(r.ok, r.ok ? '' : r.error).toBe(true);
      if (r.ok) proyectada = r.base;
    }

    const base: Record<string, number> = {
      ...proyectada,
      ascension: enGood.ascension,
      constellation: enGood.constellation ?? 0,
      talent_auto: enGood.talent.auto,
      talent_skill: enGood.talent.skill,
      talent_burst: enGood.talent.burst,
    };

    /** Los cuatro numeros del jugador tienen que estar, no los del catalogo. */
    expect(base.level, 'nivel').toBe(enGood.level);
    expect(base.ascension, 'ascension').toBe(enGood.ascension);
    expect(base.talent_auto, 'talento').toBe(enGood.talent.auto);

    const variables = talentVarsOf(talentos, perfil.name.split('·')[0].trim(), hidratada.talentVars, {
      perfilId: perfil.id,
      scaling: hidratada.statScaling,
      base,
      infusions: hidratada.infusions,
      alwaysElemental: hidratada.alwaysElemental,
    });

    /** El objetivo REAL de la app: asi el defecto 3 tambien se caza. */
    const objetivos = hitObjectivesOf(variables, perfil.id);
    const primerGolpe = objetivos.find((o: { id: string }) => o.id.includes('_normal_'));
    expect(primerGolpe, 'hay golpes de ataque normal').toBeDefined();
    if (!primerGolpe) throw new Error('sin golpe normal');

    const talentValues: Record<string, number[]> = {};
    for (const v of variables) {
      const [hab, ...resto] = v.path.split('.');
      const entrada = talentos.entries.find((e: { name: string }) => norm(e.name) === norm(perfil.name.split('·')[0]));
      const p = entrada?.abilities?.[hab]?.params?.find((x: { id: string }) => x.id === resto.join('.'));
      if (p?.values?.length) talentValues[v.path] = p.values;
    }

    const template = {
      ...hidratada,
      objectives: [primerGolpe, ...hidratada.objectives],
      context: {
        values: { ...(hidratada.context?.values ?? {}), ...talentContextValues(hidratada.talentVars, variables) },
        conditionals: hidratada.context?.conditionals ?? {},
      },
      /**
       * La base proyectada + la ficha va al perfil de la plantilla. Es lo que hace
       * `conBase` en la app (`request.ts:90`) con la base ya proyectada.
       */
      baseProfiles: hidratada.baseProfiles.map((p: { id: string }) =>
        p.id === perfil.id ? { ...p, base } : p,
      ),
    };

    const importado = importGood(good, hidratada, catalogo);
    const items: unknown[] = [];
    const eq: Record<string, string> = {};
    for (const pieza of importado.items ?? []) {
      const duenno = (good.artifacts ?? []).find((a: { id: string }) => String(a.id) === String(pieza.id))?.location;
      if (norm(duenno) !== 'eula') continue;
      items.push(pieza);
      eq[pieza.slot] = pieza.id;
    }
    const arma = (importado.items ?? []).find(
      (i: { slot: string; id: string }) =>
        i.slot === 'weapon' &&
        norm((good.weapons ?? []).find((w: { id: string }) => String(w.id) === String(i.id))?.location) === 'eula',
    );
    if (arma) {
      items.push(arma);
      eq.weapon = arma.id;
    }

    const ev = evaluar(template as never, items as never, eq, perfil.id, {}, {
      talentValues,
      context: {
        talent_level: enGood.talent.auto,
        /** GO estaba en la pestana de golpe critico. */
        crit_mode: 1,
        enemy_level: 100,
        enemy_res: 10,
      },
    });
    expect(typeof ev, typeof ev === 'string' ? String(ev) : '').toBe('object');
    if (typeof ev === 'string') throw new Error(ev);
    return { ev, primerGolpe };
  };

  const cerca = (a: number, b: number, tol = 0.001) => Math.abs(a - b) / Math.abs(b) <= tol;

  it('el ATK total cuadra al 0,1 %', () => {
    const { ev } = montar();
    const atk = ev.vars.get('totalAtk') as number;
    expect(cerca(atk, GO.totalAtk), `atk ${atk} vs ${GO.totalAtk}`).toBe(true);
  });

  it('la DEF total cuadra', () => {
    const { ev } = montar();
    /** La DEF delata un error de ascension: no tiene bono de arma que lo disimule. */
    const def = ev.vars.get('totalDef') as number;
    expect(cerca(def, GO.totalDef), `def ${def} vs ${GO.totalDef}`).toBe(true);
  });

  it('el HP total cuadra, y NO es la suma plana', () => {
    const { ev } = montar();
    const hp = ev.vars.get('totalHp') as number;
    expect(cerca(hp, GO.totalHp), `hp ${hp} vs ${GO.totalHp}`).toBe(true);

    /**
     * `finalStats.hp` es base + plano, sin porcentuales. Compararla contra el total
     * da un 3,78 % que no existe; es el error que cometi una vez.
     */
    const plana = ev.finalStats.hp as number;
    expect(plana).not.toBe(hp);
    expect(Math.abs(plana - GO.totalHp) / GO.totalHp, 'la suma plana no cuadra').toBeGreaterThan(0.03);
  });

  it('CRIT Rate, CRIT DMG y EM cuadran', () => {
    const { ev } = montar();
    expect(cerca(ev.finalStats.critRate_, GO.critRate), `CR ${ev.finalStats.critRate_}`).toBe(true);
    expect(cerca(ev.finalStats.critDMG_, GO.critDmg), `CD ${ev.finalStats.critDMG_}`).toBe(true);
    expect(cerca(ev.vars.get('emTotal') as number, GO.emTotal), `EM ${ev.vars.get('emTotal')}`).toBe(true);
  });

  it('el 1er golpe cuadra al 0,1 % con el panel de GO', () => {
    const { ev, primerGolpe } = montar();
    const dano = (ev.objetivos as Record<string, number>)[primerGolpe.id];
    expect(cerca(dano, GO.primerGolpe), `golpe ${dano} vs ${GO.primerGolpe}`).toBe(true);
  });

  it('la ascension es la 6, no la que se derivaria del nivel 80', () => {
    /**
     * Nivel 80 derivaria fase 5 (301,76). La ficha dice 6 (317,98) y manda la ficha.
     * Se comprueba a cual esta mas cerca para que el mensaje diga cual se uso.
     */
    const { ev } = montar();
    const baseAtk = ev.vars.get('base_atk') as number;
    expect(Math.abs(baseAtk - 317.98), `base_atk ${baseAtk}`).toBeLessThan(Math.abs(baseAtk - 301.76));
    expect(baseAtk).toBeCloseTo(317.98, 1);
  });

  /**
   * LA HIDRATACION NO PISA LA FICHA.
   *
   * Va aparte de la prueba de Eula a proposito: el flujo real hidrata desde el
   * catalogo y escribe la ficha despues, asi que esa cadena no ejercita este caso.
   * Pero una plantilla GUARDADA ya lleva la ficha en el perfil, y al reabrirla la
   * hidratacion corre sobre ella. Si el catalogo gana, la ascension 6 vuelve a 0 y
   * los talentos 8 a 1, sin ningun error.
   */
  it('al rehidratar una plantilla con ficha guardada, la ficha sobrevive', () => {
    const personajes = leer(resolve(DATOS, 'characters.json'));
    const cruda = leer(rutaPlantillaDeReferencia()).template;

    /** La plantilla ya guardada: el perfil lleva los numeros del jugador. */
    const guardada = {
      ...cruda,
      baseProfiles: (cruda.baseProfiles ?? []).map((p: BaseProfile) =>
        p.id === 'Eula'
          ? { ...p, base: { ...(p.base ?? {}), level: 80, ascension: 6, talent_auto: 8, talent_skill: 8, talent_burst: 9 } }
          : p,
      ),
    };

    const { template } = hidratarPerfiles(guardada, personajes);
    const eula = template.baseProfiles.find((p: { id: string }) => p.id === 'Eula');
    const base = eula?.base as Record<string, number>;

    expect(base.level, 'nivel').toBe(80);
    expect(base.ascension, 'ascension').toBe(6);
    expect(base.talent_auto, 'talento auto').toBe(8);
    /** Y el catalogo si tiene que aportar los stats base, que el perfil no trae. */
    expect(base.atk, 'atk del catalogo').toBeGreaterThan(0);
  });
});
