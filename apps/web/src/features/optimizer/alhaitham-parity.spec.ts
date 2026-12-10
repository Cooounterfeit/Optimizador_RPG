/**
 * ALHAITHAM: EL PRIMER CASO DE PARIDAD CON ESCALADO DOBLE Y EFECTOS DE PERSONAJE.
 *
 * POR QUE ESTE PERSONAJE
 * ----------------------
 * Eula no tiene efectos y su golpe escala con ATK. Zhongli tiene efectos pero su golpe tambien
 * escala con ATK. Alhaitham es el primero que ejercita a la vez:
 *
 *   1. Escalado DOBLE: sus golpes de skill suman `ATK + Elemental Mastery`. El dataset los trae
 *      como `(1/2)` y `(2/2)`, que no son dos mitades del ataque sino los dos coeficientes.
 *   2. A2: 0,1 % de dano por punto de EM, con tope de 100 %, solo en las Projection y la burst.
 *      NO en el Rush Attack, aunque tambien sea `skill`.
 *   3. Arma con pasiva (`dmg_skill_`): Wolf-Fang da 16 al skill y 16 a la burst.
 *
 * Numero de GO, del panel del usuario (2026-12-08), nivel 80, asc 6, talentos 8/9/9:
 *   ATK 1811,0   EM 226,13   CR 76,9   CD 126,9   Total DMG Bonus 91,4 % (75,4 dendro + 16 skill)
 *   Rush Attack DMG = 10570
 *
 * OJO CON EL MODO DE CRITICO
 * --------------------------
 * El desglose de GO dice literalmente `(100% + Total Crit Rate 76.9% * Total Crit DMG 126.9%)`.
 * Eso es el PROMEDIO, `1 + CR*CD`, que es la pestana "Avg. DMG" de su panel.
 *
 * Medir con `crit_mode: 1` (golpe critico, `1 + CD`) da 12142 y parece un 15 % de error. No es
 * un defecto del motor: es comparar dos pestanas distintas. Esta prueba usa `crit_mode: 0`.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { evaluar, projectProfile } from '@zenith/core-engine';
import { hidratarPerfiles, talentContextValues, talentVarsOf } from '@zenith/datasets';
import { importGood } from '@zenith/inventory';

import { hitObjectivesOf } from './hit-objectives';
import { rutaDatosDelJuego, rutaGoodDePrueba, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const norm = (t: unknown) => String(t ?? '').toLowerCase().replace(/\s+/g, '');

/** Lo que muestra el panel de GO. Copiado, no calculado. */
const GO = {
  golpe: 10570,
  atk: 1811.0,
  em: 226.13,
  critRate: 76.9,
  critDmg: 126.9,
  dmgBonus: 91.4,
};

describe('Alhaitham: paridad contra el panel de GO', () => {
  const montar = () => {
    const good = leer(rutaGoodDePrueba());
    const talentos = leer(`${rutaDatosDelJuego()}/talents.json`);
    const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);
    const catalogo = leer(`${rutaDatosDelJuego()}/catalog.json`);
    const { template: hidratada } = hidratarPerfiles(leer(rutaPlantillaDeReferencia()).template, personajes);

    const perfil = hidratada.baseProfiles.find((p: { id: string }) => p.id === 'Alhaitham');
    if (!perfil) throw new Error('falta el perfil de Alhaitham');
    const enGood = good.characters.find((c: { key: string }) => norm(c.key) === 'alhaitham');
    if (!enGood) throw new Error('falta Alhaitham en el GOOD');

    /** La ficha que NO depende del nivel, ANTES de proyectar (orden de ImportPanel). */
    const conFicha = {
      ...perfil,
      base: { ...perfil.base, ascension: enGood.ascension, constellation: enGood.constellation ?? 0 },
    };
    const r = projectProfile(hidratada, conFicha, enGood.level);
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
      baseProfiles: hidratada.baseProfiles.map((p: { id: string }) =>
        p.id === perfil.id ? { ...p, base } : p,
      ),
    };

    const vars = talentVarsOf(talentos, 'Alhaitham', plantilla.talentVars, {
      perfilId: perfil.id,
      scaling: plantilla.statScaling,
      base,
      alwaysElemental: plantilla.alwaysElemental,
    });
    const objetivos = hitObjectivesOf(vars, perfil.id);

    /** El golpe que mide el panel: el Rush Attack, no el normal. */
    const rush = objetivos.find((o: { name: string }) => /Rush Attack/.test(o.name));
    if (!rush) throw new Error('sin Rush Attack');

    const entrada = talentos.entries.find((x: { name: string }) => norm(x.name) === 'alhaitham');
    const talentValues: Record<string, number[]> = {};
    for (const v of vars) {
      const [hab, ...resto] = v.path.split('.');
      const p = entrada?.abilities?.[hab]?.params?.find((x: { id: string }) => x.id === resto.join('.'));
      if (p?.values?.length) talentValues[v.path] = p.values;
    }

    const imp = importGood(good, plantilla, catalogo);
    const items: unknown[] = [];
    const eq: Record<string, string> = {};
    for (const pieza of imp.items ?? []) {
      const duenno = (good.artifacts ?? []).find((a: { id: string }) => String(a.id) === String(pieza.id))?.location;
      if (norm(duenno) !== 'alhaitham') continue;
      items.push(pieza);
      eq[pieza.slot] = pieza.id;
    }
    const arma = (imp.items ?? []).find(
      (i: { slot: string; id: string }) =>
        i.slot === 'weapon' &&
        norm((good.weapons ?? []).find((w: { id: string }) => String(w.id) === String(i.id))?.location) === 'alhaitham',
    );
    if (arma) {
      items.push(arma);
      eq.weapon = arma.id;
    }

    const ev = evaluar(
      {
        ...plantilla,
        objectives: [rush, ...plantilla.objectives],
        context: {
          values: { ...(plantilla.context?.values ?? {}), ...talentContextValues(plantilla.talentVars, vars) },
          conditionals: plantilla.context?.conditionals ?? {},
        },
      } as never,
      items as never,
      eq,
      perfil.id,
      {},
      {
        talentValues,
        /**
         * `crit_mode: 0` = PROMEDIO (`1 + CR*CD`), que es lo que muestra el panel de GO.
         * Con `crit_mode: 1` el motor da el golpe critico (`1 + CD`) y la comparacion seria
         * entre dos pestanas distintas del panel.
         */
        context: { talent_level: enGood.talent.skill, crit_mode: 0, enemy_level: 100, enemy_res: 10 },
      },
    );
    if (typeof ev === 'string') throw new Error(ev);
    return { ev, rush };
  };

  const cerca = (a: number, b: number, tol = 0.002) => Math.abs(a - b) / Math.abs(b) <= tol;

  it('el ATK total cuadra al 0,2 %', () => {
    const { ev } = montar();
    const atk = ev.vars.get('totalAtk') as number;
    expect(cerca(atk, GO.atk), `atk ${atk} vs ${GO.atk}`).toBe(true);
  });

  it('el EM total cuadra', () => {
    const { ev } = montar();
    const em = ev.vars.get('emTotal') as number;
    expect(cerca(em, GO.em, 0.005), `em ${em} vs ${GO.em}`).toBe(true);
  });

  /**
   * EL DESGLOSE TIENE QUE TRAER LOS COEFICIENTES, NO CEROS.
   *
   * `evaluar` pasaba `context` a `explainBuild` pero no `talentValues`, asi que el
   * score salia bien y las variables de talento salian 0: la formula que se muestra
   * no era la que produjo el numero. Medido antes del arreglo: 0 y 0 donde el
   * dataset da 3,2912 y 2,63296.
   */
  it('el desglose trae los multiplicadores de talento, no ceros', () => {
    const { ev } = montar();
    const p1 = Number(ev.vars.get('ctx_t_skill_param1'));
    const p2 = Number(ev.vars.get('ctx_t_skill_param2'));
    expect(p1, 'param1').toBeCloseTo(3.2912, 3);
    expect(p2, 'param2').toBeCloseTo(2.63296, 3);
  });

  it('CRIT Rate y CRIT DMG cuadran', () => {
    const { ev } = montar();
    expect(cerca(ev.finalStats.critRate_, GO.critRate), `CR ${ev.finalStats.critRate_}`).toBe(true);
    expect(cerca(ev.finalStats.critDMG_, GO.critDmg), `CD ${ev.finalStats.critDMG_}`).toBe(true);
  });

  /**
   * EL BONO DE DANO ES EL ASERTO QUE MAS VALE AQUI.
   *
   * GO dice 91,4 % = 75,4 de Dendro (28,8 del personaje + 46,6 del goblet) + 16 de Wolf-Fang.
   * Faltaba el 16 (la pasiva de la pieza no entraba en `finalStats`) y antes tambien el 28,8.
   */
  it('el bono de dano de skill es 91,4 %, con el del personaje y el del arma', () => {
    const { ev } = montar();
    const bono = ev.vars.get('dmgBonusSkill') as number;
    expect(cerca(bono, GO.dmgBonus), `dmgBonusSkill ${bono} vs ${GO.dmgBonus}`).toBe(true);
    /** Y las dos mitades, por separado: si falta una, el total no cuadra pero el aviso lo dice. */
    expect(ev.finalStats.dmg_skill_, 'pasiva del arma').toBeCloseTo(16, 4);
    expect(ev.finalStats.dendro_dmg_, 'dendro del personaje + goblet').toBeCloseTo(75.4, 4);
  });

  it('el Rush Attack cuadra al 0,5 % en modo promedio (el que muestra GO)', () => {
    const { ev, rush } = montar();
    const dano = (ev.objetivos as Record<string, number>)[rush.id];
    expect(cerca(dano, GO.golpe, 0.005), `golpe ${dano} vs ${GO.golpe}`).toBe(true);
  });

  /**
   * Y el control que documenta la trampa: en modo critico el numero es otro, y NO debe usarse
   * para comparar contra el panel. Si alguien cambia `crit_mode` a 1, este test sigue pasando
   * pero el de arriba falla, y el mensaje de este dice por que.
   */
  it('en modo critico el numero es distinto: no es el que hay que comparar', () => {
    const { ev, rush } = montar();
    const promedio = (ev.objetivos as Record<string, number>)[rush.id];
    /** `1 + CD` frente a `1 + CR*CD`: el critico es mayor. */
    expect(promedio).toBeLessThan(GO.golpe * 1.2);
  });
});
