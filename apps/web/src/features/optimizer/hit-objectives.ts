import type { GameTemplate, ObjectiveDef } from '@zenith/shared-types';
import {
  dmgBonusFormula,
  talentContextValues,
  terminosPlanosDe,
  type ScalingStat,
  type TalentVar,
} from '@zenith/datasets';

/**
 * Un objetivo de dano por cada golpe del personaje.
 *
 * POR QUE SE GENERAN Y NO SE ESCRIBEN
 * -----------------------------------
 * 138 personajes con ~14 golpes cada uno son ~1.900 objetivos. Escritos en la
 * plantilla serian datos de personaje dentro de la configuracion, que es lo que
 * este proyecto quito. Generados, la plantilla dice COMO se calcula el dano de
 * un golpe y el dataset pone cual es cada uno.
 *
 * POR QUE `scope`
 * ---------------
 * Un objetivo sin `scope` lo ve todo el mundo: al elegir a Ayaka aparecerian los
 * golpes de los 138 personajes. Con `scope.profiles: [id]` solo salen los suyos,
 * y `objectivesFor` ya respeta ese campo.
 *
 * QUE STAT ESCALA
 * ---------------
 * `totalAtk` por defecto, que es el caso mayoritario del juego. Los que escalan
 * a otra cosa necesitan declararlo: ver `stat-scaling.json` y la fase 2 del plan.
 * Un personaje mal clasificado no da error, da un numero plausible y equivocado,
 * asi que la clasificacion se mide aparte.
 */

/**
 * Formula del stat segun con lo que escale el golpe.
 *
 * El stat ya viene resuelto en la variable (`TalentVar.scaling`): texto del
 * dataset o lista del autor. Aqui solo se traduce el nombre a la formula.
 */
const STAT_FORMULA: Record<ScalingStat, string> = {
  atk: 'totalAtk',
  hp: 'totalHp',
  def: 'totalDef',
  em: 'emTotal',
};

/**
 * Formula del dano de un golpe.
 *
 * El bono de dano NO se toma del derivado `dmgBonus`, que elige por el elemento
 * del PERSONAJE. Aqui se escribe el del ELEMENTO DEL GOLPE, que es lo que pasa en
 * el juego: el normal de Eula no recibe el bono criogenico de su burst.
 *
 *   dano = (stat * multiplicador + planos) * critMult * (1 + bono/100) * def * res
 *
 * POR QUE LOS TERMINOS PLANOS VAN DENTRO DEL PARENTESIS
 * -----------------------------------------------------
 * Un efecto como el de la A4 de Zhongli ("+1,39 % del HP maximo al ataque normal")
 * se SUMA al dano base y despues recibe el critico. Medido contra su panel de GO:
 *
 *   (33.3% * 1580.6 + 568.86) * (1 + 104.4%) * 0.487 * 1.05 = 1144.70
 *
 * Si se metiera como estadistica, se acumularia en `finalStats` y el critico la
 * multiplicaria igual, pero ademas se aplicaria a golpes que no le tocan y en el
 * orden equivocado. El numero saldria plausible y unas dos veces alto.
 */
const formulaDeGolpe = (v: TalentVar, planos: string[] = []): string => {
  const base = `${STAT_FORMULA[v.scaling]} * ctx_${v.id}`
  const conPlanos = planos.length ? `(${base} + ${planos.join(' + ')})` : base
  return `${conPlanos} * critMult * (1 + (${dmgBonusFormula(v.element, v.ability)})/100) * enemyDefMult * enemyResMult`
};

/** Etiqueta legible para el selector: el golpe, y de que habilidad sale. */
const nombreDeGolpe = (v: TalentVar): string => v.hit;

/**
 * Los terminos de dano plano que le tocan a un perfil, ya como formula.
 *
 * POR QUE AQUI Y NO EN EL MOTOR
 * -----------------------------
 * El dano plano no es una estadistica: se escribe DENTRO de la formula del golpe, y
 * el unico sitio que escribe esas formulas es este modulo. El motor no puede saber a
 * que golpe aplica cada efecto.
 *
 * FILTRO POR `requires`
 * ---------------------
 * Una pasiva A4 solo existe si el personaje tiene ascension 4 o mas; una C2, si tiene
 * la constelacion. Declarar el efecto y aplicarlo siempre daria numeros altos en
 * builds que no deberian tenerlo, sin ningun error.
 */
function planosDePerfil(
  template: GameTemplate,
  profileId: string | undefined,
): { formula: string; abilities?: string[] }[] {
  if (!profileId) return [];
  const declaradas = template.declaradas?.[profileId];
  if (!declaradas?.length) return [];

  const perfil = template.baseProfiles.find((p) => p.id === profileId);
  const ascension = Number(perfil?.base?.ascension ?? 0);
  const constelacion = Number(perfil?.base?.constellation ?? 0);

  const out: { formula: string; abilities?: string[] }[] = [];
  for (const declarada of declaradas) {
    const req = declarada.requires;
    if (req?.ascension !== undefined && ascension < req.ascension) continue;
    if (req?.constellation !== undefined && constelacion < req.constellation) continue;
    out.push(...terminosPlanosDe(declarada));
  }
  return out;
}

/**
 * Objetivos de dano para un personaje.
 *
 * Solo se ofrecen los parametros que son GOLPE: un enfriamiento o un coste de
 * energia no es algo que se optimice. Las variables de esos parametros siguen
 * existiendo en el contexto, porque una formula puede necesitarlas; lo que no
 * se ofrece es elegirlos como objetivo.
 *
 * `planos` son los terminos de dano plano del personaje, ya en forma de formula
 * (`0.0139 * totalHp`). Se aplican solo a las habilidades que el efecto declara: la
 * A4 de Zhongli suma al ataque normal, cargado y descendente, no a la habilidad ni a
 * la definitiva. Pasarlo a todos los golpes seria un 30 % de error en los que no
 * llevan.
 *
 * Devuelve `[]` si no hay variables: sin multiplicador no hay nada que calcular,
 * y un objetivo que siempre da 0 es peor que no ofrecerlo.
 */
export function hitObjectivesOf(
  variables: TalentVar[] | null,
  profileId: string | undefined,
  planos: { formula: string; abilities?: string[] }[] = [],
): ObjectiveDef[] {
  if (!variables?.length || !profileId) return [];

  const golpes = variables.filter((v) => v.isHit);
  if (golpes.length === 0) return [];

  return golpes.map((v) => {
    /** Un efecto sin `abilities` aplica a todos los golpes. */
    const aplicables = planos.filter((p) => !p.abilities?.length || p.abilities.includes(v.ability));
    return {
      id: `hit_${v.id}`,
      name: nombreDeGolpe(v),
      description: v.label,
      kind: 'nonlinear' as const,
      /**
       * El dano sube con el stat y con el critico, pero un multiplicador fijo no
       * cambia la direccion. Se declara monotono porque la cota optimista sigue
       * siendo valida: es lo que permite podar.
       */
      monotonic: true,
      decimals: 0,
      formula: formulaDeGolpe(v, aplicables.map((p) => p.formula)),
      scope: { profiles: [profileId] },
    };
  });
}

/**
 * La plantilla con los objetivos de golpe de ESTE personaje, y el contexto que
 * sus formulas nombran.
 *
 * Los generados se anteponen a los declarados: al abrir Optimize lo primero que
 * debe verse es "1-Hit DMG", no "Max HP". Los de la plantilla siguen ahi porque
 * sirven para cualquier personaje y hay pruebas que dependen de ellos.
 *
 * HACEN FALTA LAS DOS COSAS. Un objetivo que escribe `ctx_t_burst_param1` no
 * compila si esa variable no esta declarada en `context.values`.
 *
 * OJO: el contexto se declara para TODAS las variables, no solo para los
 * golpes. Un enfriamiento no es un objetivo, pero una formula puede usarlo, y
 * dejarlo sin declarar haria fallar la compilacion al optimizar.
 *
 * Si no hay golpes, devuelve la plantilla SIN tocar (misma identidad): varios
 * `useMemo` comparan por referencia y crear un objeto nuevo en cada render los
 * invalidaria todos.
 */
export function withHitObjectives(
  template: GameTemplate,
  variables: TalentVar[] | null,
  profileId: string | undefined,
): GameTemplate {
  /**
   * Los terminos de dano plano del personaje salen de `template.declaradas`, que es
   * donde viven las pasivas y constelaciones. Se filtran por `requires`: una A4 solo
   * cuenta si el perfil tiene la ascension que la desbloquea.
   */
  const planos = planosDePerfil(template, profileId);
  const generados = hitObjectivesOf(variables, profileId, planos);
  if (generados.length === 0) return template;

  /** Si ya estan puestos (mismo personaje), no se duplican al re-renderizar. */
  const yaPuestos = template.objectives.some((o) => o.id === generados[0].id);
  if (yaPuestos) return template;

  /**
   * El contexto solo se escribe si la plantilla declaro la regla: sin ella no
   * hay dataset del que sacar el valor y las variables quedarian a 0.
   *
   * El RES shred NO se escribe aqui: lo resuelve el motor desde `declaradas`, igual
   * que el nivel del personaje. Si se escribiera en dos sitios, la app y el motor
   * podrian dar valores distintos.
   */
  const regla = template.talentVars;
  const nuevosValores = regla ? talentContextValues(regla, variables!) : {};
  const context = regla
    ? {
        values: { ...(template.context?.values ?? {}), ...nuevosValores },
        conditionals: template.context?.conditionals ?? {},
      }
    : template.context;

  return {
    ...template,
    objectives: [...generados, ...template.objectives],
    ...(context ? { context } : {}),
  };
}
