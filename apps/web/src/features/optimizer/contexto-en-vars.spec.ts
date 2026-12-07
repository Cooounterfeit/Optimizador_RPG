/**
 * LA BUGIA DE LA COMPARACION: `evaluar` y el objetivo tienen que ver el MISMO contexto.
 *
 * POR QUE EXISTE ESTA PRUEBA
 * --------------------------
 * `evaluar` llamaba a `solve` CON contexto y a `explainBuild` SIN el. El resultado era
 * incoherente en la misma pantalla: el golpe llevaba el +20 % del 4-piece de Tenacity
 * y `totalAtk` no, asi que la hoja ensenaba un ATK y un dano hechos con otro.
 *
 * La prueba mide la COHERENCIA entre las dos mitades, no un numero contra GO: si el
 * condicional esta activo, `totalAtk` tiene que reflejarlo.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluar, explainBuild, projectProfile } from '@zenith/core-engine';
import { hidratarPerfiles, talentVarsOf } from '@zenith/datasets';
import { importGood } from '@zenith/inventory';

import { withHitObjectives } from './hit-objectives';
import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const RAIZ = resolve(process.cwd(), '..');
const DATOS = rutaDatosDelJuego();
const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const norm = (t: unknown) => String(t ?? '').toLowerCase().replace(/\s+/g, '');

describe('el contexto llega a las vars, no solo al objetivo', () => {
  const montar = () => {
    const good = leer(resolve(RAIZ, 'GOOD_solicitado.json'));
    const talentos = leer(resolve(DATOS, 'talents.json'));
    const personajes = leer(resolve(DATOS, 'characters.json'));
    const catalogo = leer(resolve(DATOS, 'catalog.json'));
    const cruda = leer(rutaPlantillaDeReferencia()).template;

    const g = good.characters.find((c: { key: string }) => norm(c.key) === 'zhongli');
    const { template: h } = hidratarPerfiles(cruda, personajes);
    const perfil = h.baseProfiles.find((p: { id: string }) => norm(p.id) === 'zhongli');
    if (!perfil || !g) throw new Error('falta Zhongli');

    const conFicha = { ...perfil, base: { ...perfil.base, ascension: g.ascension, constellation: g.constellation ?? 0 } };
    const r = projectProfile(h, conFicha, g.level);
    if (!r.ok) throw new Error(r.error);

    const base = {
      ...r.base,
      ascension: g.ascension,
      constellation: g.constellation ?? 0,
      talent_auto: g.talent.auto,
      talent_skill: g.talent.skill,
      talent_burst: g.talent.burst,
    };

    const plantilla = {
      ...h,
      baseProfiles: h.baseProfiles.map((p: { id: string }) => (p.id === perfil.id ? { ...p, base } : p)),
    };

    const vars = talentVarsOf(talentos, 'Zhongli', plantilla.talentVars, {
      perfilId: perfil.id,
      scaling: plantilla.statScaling,
      base,
      alwaysElemental: plantilla.alwaysElemental,
    });
    const tpl = withHitObjectives(plantilla, vars, perfil.id);

    const talentValues: Record<string, number[]> = {};
    for (const v of vars) {
      const [hab, ...resto] = v.path.split('.');
      const e = talentos.entries.find((x: { name: string }) => norm(x.name) === 'zhongli');
      const p = e?.abilities?.[hab]?.params?.find((x: { id: string }) => x.id === resto.join('.'));
      if (p?.values?.length) talentValues[v.path] = p.values;
    }

    const imp = importGood(good, plantilla, catalogo);
    const items: unknown[] = [];
    const eq: Record<string, string> = {};
    for (const pieza of imp.items ?? []) {
      const duenno = (good.artifacts ?? []).find((a: { id: string }) => String(a.id) === String(pieza.id))?.location;
      if (norm(duenno) !== 'zhongli') continue;
      items.push(pieza);
      eq[pieza.slot] = pieza.id;
    }
    const arma = (imp.items ?? []).find(
      (i: { slot: string; id: string }) =>
        i.slot === 'weapon' &&
        norm((good.weapons ?? []).find((w: { id: string }) => String(w.id) === String(i.id))?.location) === 'zhongli',
    );
    if (arma) {
      items.push(arma);
      eq.weapon = arma.id;
    }

    const conContexto = (activo: number) =>
      evaluar(tpl as never, items as never, eq, perfil.id, {}, {
        talentValues,
        context: { talent_level: g.talent.auto, crit_mode: 1, enemy_level: 100, enemy_res: 10, tenacityBuff: activo },
      });

    return { conContexto, tpl, perfil, items, eq, skills: {}, talentValues, base };
  };

  it('`cond_tenacityBuff` refleja lo que el jugador marco', () => {
    const { conContexto } = montar();
    const apagado = conContexto(0);
    const encendido = conContexto(1);
    expect(typeof apagado, typeof apagado === 'string' ? String(apagado) : '').toBe('object');
    expect(typeof encendido, typeof encendido === 'string' ? String(encendido) : '').toBe('object');
    if (typeof apagado === 'string' || typeof encendido === 'string') throw new Error('evaluar fallo');

    expect(apagado.vars.get('cond_tenacityBuff')).toBe(0);
    expect(encendido.vars.get('cond_tenacityBuff')).toBe(1);
  });

  it('`totalAtk` sube con el condicional: las vars no se calculan con otro contexto', () => {
    const { conContexto } = montar();
    const a = conContexto(0);
    const b = conContexto(1);
    if (typeof a === 'string' || typeof b === 'string') throw new Error('evaluar fallo');

    const sin = a.vars.get('totalAtk') as number;
    const con = b.vars.get('totalAtk') as number;
    expect(sin).toBeGreaterThan(0);
    /** +20 % de ATK sobre la parte porcentual: 1417,16 -> 1580,34. */
    expect(con).toBeGreaterThan(sin);
    expect((con - sin) / sin).toBeGreaterThan(0.1);
  });
});
