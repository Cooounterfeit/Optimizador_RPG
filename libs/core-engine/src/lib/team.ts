import type { Ally, GameTemplate, Item, SkillSelection, TeamDef } from '@zenith/shared-types';

import { solve } from './optimizer.js';
import { currentLevel, projectProfile } from './leveling.js';

/**
 * Buffs del equipo
 * ================
 * Convierte los aliados de una plantilla en VALORES DE CONTEXTO que el
 * personaje optimizado recibe como constantes.
 *
 * Por que asi y no una formula compartida
 * ---------------------------------------
 * Si el receptor pudiera cambiar a un aliado, el grafo tendria un ciclo: mi
 * dano depende de tu ataque, tu ataque depende de mi dano. El juego no lo
 * permite y el motor tampoco (`topoSortDerived` lanza).
 *
 * La solucion es la del juego: cada aliado tiene una build FIJA. Se evalua SU
 * perfil, se sacan sus numeros, y el receptor los ve como constantes. Eso es
 * exactamente el flujo "uno por uno": optimizas a uno, lo guardas, y el
 * siguiente ya lo ve resuelto.
 */

export interface TeamContext {
  /**
   * Valores ya resueltos, con las claves SIN prefijo.
   *
   * El motor espera `party_all_shield` y le pone `ctx_` el mismo. Devolver
   * `ctx_party_all_shield` parece mas explicito pero NO funciona: el motor
   * busca la clave sin prefijo y no encuentra nada, y el buff vale 0 en
   * silencio. Es el fallo que costo encontrar esto.
   */
  context: Record<string, number>;
  /**
   * La plantilla con las variables de equipo DECLARADAS en su contexto.
   *
   * Hace falta porque el motor solo acepta variables que la plantilla declare:
   * una formula que mencione `ctx_party_all_shield` sin declararlo no compila.
   * Devolver la plantilla lista evita que cada llamante lo haga a mano y se
   * olvide —que es justo el fallo facil aqui—.
   */
  template: GameTemplate;
  /** Detalle por aliado, para que la UI explique de donde sale cada numero. */
  aportes: { profileId: string; buffs: { id: string; target: string; value: number }[] }[];
  /** Avisos: buffs que no se pudieron evaluar y por que. */
  avisos: string[];
}

/**
 * Prefijo del contexto segun el destino del buff.
 *
 * Los tres destinos se traducen a dos prefijos de contexto mas el propio
 * personaje: `self` no viaja, porque un buff de uno mismo ya esta en su build.
 */
const prefijo = (target: string): string | null => {
  if (target === 'self') return null;
  if (target === 'others') return 'ctx_party_others_';
  return 'ctx_party_all_';
};

/**
 * Evalua un aliado con SU build y devuelve el valor de cada buff.
 *
 * `build` es la equipacion puesta del aliado (ranura -> id de pieza). Sin ella
 * el aliado no aporta nada: un buff depende de sus numeros, no de su nombre.
 */
function evaluarAliado(
  template: GameTemplate,
  items: Item[],
  ally: Ally,
  build: Record<string, string> | undefined,
  objectiveId: string,
  ctxElegido: Record<string, number> = {},
  talentosDeAliado?: (profileId: string) => Record<string, number[]> | undefined,
): { values: Record<string, number>; avisos: string[] } {
  const avisos: string[] = [];
  if (!build || Object.keys(build).length === 0) {
    avisos.push(`${ally.profileId}: sin build puesta, no aporta nada`);
    return { values: {}, avisos };
  }

  /**
   * Se evalua con el motor, igual que la hoja del personaje: mismas formulas,
   * mismos numeros. Reimplementar el calculo aqui daria dos resultados.
   */
  const byId = new Map(items.map((i) => [i.id, i]));
  const piezas: Item[] = [];
  const slots = template.slots.map((s) => ({ ...s, optional: !byId.get(build[s.id] ?? '') }));
  for (const s of template.slots) {
    const it = byId.get(build[s.id] ?? '');
    if (!it) continue;
    // Una pieza por ranura: se clona para que el motor no la vea en dos sitios.
    piezas.push({
      ...it,
      id: `${it.id}@${s.id}`,
      slot: s.id,
      slots: undefined,
      exclusiveGroup: undefined,
      requires: undefined,
    });
  }

  const tpl: GameTemplate = { ...template, budgets: [], slots };
  let vars: Map<string, number>;
  try {
    const r = solve(
      {
        template: tpl,
        items: piezas,
        profileId: ally.profileId,
        objectiveId,
        constraints: [],
        topN: 1,
        skills: {} as SkillSelection,
      } as never,
      { deadlineMs: 2000 },
    );
    const b = r.builds[0];
    if (!b) {
      avisos.push(`${ally.profileId}: su build no produce ningun resultado`);
      return { values: {}, avisos };
    }
    vars = new Map(Object.entries(b.finalStats));
    // Los derivados tambien hacen falta: un escudo suele ser "24 % del HP".
    for (const [k, v] of Object.entries(b.derivedStats ?? {})) vars.set(k, v);
    /**
     * Y las variables `base_*`, que es lo que usa un buff del juego real:
     * Bennett da "56 % del ATK base de Bennett", no del total. Sin ellas la
     * formula falla con "variable desconocida" y el buff vale 0 en silencio.
     */
    const perfil = tpl.baseProfiles.find((p) => p.id === ally.profileId);
    /**
     * Los `base_*` del aliado tienen que ser los de SU nivel, no los del nivel 1.
     *
     * El buff real depende de eso: Bennett da "56 % del ATK base de Bennett", y
     * su ATK base al 90 no es el del nivel 1. Se midio antes de esto: el buff
     * salia 16.15 en vez de 192.5, doce veces menos, y nadie lo veia porque el
     * numero era plausible.
     *
     * `projectProfile` es el mismo camino que usa la hoja del personaje.
     */
    let baseAliado = perfil?.base ?? {};
    const nivelAliado = perfil ? currentLevel(tpl, perfil) : null;
    if (perfil && nivelAliado !== null && nivelAliado < (tpl.leveling?.max ?? 0)) {
      const proy = projectProfile(tpl, perfil, tpl.leveling?.max ?? 90);
      if (proy.ok) baseAliado = { ...baseAliado, ...proy.base };
    }
    for (const [k, v] of Object.entries(baseAliado)) {
      if (typeof v === 'number') vars.set(`base_${k}`, v);
    }
    /**
     * Y el CONTEXTO de la plantilla, que es de donde sale un ratio de talento.
     *
     * "56 % del ATK base" o "60 % de bono de dano" no son constantes del juego:
     * son parametros del burst del ALIADO, y la plantilla los declara con `from`
     * apuntando a `talents`. Sin exponerlos aqui la formula falla con
     * `variable desconocida "ctx_allyAtkRatio"` y el buff vale 0 EN SILENCIO.
     *
     * Se midio: Bennett y Mona no aportaban nada mientras la interfaz decia que
     * estaban puestos, y el unico que sumaba era el `15` escrito a mano.
     *
     * Ojo con el `from`: la serie de talento es la DEL ALIADO, no la del
     * personaje que se optimiza. Por eso se resuelve aqui y no se hereda del
     * llamante.
     */
    const series = talentosDeAliado ? talentosDeAliado(ally.profileId) : undefined;
    /**
     * El nivel de talento lo nombra la plantilla (`talentVars.levelContext`), igual
     * que en el motor. Sin defecto: si la plantilla no declara `talentVars` no hay
     * escalon con el que indexar la serie, y adivinar un nombre hacia que el buff
     * del aliado saliera con el escalon equivocado, sin ningun error.
     */
    const claveNivelTalento = template.talentVars?.levelContext;
    const nivelDef =
      claveNivelTalento === undefined
        ? 0
        : (template.context?.values?.[claveNivelTalento]?.default ?? 10);
    for (const [id, def] of Object.entries(template.context?.values ?? {})) {
      const pedido = ctxElegido[id];
      if (pedido !== undefined) {
        vars.set(`ctx_${id}`, pedido);
        continue;
      }
      /**
       * `from.profileKey`: el valor sale de la base del ALIADO, igual que en el
       * motor. Las claves heredadas (`char_level`, ...) no se reescriben aqui a
       * proposito: el buff de un aliado nunca las uso y cambiar eso moveria
       * numeros que ya estan verificados.
       */
      const profileKey = def.from && 'profileKey' in def.from ? def.from.profileKey : undefined;
      if (profileKey !== undefined) {
        const delPerfil = baseAliado[profileKey];
        vars.set(`ctx_${id}`, typeof delPerfil === 'number' ? delPerfil : def.default);
        continue;
      }
      if (def.from && 'path' in def.from && series && claveNivelTalento !== undefined) {
        const serie = series[def.from.path];
        if (serie?.length) {
          const i = Math.min(serie.length - 1, Math.max(0, Math.round(nivelDef) - 1));
          vars.set(`ctx_${id}`, serie[i]);
          continue;
        }
      }
      vars.set(`ctx_${id}`, def.default);
    }
    for (const [id, def] of Object.entries(template.context?.conditionals ?? {})) {
      const pedido = ctxElegido[id];
      const v = pedido === undefined ? def.default : pedido;
      vars.set(`cond_${id}`, Number.isFinite(v) ? (v >= 0.5 ? 1 : 0) : def.default);
    }
  } catch (e) {
    avisos.push(`${ally.profileId}: ${(e as Error).message}`);
    return { values: {}, avisos };
  }

  /**
   * Se evaluan las formulas de sus buffs con las variables de SU build.
   *
   * El lenguaje es el mismo de la plantilla, asi que un Maestro escribe
   * `0.24 * totalHp` y no hay que inventar un mini-lenguaje para los buffs.
   *
   * La clave lleva el DESTINO delante: un aliado puede dar un buff con el mismo
   * id a dos publicos distintos ("+10 % a todos" y "+20 % a los demas"), y sin
   * el destino en la clave el segundo pisaba al primero en silencio.
   */
  const values: Record<string, number> = {};
  for (const buff of ally.buffs ?? []) {
    let v: number | null = null;
    try {
      v = compileSimple(buff.formula, vars);
    } catch (e) {
      avisos.push(`${ally.profileId}/${buff.id}: ${(e as Error).message}`);
      continue;
    }
    if (!Number.isFinite(v)) continue;
    values[`${buff.target}:${buff.id}`] = v;
  }
  return { values, avisos };
}

/**
 * Evaluador de expresiones aritmeticas para buffs de aliado.
 *
 * POR QUE NO `new Function`
 * -------------------------
 * La formula viene de una plantilla, y una plantilla puede venir de otro autor.
 * `new Function` sobre ese texto es ejecucion de codigo ajeno, y ademas exige
 * `'unsafe-eval'` en la CSP. El motor ya tiene su compilador para esto; aqui se
 * necesita un subconjunto minimo y se escribe un parser de descenso recursivo.
 *
 * Lo que acepta: numeros, variables, `+ - * /`, parentesis, unario menos y
 * `min(a, b)` / `max(a, b)`. Es lo que hace falta para un buff real: "56 % del
 * ATK base con tope de 674" necesita `min`.
 */
export function compileSimple(formula: string, vars: Map<string, number>): number {
  const src = formula;
  let i = 0;

  const ws = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
  };

  const numero = (): number => {
    ws();
    const inicio = i;
    while (i < src.length && /[\d.]/.test(src[i])) i++;
    if (inicio === i) throw new Error(`numero esperado en ${inicio}`);
    const n = Number(src.slice(inicio, i));
    if (!Number.isFinite(n)) throw new Error(`numero invalido en ${inicio}`);
    return n;
  };

  const variable = (): number => {
    ws();
    const inicio = i;
    while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++;
    if (inicio === i) throw new Error(`variable esperada en ${inicio}`);
    const nombre = src.slice(inicio, i);
    const v = vars.get(nombre);
    if (v === undefined) throw new Error(`variable desconocida "${nombre}"`);
    return v;
  };

  // expr := term (('+'|'-') term)*
  const expr = (): number => {
    let v = term();
    for (;;) {
      ws();
      const c = src[i];
      if (c !== '+' && c !== '-') break;
      i++;
      const r = term();
      v = c === '+' ? v + r : v - r;
    }
    return v;
  };

  // term := unary (('*'|'/') unary)*
  const term = (): number => {
    let v = unary();
    for (;;) {
      ws();
      const c = src[i];
      if (c !== '*' && c !== '/') break;
      i++;
      const r = unary();
      if (c === '/' && r === 0) throw new Error('division por cero');
      v = c === '*' ? v * r : v / r;
    }
    return v;
  };

  // unary := '-' unary | '(' expr ')' | min(expr, expr) | max(expr, expr) | numero | variable
  const unary = (): number => {
    ws();
    if (src[i] === '-') {
      i++;
      return -unary();
    }
    if (src[i] === '(') {
      i++;
      const v = expr();
      ws();
      if (src[i] !== ')') throw new Error('falta cerrar parentesis');
      i++;
      return v;
    }

    /**
     * `min` y `max`: los pide un buff real con tope ("56 % del ATK base, hasta
     * 674"). Se reconocen como palabra antes que como variable para que no se
     * confundan con un stat llamado igual.
     */
    const palabra = /^(min|max)\b/.exec(src.slice(i));
    if (palabra) {
      i += palabra[1].length;
      ws();
      if (src[i] !== '(') throw new Error(`falta "(" tras ${palabra[1]}`);
      i++;
      const a = expr();
      ws();
      if (src[i] !== ',') throw new Error('min/max necesitan dos argumentos');
      i++;
      const b = expr();
      ws();
      if (src[i] !== ')') throw new Error('falta cerrar parentesis de min/max');
      i++;
      return palabra[1] === 'min' ? Math.min(a, b) : Math.max(a, b);
    }

    if (/[\d.]/.test(src[i] ?? '')) return numero();
    return variable();
  };

  const v = expr();
  ws();
  if (i < src.length) throw new Error(`sobra texto en ${i}`);
  return v;
}

/**
 * Resuelve los buffs del equipo a contexto.
 *
 * `builds` es la equipacion de cada aliado, por `profileId`. El que falta se
 * salta con un aviso: es preferible optimizar sin ese buff que no optimizar.
 */
export function teamContext(
  template: GameTemplate,
  items: Item[],
  builds: Record<string, Record<string, string> | undefined>,
  objectiveId: string,
  ctxElegido: Record<string, number> = {},
  opciones: {
    /** Series de talento del aliado, para resolver los `from` de su contexto. */
    talentosDeAliado?: (profileId: string) => Record<string, number[]> | undefined;
  } = {},
): TeamContext {
  const team: TeamDef = template.team ?? { maxSize: 4, stacking: 'max' };
  /**
   * Quienes son los aliados, en este orden:
   *
   *  1. `allies`: el formato viejo, que nombra a cada uno. Se sigue leyendo.
   *  2. `allyBuffs`: un catalogo de FORMULAS sin nombres. Entonces son aliados
   *     los perfiles que el jugador tenga elegidos (los que traen build), y
   *     cada uno recibe el catalogo entero. Un perfil cuyo burst no exponga el
   *     parametro que la formula pide aporta 0, que es la verdad.
   */
  const aliados: Ally[] = template.allies?.length
    ? template.allies.slice(0, team.maxSize)
    : (template.allyBuffs ?? []).length
      ? Object.keys(builds)
          .filter((id) => builds[id])
          .slice(0, team.maxSize)
          .map((profileId) => ({ profileId, buffs: [...(template.allyBuffs ?? [])] }))
      : [];

  const context: Record<string, number> = {};
  const aportes: TeamContext['aportes'] = [];
  const avisos: string[] = [];

  /**
   * Se acumulan por (prefijo + id). El modo `max` es la regla de los buffs no
   * acumulables: dos escudos no se suman, gana el mas fuerte.
   */
  const acumulado = new Map<string, number>();

  for (const ally of aliados) {
    const { values, avisos: av } = evaluarAliado(
      template,
      items,
      ally,
      builds[ally.profileId],
      objectiveId,
      ctxElegido,
      opciones.talentosDeAliado,
    );
    avisos.push(...av);

    const detalle: TeamContext['aportes'][number] = {
      profileId: ally.profileId,
      buffs: [],
    };

    for (const buff of ally.buffs ?? []) {
      // La clave lleva el destino: ver el comentario en `evaluarAliado`.
      const v = values[`${buff.target}:${buff.id}`];
      if (v === undefined) continue;
      detalle.buffs.push({ id: buff.id, target: buff.target, value: v });

      const pre = prefijo(buff.target);
      if (!pre) continue;
      /**
       * La clave va SIN `ctx_`: el motor lo anade al exponer el contexto. El
       * prefijo de destino (`party_all_` / `party_others_`) si se guarda, porque
       * distingue a quien llega el buff.
       */
      const clave = `${pre.replace(/^ctx_/, '')}${buff.id}`;
      const previo = acumulado.get(clave);
      const modo = buff.stack === 'sum' ? 'sum' : team.stacking;

      const siguiente =
        previo === undefined
          ? v
          : modo === 'max'
            ? Math.max(previo, v)
            : previo + v;
      acumulado.set(clave, siguiente);
    }

    aportes.push(detalle);
  }

  /**
   * Se acumula con la clave SIN prefijo `ctx_`: el motor lo pone el mismo al
   * exponer el contexto. Guardar `ctx_...` aqui haria que el motor no lo
   * encontrara y el buff valdria 0 en silencio.
   */
  for (const [k, v] of acumulado) context[k] = v;

  /**
   * Se declaran las variables en el contexto de la plantilla.
   *
   * El motor compila las formulas contra las variables DECLARADAS: mencionar
   * `ctx_party_all_shield` sin declararlo lanza "variable desconocida". Se
   * declaran aqui, en un solo sitio, en vez de pedirle al Maestro que repita
   * cada buff a mano en el bloque de contexto.
   *
   * El rango es abierto (`min`/`max` sin definir): un buff puede valer cualquier
   * cosa, y recortarlo inventaria un limite que el juego no tiene.
   */
  const valores = { ...(template.context?.values ?? {}) };
  for (const id of Object.keys(context)) {
    if (valores[id]) continue;
    valores[id] = { label: id.replace(/^party_(all|others)_/, ''), default: 0 };
  }

  const conContexto: GameTemplate = {
    ...template,
    context: {
      values: valores,
      conditionals: { ...(template.context?.conditionals ?? {}) },
    },
  };

  return { context, template: conContexto, aportes, avisos };
}
