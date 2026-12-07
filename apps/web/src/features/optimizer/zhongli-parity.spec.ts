import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluar, projectProfile } from '@zenith/core-engine';
import { hidratarPerfiles, talentVarsOf } from '@zenith/datasets';
import { importGood } from '@zenith/inventory';

import { withHitObjectives } from './hit-objectives';
import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

/**
 * ZHONGLI: LOS EFECTOS DE PERSONAJE.
 *
 * POR QUE ESTE PERSONAJE
 * ----------------------
 * Eula cuadraba al 0,025 % porque no tenia NINGUN efecto extra. Zhongli tiene tres, y
 * es el caso que destapo que el mecanismo estaba a medias:
 *
 *   ZO sin efectos: 422,81      GO: 1144,70      -> x2,707
 *
 * El desglose de GO, que reproduce el numero al 0,000 %:
 *
 *   (33.3% * ATK 1580.6 + 568.86) * (1 + CD 104.4%) * DEF 48.7% * (1 - (-10%)/2)
 *
 * Y se descompone exacto en tres piezas:
 *
 *   A. ATK +20 %   4-piece Tenacity of the Millelith (solo tras pegar con la skill)
 *   B. 568,86      A4: 1,39 % del HP maximo, sumado ANTES del critico
 *   C. RES -10 %   Escudo: -20 % RES, aplicado ANTES de la formula de resistencia
 *
 * Cada una se prueba por separado para que un fallo diga cual se rompio.
 *
 * Ficha (del GOOD): nivel 90, ascension 6, C0, talentos 2/10/8.
 * Arma: Favonius Lance nivel 90 R5.
 */
describe('Zhongli contra el panel de GO', () => {
  const RAIZ = resolve(process.cwd(), '..');
  const DATOS = rutaDatosDelJuego();
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const norm = (t: unknown) => String(t ?? '').toLowerCase().replace(/\s+/g, '');

  /** Lo que GO muestra en su panel. Copiado, no calculado. */
  const GO = {
    primerGolpe: 1144.7,
    totalAtk: 1580.6,
    /** El termino plano de la A4: 1,39 % del HP maximo. */
    plano: 568.86,
    /** RES 10 % - 20 % = -10 %; con negativo el multiplicador es 1 - res/200. */
    resMult: 1.05,
  };

  const montar = () => {
    const good = leer(resolve(RAIZ, 'GOOD_solicitado.json'));
    const talentos = leer(resolve(DATOS, 'talents.json'));
    const personajes = leer(resolve(DATOS, 'characters.json'));
    const catalogo = leer(resolve(DATOS, 'catalog.json'));
    const cruda = leer(rutaPlantillaDeReferencia()).template;

    const enGood = good.characters.find((c: { key: string }) => norm(c.key) === 'zhongli');

    /** Misma cadena que `ImportPanel`: hidratar, proyectar con la ascension, fichar. */
    const { template: hidratada } = hidratarPerfiles(cruda, personajes);
    const perfil = hidratada.baseProfiles.find((p: { id: string }) => norm(p.id) === 'zhongli');

    const conFicha = { ...perfil, base: { ...perfil.base, ascension: enGood.ascension } };
    const r = projectProfile(hidratada, conFicha, enGood.level);
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    if (!r.ok) throw new Error(r.error);

    const base = {
      ...r.base,
      ascension: enGood.ascension,
      constellation: enGood.constellation ?? 0,
      talent_auto: enGood.talent.auto,
      talent_skill: enGood.talent.skill,
      talent_burst: enGood.talent.burst,
    };

    const plantilla = {
      ...hidratada,
      baseProfiles: hidratada.baseProfiles.map((p: { id: string }) => (p.id === perfil.id ? { ...p, base } : p)),
    };

    const variables = talentVarsOf(talentos, perfil.name.split('·')[0].trim(), plantilla.talentVars, {
      perfilId: perfil.id,
      scaling: plantilla.statScaling,
      base,
      infusions: plantilla.infusions,
      alwaysElemental: plantilla.alwaysElemental,
    });

    /** El camino de la app: lee `declaradas` y añade el dano plano a los golpes. */
    const template = withHitObjectives(plantilla, variables, perfil.id);
    const golpe = template.objectives.find((o: { id: string }) => o.id.includes('_normal_param1'));
    expect(golpe, 'hay golpe normal').toBeDefined();
    if (!golpe) throw new Error('sin golpe normal');

    const talentValues: Record<string, number[]> = {};
    for (const v of variables) {
      const [hab, ...resto] = v.path.split('.');
      const e = talentos.entries.find((x: { name: string }) => norm(x.name) === 'zhongli');
      const p = e?.abilities?.[hab]?.params?.find((x: { id: string }) => x.id === resto.join('.'));
      if (p?.values?.length) talentValues[v.path] = p.values;
    }

    const importado = importGood(good, plantilla, catalogo);
    const items: unknown[] = [];
    const eq: Record<string, string> = {};
    for (const pieza of importado.items ?? []) {
      const duenno = (good.artifacts ?? []).find((a: { id: string }) => String(a.id) === String(pieza.id))?.location;
      if (norm(duenno) !== 'zhongli') continue;
      items.push(pieza);
      eq[pieza.slot] = pieza.id;
    }
    const arma = (importado.items ?? []).find(
      (i: { slot: string; id: string }) =>
        i.slot === 'weapon' &&
        norm((good.weapons ?? []).find((w: { id: string }) => String(w.id) === String(i.id))?.location) === 'zhongli',
    );
    if (arma) {
      items.push(arma);
      eq.weapon = arma.id;
    }

    const evaluarCon = (tenacity: number) => {
      const ev = evaluar(template as never, items as never, eq, perfil.id, {}, {
        talentValues,
        context: {
          talent_level: enGood.talent.auto,
          crit_mode: 1,
          enemy_level: 100,
          enemy_res: 10,
          tenacityBuff: tenacity,
        },
      });
      expect(typeof ev, typeof ev === 'string' ? String(ev) : '').toBe('object');
      if (typeof ev === 'string') throw new Error(ev);
      return ev;
    };

    return { evaluarCon, golpe };
  };

  const cerca = (a: number, b: number, tol: number) => Math.abs(a - b) / Math.abs(b) <= tol;

  it('C: el escudo baja la RES y el multiplicador pasa a 1,05', () => {
    /**
     * RES 10 % - 20 % = -10 %. Con resistencia negativa el juego usa 1 - res/200, no
     * 1 - res/100. Si el shred se aplicara DESPUES, saldria 0,9 y faltaria un 16,7 %.
     */
    const { evaluarCon } = montar();
    const resMult = evaluarCon(0).vars.get('enemyResMult') as number;
    expect(cerca(resMult, GO.resMult, 0.001), `enemyResMult ${resMult}`).toBe(true);
  });

  it('B: la A4 suma el 1,39 % del HP maximo al golpe', () => {
    /** 40925 * 0,0139 = 568,86, el termino plano que muestra GO. */
    const { evaluarCon } = montar();
    const hp = evaluarCon(0).vars.get('totalHp') as number;
    const plano = 0.0139 * hp;
    expect(cerca(plano, GO.plano, 0.01), `plano ${plano} vs ${GO.plano}`).toBe(true);
  });

  it('el dano plano va DENTRO del parentesis, no despues del critico', () => {
    /**
     * Si se aplicara despues del critico, el golpe saldria ~la mitad. Se comprueba
     * que el dano supera el doble del termino plano, que solo pasa si va antes.
     */
    const { evaluarCon, golpe } = montar();
    const ev = evaluarCon(1);
    const dano = (ev.objetivos as Record<string, number>)[golpe.id];
    const plano = 0.0139 * (ev.vars.get('totalHp') as number);
    expect(dano, `dano ${dano} vs plano ${plano}`).toBeGreaterThan(plano * 2);
  });

  it('A: el 4-piece de Tenacity sube el DANO un 5,2 %, no un 11,5 %', () => {
    /**
     * El +20 % de ATK se aplica sobre el ATK base (815,92): el ATK total pasa de
     * 1417,17 a 1580,36, un +11,5 %.
     *
     * Pero el DANO no sube un 11,5 %: el termino plano de la A4 (568,86) no depende
     * del ATK, asi que se queda igual y diluye el efecto. Medido: 1040,78 -> 1095,12,
     * un +5,2 %.
     *
     * La primera version pedia 1,115 y fallo. El codigo tenia razon: el aserto
     * comparaba el ATK en vez del efecto sobre el golpe.
     */
    const { evaluarCon, golpe } = montar();
    const sin = (evaluarCon(0).objetivos as Record<string, number>)[golpe.id];
    const con = (evaluarCon(1).objetivos as Record<string, number>)[golpe.id];
    expect(cerca(con / sin, 1.052, 0.002), `factor ${con / sin}`).toBe(true);
  });

  it('el 1er golpe cuadra al 0,1 % con el panel de GO', () => {
    const { evaluarCon, golpe } = montar();
    const dano = (evaluarCon(1).objetivos as Record<string, number>)[golpe.id];
    expect(cerca(dano, GO.primerGolpe, 0.001), `golpe ${dano} vs ${GO.primerGolpe}`).toBe(true);
  });

  it('el ATK con el 4-piece activo cuadra al 0,1 %', () => {
    /**
     * `vars.get('totalAtk')` NO lleva el +20 % de Tenacity: el condicional entra en
     * la formula del golpe, no en el derivado. Se comprueba el ATK EFECTIVO, que es
     * el que usa el golpe y el que muestra GO.
     */
    const { evaluarCon } = montar();
    const ev = evaluarCon(1);
    const baseAtk = (ev.vars.get('base_atk') as number) + (ev.vars.get('weaponAtk') as number);
    const atkPct = ev.vars.get('atk_') as number;
    const plano = ev.vars.get('atk') as number;
    const atkEfectivo = baseAtk * (1 + (atkPct + 20) / 100) + plano;
    expect(cerca(atkEfectivo, GO.totalAtk, 0.001), `atk ${atkEfectivo} vs ${GO.totalAtk}`).toBe(true);
  });

  /**
   * LA A4 TIENE TRES PORCENTAJES, NO UNO.
   *
   * El texto dice "aumenta el dano de Ataque Normal/Cargado/Descendente en 1.39 % de
   * la Vida Max" y despues dos cosas mas que es facil pasar por alto: 1,9 % para la
   * resonancia y el mantener pulsado, y 33 % para la definitiva. El panel de GO las
   * lista las tres, y las tres cuadran con su HP:
   *
   *   Normal   568.86 = 1.39 % * 40925
   *   Skill    777.57 = 1.90 % * 40925
   *   Burst  13505.00 = 33.0 % * 40925
   *
   * Declarar solo la primera dejaba la skill y la definitiva con un 30 % de menos.
   */
  it('cada habilidad recibe su propio porcentaje de la A4', () => {
    const raiz = resolve(process.cwd(), '..');
    const personajes = leer(resolve(rutaDatosDelJuego(), 'characters.json'));
    const talentos = leer(resolve(rutaDatosDelJuego(), 'talents.json'));
    const cruda = leer(rutaPlantillaDeReferencia()).template;
    const { template } = hidratarPerfiles(cruda, personajes);

    const perfil = template.baseProfiles.find((p: { id: string }) => p.id === 'Zhongli');
    const base = { ...perfil.base, ascension: 6, constellation: 0, talent_auto: 2, talent_skill: 10, talent_burst: 8 };
    const plantilla = {
      ...template,
      baseProfiles: template.baseProfiles.map((p: { id: string }) => (p.id === 'Zhongli' ? { ...p, base } : p)),
    };

    const variables = talentVarsOf(talentos, 'Zhongli', plantilla.talentVars, {
      perfilId: 'Zhongli',
      scaling: plantilla.statScaling,
      base,
      infusions: plantilla.infusions,
      alwaysElemental: plantilla.alwaysElemental,
    });
    const conGolpes = withHitObjectives(plantilla, variables, 'Zhongli');

    /** El porcentaje que la formula suma, por habilidad. */
    const esperado: Record<string, string> = { normal: '0.0139', skill: '0.019', burst: '0.33' };
    for (const [hab, pct] of Object.entries(esperado)) {
      const g = conGolpes.objectives.find((o: { id: string }) => o.id.includes(`_${hab}_`) && o.id.includes('param1'));
      expect(g, `golpe de ${hab}`).toBeDefined();
      if (!g) continue;
      expect(g.formula, `${hab} debe llevar ${pct}`).toContain(`${pct} * totalHp`);
    }
  });
});
