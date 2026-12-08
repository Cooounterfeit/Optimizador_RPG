/**
 * UN GOLPE QUE ESCALA CON DOS STATS SE CALCULA CON LOS DOS SUMADOS.
 *
 * EL DEFECTO QUE ESTO CORRIGE
 * ---------------------------
 * Alhaitham (y otros 9 personajes) declaran su golpe asi en el dataset:
 *
 *   "{param4:F1P} ATK+{param5:F1P} Elemental Mastery"
 *
 * `param4` es el coeficiente de ATK y `param5` el de EM. El clasificador veia "Elemental
 * Mastery", decidia `em` y **tiraba el ATK**. El golpe perdia su termino principal, que en
 * una build normal es el que domina: el numero salia mal por completo, sin ningun error.
 *
 * El dataset NUNCA estuvo incompleto: los dos coeficientes estan. Lo que faltaba era el
 * modelo, que admite un solo `scaling`.
 *
 * Se comprueba contra el dataset y la plantilla reales, no con un fixture comodo.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { hidratarPerfiles, talentVarsOf } from '@zenith/datasets';

import { hitObjectivesOf } from './hit-objectives';
import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const cruda = leer(rutaPlantillaDeReferencia()).template;
const talentos = leer(`${rutaDatosDelJuego()}/talents.json`);
const personajes = leer(`${rutaDatosDelJuego()}/characters.json`);

function golpesDe(personaje: string) {
  const { template } = hidratarPerfiles(cruda, personajes);
  const perfil = template.baseProfiles.find((p: { id: string }) => p.id === personaje);
  if (!perfil) throw new Error(`sin perfil ${personaje}`);

  const base = { ...perfil.base, ascension: 4, level: 90 };
  const vars = talentVarsOf(talentos, personaje, template.talentVars, {
    perfilId: perfil.id,
    scaling: template.statScaling,
    base,
    alwaysElemental: template.alwaysElemental,
  });
  return { vars, objetivos: hitObjectivesOf(vars, perfil.id) };
}

describe('golpes con dos coeficientes (Alhaitham)', () => {
  it('la variable lleva los dos terminos, con su stat cada uno', () => {
    const { vars } = golpesDe('Alhaitham');
    const proj = vars.find((v) => /1-Mirror Projection Attack/.test(v.hit));
    expect(proj?.terms, 'la proyeccion no trae dos terminos').toBeDefined();
    expect(proj!.terms).toEqual([
      { param: 'param4', stat: 'atk' },
      { param: 'param5', stat: 'em' },
    ]);
  });

  it('la formula del golpe suma ATK y EM, y el critico multiplica a la SUMA', () => {
    const { objetivos } = golpesDe('Alhaitham');
    const proj = objetivos.find((o) => /1-Mirror Projection Attack/.test(o.name));
    expect(proj).toBeDefined();

    const f = proj!.formula;
    /** Los dos terminos, cada uno con su stat. */
    expect(f).toContain('totalAtk * ctx_t_skill_param4');
    expect(f).toContain('emTotal * ctx_t_skill_param5');
    /**
     * Y el parentesis: `(a + b) * critMult`. Sin el, `critMult` solo multiplicaria al
     * segundo termino y el EM saldria multiplicado por dos cosas a la vez.
     */
    expect(f).toMatch(/\(totalAtk \* ctx_t_skill_param4 \+ emTotal \* ctx_t_skill_param5\) \* critMult/);
  });

  it('el golpe NO se duplica: param4 y param5 son el mismo ataque', () => {
    const { objetivos } = golpesDe('Alhaitham');
    const proyecciones = objetivos.filter((o) => /1-Mirror Projection Attack/.test(o.name));
    expect(proyecciones.length, `salieron ${proyecciones.length} objetivos para un solo golpe`).toBe(1);
  });

  /**
   * LA DEDUPLICACION NO PUEDE CRUZAR HABILIDADES.
   *
   * Cada habilidad numera sus parametros desde uno, asi que el Rush Attack (`skill`) y la
   * definitiva (`burst`) declaran los dos `param1:atk + param2:em`. Si la clave no incluye
   * la habilidad, el burst desaparece del selector por "duplicado".
   *
   * Paso de verdad: Alhaitham se quedo con 15 objetivos y ninguno de burst.
   */
  it('la definitiva sobrevive: su clave no colisiona con la del skill', () => {
    const { objetivos } = golpesDe('Alhaitham');
    const burst = objetivos.filter((o) => o.id.includes('burst'));
    expect(burst.length, 'la definitiva desaparecio del selector').toBeGreaterThan(0);

    const skill = objetivos.filter((o) => o.id.includes('skill'));
    expect(skill.length).toBeGreaterThan(0);

    /** Y las dos siguen llevando sus dos terminos. */
    for (const o of [...burst, ...skill]) {
      expect(o.formula, o.name).toContain('totalAtk *');
      expect(o.formula, o.name).toContain('emTotal *');
    }
  });

  it('el Rush Attack tambien lleva los dos', () => {
    const { objetivos } = golpesDe('Alhaitham');
    const rush = objetivos.find((o) => /Rush Attack/.test(o.name));
    expect(rush?.formula).toContain('totalAtk * ctx_t_skill_param1');
    expect(rush?.formula).toContain('emTotal * ctx_t_skill_param2');
  });

  /**
   * El control que impide "arreglarlo" rompiendo lo que funcionaba: un golpe de un solo
   * stat tiene que seguir escribiendose igual que antes.
   */
  it('un golpe de un solo stat conserva su formula de siempre', () => {
    const { objetivos } = golpesDe('Alhaitham');
    const normal = objetivos.find((o) => /1-Hit DMG/.test(o.name));
    expect(normal?.formula, 'el normal de Alhaitham escala con ATK').toContain('totalAtk * ctx_t_normal_param1');
    /** Y no debe llevar parentesis de suma ni otro stat. */
    expect(normal?.formula).not.toContain('emTotal');
  });
});
