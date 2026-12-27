import type { GameTemplate, ObjectiveDef } from '@zenith/shared-types';
import {
  constellationKeyOf,
  contextDefaults,
  phaseKeyOf,
  requisitosCumplidos,
  statDeEscalado,
  valoresDeRequisitos,
} from '@zenith/shared-types';
import {
  bonosDeDanoDe,
  dmgBonusFormula,
  talentContextValues,
  terminosPlanosDe,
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
 * El id de un objetivo generado a partir de una variable de talento.
 *
 * Vive aqui, junto a quien lo escribe, porque hay dos lectores que lo deducen:
 * el propio `hitObjectivesOf` y `objective-groups` (que lo usa para saber de que
 * habilidad sale cada golpe). Una copia del prefijo `hit_` en cada sitio es
 * exactamente la clase de detalle que se desincroniza sin dar error.
 */
export const idDeObjetivoDeGolpe = (variable: { id: string }): string => `hit_${variable.id}`;

/**
 * Formula del dano de un golpe.
 *
 * El stat con el que escala ya viene resuelto en la variable (`TalentVar.scaling`):
 * texto del dataset o lista del autor. Se traduce con `statDeEscalado`, que convierte
 * los cuatro nombres de siempre (`atk`, `hp`, `def`, `em`) en su total y deja
 * cualquier otro id tal cual: ese id es el que el autor declaro contra
 * `stats`/`derived`, y adivinarlo aqui seria una segunda decision sobre lo mismo.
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
const formulaDeGolpe = (
  v: TalentVar,
  planos: string[] = [],
  bonos: string[] = [],
  /** Habilidades con bono de dano propio, segun la plantilla (`talentVars`). */
  conBono?: readonly string[],
  /** Stats que la plantilla declara: el bono no nombra las que no existen. */
  stats?: ReadonlySet<string>,
  /** Derivado de critico propio de esta habilidad (`critMult_<ability>`), si existe. */
  critVar: string = 'critMult',
): string => {
  /**
   * LA BASE PUEDE TENER VARIOS SUMANDOS.
   *
   * Cuando el template del golpe declara dos stats (`"{param4:F1P} ATK+{param5:F1P} Elemental
   * Mastery"`), `v.terms` trae los dos y cada coeficiente va con SU stat:
   *
   *   totalAtk * ctx_t_skill_param4 + emTotal * ctx_t_skill_param5
   *
   * Es lo que hace GO con `splitScaleDmgNode(['atk','eleMas'], [...])`. Sin esto el golpe se
   * calculaba con un solo stat y perdia el otro: el termino de ATK de Alhaitham desaparecia
   * por completo.
   */
  const base = v.terms?.length
    ? `(${v.terms.map((t) => `${statDeEscalado(t.stat)} * ctx_${idDeParam(v, t.param)}`).join(' + ')})`
    : `${statDeEscalado(v.scaling)} * ctx_${v.id}`;
  const conPlanos = planos.length ? `(${base} + ${planos.join(' + ')})` : base
  /**
   * Los `bonos` (un `dmgBonus` como el de la A2 de Alhaitham) van DENTRO del factor de
   * bono de dano, no del parentesis: son un +X % de dano, no un daño plano. Y entran
   * junto a los de elemento y habilidad, que es donde el juego los suma.
   */
  const bonoDeDano = bonos.length
    ? `(${dmgBonusFormula(v.element, v.ability, conBono, stats)}) + ${bonos.join(' + ')}`
    : dmgBonusFormula(v.element, v.ability, conBono, stats)
  return `${conPlanos} * ${critVar} * (1 + (${bonoDeDano})/100) * enemyDefMult * enemyResMult`;
};

/**
 * Formula del dano DIRECTO Lunar/Stellar Glimmer:
 *   (coef * %Ability * Stat * (1 + Reaction Base DMG Bonus)
 *    * (1 + EM Bonus + Reaction Bonus)) * RES * CRIT
 * No multiplica por DEF ni por DMG% regular. El coeficiente y los bonus
 * dependen del tipo de reaccion; los nombres de las variables son los que
 * declara la plantilla de Genshin.
 */
const formulaDeGolpeDirecto = (v: TalentVar, kind: string, critVar: string): string => {
  const base = v.terms?.length
    ? `(${v.terms.map((t) => `${statDeEscalado(t.stat)} * ctx_${idDeParam(v, t.param)}`).join(' + ')})`
    : `${statDeEscalado(v.scaling)} * ctx_${v.id}`;
  const spec: Record<string, { coef: string; base: string; bonus: string }> = {
    lunar_charged: {
      coef: '3',
      base: 'ctx_lunar_base_bonus',
      bonus: '(lunarReactionBonusTotal + if(cond_thunderingFuryBuff, 20, 0))',
    },
    lunar_bloom: {
      coef: '1',
      base: 'ctx_lunar_base_bonus',
      bonus: '(lunarReactionBonusTotal + if(cond_paradiseBuff, 10 + 2.5 * ctx_paradise_stacks, 0))',
    },
    lunar_crystallize: { coef: '1.6', base: 'ctx_lunar_base_bonus', bonus: 'lunarReactionBonusTotal' },
    stellar_swirl: {
      coef: '1',
      base: 'ctx_stellar_base_bonus',
      bonus: '(stellarReactionBonusTotal + if(cond_scarletProofBuff, 40, 0))',
    },
    stellar_conduct: {
      coef: 'if(ctx_stellar_conduct_hits <= 0, 1, min(2, 1.4 + 0.05 * min(12, ctx_stellar_conduct_hits)))',
      base: 'ctx_stellar_base_bonus',
      bonus: '(stellarReactionBonusTotal + if(cond_disenchantmentSet, 40, 0) + if(cond_thunderingFuryBuff, 20, 0))',
    },
  };
  const cfg = spec[kind];
  if (!cfg) return formulaDeGolpe(v, [], [], undefined, undefined, critVar);
  return `((${cfg.coef} * (${base}) * (1 + ${cfg.base} / 100) * (1 + lsEmBonus + ${cfg.bonus} / 100)) * enemyResMult * ${critVar})`;
};

/**
 * Etiqueta legible para el selector: el golpe, y de que habilidad sale.
 *
 * SIN EL SUFIJO `(1/2)` CUANDO EL GOLPE ES UNO SOLO
 * ------------------------------------------------
 * El dataset parte un golpe de doble escalado en dos parametros y los etiqueta `(1/2)` y
 * `(2/2)`, que suenan a dos mitades de una secuencia. No lo son: son los dos coeficientes del
 * mismo ataque, y la deduplicacion deja uno.
 *
 * Si se mostrara `(1/2)` sin que exista el `(2/2)`, el jugador buscaria un golpe que no esta.
 * En los golpes NORMALES el sufijo si es real (el 3-Hit de muchos personajes son dos mitades),
 * y ahi no se toca porque esos no llevan `terms`.
 */
const nombreDeGolpe = (v: TalentVar): string => {
  if (!v.terms?.length) return v.hit;
  return v.hit.replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();
};

/**
 * El id de contexto del OTRO coeficiente de un golpe.
 *
 * `v.terms` nombra los parametros del template (`param5`), pero la variable de contexto se
 * llama `t_skill_param5`. El prefijo y la habilidad salen de la propia variable, que ya los
 * lleva en su id (`t_skill_param4` -> `t_skill_param5`), y NO del template: el template
 * escribe `param5` sin saber como se llama su contexto.
 *
 * Si el parametro no tiene variable propia (pasa en algun dataset incompleto), se cae al
 * `ctx_` del nombre crudo, que es lo que el validador reportara como variable desconocida
 * en vez de dar un numero mal sin avisar.
 */
const idDeParam = (v: TalentVar, param: string): string =>
  v.id.replace(/param\d+$/, param) || param;

/** Minusculas y solo letras o digitos, para comparar nombres escritos distinto. */
function normalizar(t: string): string {
  return String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Si un efecto declarado aplica a un golpe concreto.
 *
 * DOS FORMAS DE DECLARARLO
 * ------------------------
 * `"skill"`          toda la habilidad: el Rush Attack y las tres proyecciones.
 * `"skill:projection"` SOLO los golpes cuyo nombre contenga "projection".
 *
 * POR QUE HACE FALTA LA SEGUNDA
 * -----------------------------
 * La A2 de Alhaitham da 0,1 % de EM a las **Projection Attacks**, y no al **Rush Attack**,
 * pero los dos son `skill`. Declararlo como `"skill"` metia el bono tambien en el Rush:
 * **16,3 % de error** medido a EM 400.
 *
 * POR QUE NO UN STAT NUEVO (`dmg_projection_`)
 * --------------------------------------------
 * Habria que declarar un stat por cada subgrupo de cada personaje en toda la plantilla, y
 * eso es "que la plantilla crezca con el contenido". Con la sintaxis en el valor, el
 * subgrupo vive donde vive el efecto.
 *
 * El prefijo se compara contra el NOMBRE del golpe, normalizado, no contra su id: el id es
 * `t_skill_param7` y no dice nada del golpe.
 */
function aplicaA(abilities: string[], v: TalentVar): boolean {
  const nombre = normalizar(v.hit);
  return abilities.some((regla) => {
    const [habilidad, subgrupo] = regla.split(':');
    if (habilidad !== v.ability) return false;
    /** Sin subgrupo: toda la habilidad. */
    if (!subgrupo) return true;
    return nombre.includes(normalizar(subgrupo));
  });
}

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
 * Una pasiva A4 solo existe si el personaje tiene fase 4 o mas; una C2, si tiene el
 * rango. Declarar el efecto y aplicarlo siempre daria numeros altos en builds que no
 * deberian tenerlo, sin ningun error.
 *
 * EL FILTRO ES EL MISMO DEL MOTOR. Antes era una tercera copia, y la unica que
 * cableaba los nombres: leia `perfil.base.ascension` directo, asi que la clave que la
 * plantilla declara (`phaseKey`) no servia aqui. Ahora es `requisitosCumplidos`.
 */
function efectosDePerfil(
  template: GameTemplate,
  profileId: string | undefined,
  extraer: (d: Parameters<typeof terminosPlanosDe>[0]) => { formula: string; abilities?: string[] }[],
): { formula: string; abilities?: string[] }[] {
  if (!profileId) return [];
  const declaradas = template.declaradas?.[profileId];
  if (!declaradas?.length) return [];

  const perfil = template.baseProfiles.find((p) => p.id === profileId);
  /**
   * Los valores de la base del perfil y los del contexto con sus valores POR
   * DEFECTO: aqui solo se generan formulas, y una condicion de la busqueda todavia
   * no esta elegida. Lo que importa es que la clave exista y no sea 0.
   */
  const valores = valoresDeRequisitos(perfil?.base ?? {}, {
    phaseKey: phaseKeyOf(template.leveling),
    constellationKey: constellationKeyOf(template.leveling),
    contexto: contextDefaults(template.context),
  });

  const out: { formula: string; abilities?: string[] }[] = [];
  for (const declarada of declaradas) {
    if (!requisitosCumplidos(declarada.requires, valores)) continue;
    out.push(...extraer(declarada));
  }
  return out;
}

/** Los terminos de daño PLANO (se suman al golpe antes del critico). */
const planosDePerfil = (template: GameTemplate, profileId: string | undefined) =>
  efectosDePerfil(template, profileId, terminosPlanosDe);

/** Los BONOS DE DANO en % (entran en el factor `1 + bono/100`). */
const bonosDePerfil = (template: GameTemplate, profileId: string | undefined) =>
  efectosDePerfil(template, profileId, bonosDeDanoDe);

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
  /**
   * Bonos de dano en % (`dmgBonus`), ya como formula. Van al factor `1 + bono/100`, no al
   * parentesis del golpe: son un +X % de dano, no un daño plano. Confundirlos cambia el
   * numero y el orden respecto al critico.
   */
  bonos: { formula: string; abilities?: string[] }[] = [],
  /**
   * Habilidades con bono de dano propio, tal como las declara la plantilla
   * (`talentVars.abilitiesWithBonus`). Sin declararlas, las de siempre.
   */
  abilitiesWithBonus?: readonly string[],
  /**
   * Las estadisticas que la plantilla DECLARA (`template.stats`).
   *
   * El bono de dano del golpe se escribe con esta lista delante: un termino cuyo stat
   * no existe no se emite, porque el motor valida las formulas al compilar y un
   * nombre de mas tumba la plantilla entera. Sin pasar la lista no se filtra, que es
   * el comportamiento de siempre.
   */
  stats?: ReadonlySet<string>,
  /** Derivados `critMult_<ability>` declarados por la plantilla para criticos por golpe. */
  critByAbility?: Readonly<Record<string, string>>,
  /** Reglas de golpes directos especiales (Lunar/Stellar) declaradas por la plantilla. */
  hitKinds?: readonly { kind: string; patterns: readonly string[] }[],
): ObjectiveDef[] {
  if (!variables?.length || !profileId) return [];

  /**
   * UN GOLPE CON DOS COEFICIENTES ES UN SOLO GOLPE.
   *
   * El dataset trae `param4` y `param5`, que son el ATK y el EM del MISMO ataque, pero
   * llegan como dos parametros y cada uno genera su variable. Sin deduplicar, el selector
   * ofrece "1-Mirror Projection Attack DMG (1/2)" y "(2/2)" como si fueran dos golpes, y
   * los dos calculan lo mismo.
   *
   * La clave es la lista de terminos, que es identica en las dos mitades. La primera
   * gana: es el orden del dataset, el mismo que usa GO.
   *
   * LA CLAVE INCLUYE LA HABILIDAD. Sin eso, el Rush Attack y la definitiva de Alhaitham
   * colisionan: los dos declaran `param1:atk + param2:em` porque cada habilidad numera sus
   * parametros desde uno, y el burst desaparecia del selector. Detectado al ver que
   * Alhaitham solo tenia 15 objetivos y ninguno de burst.
   */
  const vistos = new Set<string>();
  const golpes = variables.filter((v) => {
    if (!v.isHit) return false;
    if (!v.terms?.length) return true;
    const clave = `${v.ability}|${v.terms.map((t) => `${t.param}:${t.stat}`).join('|')}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
  if (golpes.length === 0) return [];

  return golpes.map((v) => {
    /** Un efecto sin `abilities` aplica a todos los golpes. */
    const aplicables = planos.filter((p) => !p.abilities?.length || aplicaA(p.abilities, v));
    const bonosAplicables = bonos.filter((b) => !b.abilities?.length || aplicaA(b.abilities, v));
    const critVar = critByAbility?.[v.ability] ?? 'critMult';
    /**
     * El texto del golpe decide si es dano directo Lunar/Stellar. Se excluyen
     * parametros que no son golpes aunque contengan "DMG" (Increase/Bonus/Duration).
     */
    const kind =
      /increase|bonus|duration/i.test(v.hit)
        ? undefined
        : hitKinds?.find((rule) =>
            rule.patterns.some((pattern) => v.hit.toLowerCase().includes(pattern.toLowerCase())),
          )?.kind;
    return {
      id: idDeObjetivoDeGolpe(v),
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
      formula: kind
        ? formulaDeGolpeDirecto(v, kind, critVar)
        : formulaDeGolpe(
            v,
            aplicables.map((p) => p.formula),
            bonosAplicables.map((b) => b.formula),
            abilitiesWithBonus,
            stats,
            critVar,
          ),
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
  const planosDePersonaje = planosDePerfil(template, profileId);
  /**
   * Dano plano declarado por la PLANTILLA por habilidad: un derivado con el nombre
   * convencional `flatBonus_<ability>` (p. ej. Song of Days Past 4pc) se suma al
   * parentesis del golpe de esa habilidad, igual que los planos de `declaradas`.
   */
  const planosDePlantilla = (template.derived ?? [])
    .filter((d) => d.id.startsWith('flatBonus_'))
    .map((d) => ({ formula: d.id, abilities: [d.id.slice('flatBonus_'.length)] }));
  const planos = [...planosDePersonaje, ...planosDePlantilla];
  const bonos = bonosDePerfil(template, profileId);
  /** Las habilidades con bono propio las declara la plantilla; sin ella, las de siempre. */
  const conBono = template.talentVars?.abilitiesWithBonus;
  /**
   * Las estadisticas que la plantilla declara. La formula del golpe no puede nombrar
   * ninguna que no exista: `allDmg_` en un juego sin ese stat es una formula rota.
   */
  const stats = new Set((template.stats ?? []).map((s) => s.id));
  const critPorHabilidad: Record<string, string> = {};
  for (const d of template.derived ?? []) {
    if (d.id.startsWith('critMult_')) critPorHabilidad[d.id.slice('critMult_'.length)] = d.id;
  }
  const generados = hitObjectivesOf(
    variables,
    profileId,
    planos,
    bonos,
    conBono,
    stats,
    critPorHabilidad,
    template.talentVars?.hitKinds,
  );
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
