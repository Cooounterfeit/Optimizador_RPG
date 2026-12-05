import type { GameTemplate, ObjectiveDef } from '@zenith/shared-types';
import {
  dmgBonusFormula,
  talentContextValues,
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
 *   dano = stat * critMult * (1 + bono/100) * multiplicador * defensaEnemiga * resistencia
 *
 * POR QUE LOS DOS ULTIMOS FACTORES
 * --------------------------------
 * Sin ellos el numero no es dano, es dano "en crudo", y estaba mal por partida
 * doble. Medido contra el panel de GO (Nahida nivel 12, enemigo 12, C2 activa):
 *
 *   GO: 129,07    ZO: 144,73    -> +12,2 %
 *
 * Con la defensa sola la diferencia era peor (+88,9 %), porque a igual nivel el
 * factor de defensa es 0,5 y GO aplica ademas la resistencia del 10 %.
 *
 * Los dos derivados existian desde antes (`enemyDefMult`, `enemyResMult`), pero
 * NINGUN objetivo los usaba: `enemyDefMult` aparecia una sola vez en toda la
 * plantilla, en su propia definicion. Las reacciones si los usaban; los golpes de
 * personaje no.
 */
const formulaDeGolpe = (v: TalentVar): string =>
  `${STAT_FORMULA[v.scaling]} * critMult * (1 + (${dmgBonusFormula(v.element, v.ability)})/100) * ctx_${v.id} * enemyDefMult * enemyResMult`;

/** Etiqueta legible para el selector: el golpe, y de que habilidad sale. */
const nombreDeGolpe = (v: TalentVar): string => v.hit;

/**
 * Objetivos de dano para un personaje.
 *
 * Solo se ofrecen los parametros que son GOLPE: un enfriamiento o un coste de
 * energia no es algo que se optimice. Las variables de esos parametros siguen
 * existiendo en el contexto, porque una formula puede necesitarlas; lo que no
 * se ofrece es elegirlos como objetivo.
 *
 * Devuelve `[]` si no hay variables: sin multiplicador no hay nada que calcular,
 * y un objetivo que siempre da 0 es peor que no ofrecerlo.
 */
export function hitObjectivesOf(
  variables: TalentVar[] | null,
  profileId: string | undefined,
): ObjectiveDef[] {
  if (!variables?.length || !profileId) return [];

  const golpes = variables.filter((v) => v.isHit);
  if (golpes.length === 0) return [];

  return golpes.map((v) => ({
    id: `hit_${v.id}`,
    name: nombreDeGolpe(v),
    description: v.label,
    kind: 'nonlinear',
    /**
     * El dano sube con el stat y con el critico, pero un multiplicador fijo no
     * cambia la direccion. Se declara monotono porque la cota optimista sigue
     * siendo valida: es lo que permite podar.
     */
    monotonic: true,
    decimals: 0,
    formula: formulaDeGolpe(v),
    scope: { profiles: [profileId] },
  }));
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
  const generados = hitObjectivesOf(variables, profileId);
  if (generados.length === 0) return template;

  /** Si ya estan puestos (mismo personaje), no se duplican al re-renderizar. */
  const yaPuestos = template.objectives.some((o) => o.id === generados[0].id);
  if (yaPuestos) return template;

  /**
   * El contexto solo se escribe si la plantilla declaro la regla: sin ella no
   * hay dataset del que sacar el valor y las variables quedarian a 0.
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
