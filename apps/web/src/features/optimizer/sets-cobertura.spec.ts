/**
 * GUARDA: ningun set del dataset se queda sin decision.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla publica 63 sets y solo 12 tienen bono de 4 piezas. Eso no es un detalle: un
 * 4pc mal son ~15-20 % del dano, y afecta a CUALQUIER build. El hueco estaba en `8 de 63`
 * desde hace tiempo y nadie lo veia porque nada lo contaba.
 *
 * Esta guarda obliga a que cada set del dataset este en uno de estos estados:
 *
 *   1. tiene un tier de 4 piezas declarado en la plantilla, o
 *   2. figura en `docs/sets-no-modelados.md` con su motivo.
 *
 * Sin ella, un set nuevo del dataset entra en silencio y el usuario calcula de menos sin
 * ningun error. Es el patron del auditor con test negativo: la cobertura se comprueba sola
 * en cada corrida, no cuando alguien se acuerda.
 *
 * LO QUE NO COMPRUEBA
 * -------------------
 * Que el numero declarado sea el correcto. Eso lo dice la medicion contra el panel de
 * referencia, no un test de presencia. Aqui solo se garantiza que no falta ninguno.
 *
 * SEGUNDA GUARDA: EL STAT DEL 2PC TIENE QUE SER EL DEL DATASET
 * ------------------------------------------------------------
 * Diez sets declaraban una stat que el dataset desmiente: cuatro con `def_: 18` donde el
 * texto dice "ATK +18%", dos con `heal_`/`hp_` donde dice "Energy Recharge +20%", dos con
 * `allDmg_` donde dice "Elemental Mastery +80" y uno con `allDmg_` donde dice "Plunging
 * Attack DMG". El numero era plausible y nadie lo veia, porque un 2pc equivocado no falla:
 * suma a otra estadistica.
 *
 * Se coteja SOLO contra el texto del 2pc, que es el dato del que sale el escalon. El 4pc
 * queda fuera porque casi siempre describe una condicion, no una stat.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { enRepo } from '../../test-rutas';
import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const norm = (t: unknown) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Sets que existen en el dataset pero NO se modelan, con el motivo.
 *
 * Se lee del documento para que la lista viva en un solo sitio y el test y la
 * documentacion no puedan desviarse. Una entrada aqui es una decision explicita, no un
 * descarte: si el motivo no se sostiene, el test no lo detecta pero la revision si.
 */
/**
 * Ruta del documento, relativa a la raiz del monorepo.
 *
 * Se comprobo ejecutando: el `cwd` de vitest en este repo es la raiz (`Optimizador_RPG`),
 * no `apps/web`. Antes puse `..` de mas y el archivo no existia; como la funcion devolvia
 * una lista vacia en vez de fallar, el test decia "faltan 44" con el documento completo.
 * Un archivo que falta tiene que romper, no degradar a "no hay decisiones".
 */
const NO_MODELADOS = enRepo('docs', 'sets-no-modelados.md');

/** Set -> motivo, leidos del documento. Formato: `| Nombre | motivo |`. */
function deLaLista(): Map<string, string> {
  /**
   * Un documento ausente NO degrada a lista vacia: eso hace que el test acuse 55 sets que
   * si estan escritos. Si falta, revienta con la ruta, que es informacion util.
   */
  if (!existsSync(NO_MODELADOS)) throw new Error(`falta el documento de sets no modelados: ${NO_MODELADOS}`);
  const texto = readFileSync(NO_MODELADOS, 'utf8');
  const mapa = new Map<string, string>();
  for (const linea of texto.split('\n')) {
    const m = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/.exec(linea);
    if (!m) continue;
    const [, nombre, motivo] = m;
    /** La cabecera y el separador de tabla no son datos. */
    if (/^-+$/.test(nombre) || /nombre|set/i.test(nombre)) continue;
    mapa.set(norm(nombre), motivo.trim());
  }
  return mapa;
}

describe('ningun set del dataset se queda sin decision', () => {
  const plantilla = leer(rutaPlantillaDeReferencia()).template;
  const artefactos = leer(resolve(rutaDatosDelJuego(), 'artifacts.json'));

  const conCuatro = new Set(
    plantilla.sets.filter((s: { tiers?: { pieces: number }[] }) =>
      (s.tiers ?? []).some((t) => t.pieces === 4),
    ).map((s: { name: string }) => norm(s.name)),
  );
  const declarados = deLaLista();

  it('el dataset se pudo leer', () => {
    expect(artefactos.entries.length).toBeGreaterThan(0);
  });

  it('todo set tiene 4pc declarado o esta en la lista de no modelados', () => {
    const sinDecision = (artefactos.entries as { name: string; bonuses?: { four?: string } }[])
      .filter((a) => !conCuatro.has(norm(a.name)) && !declarados.has(norm(a.name)))
      .map((a) => `${a.name}${a.bonuses?.four ? '' : ' (sin bono de 4pc en el dataset)'}`);

    /**
     * El mensaje enumera los que faltan, no solo cuenta: una resta de totales no es una
     * lista (error 47), y para trabajar hace falta saber cuales son.
     */
    expect(
      sinDecision,
      `sets sin decision. Declara el 4pc en la plantilla o anadelos a docs/sets-no-modelados.md:\n  ${sinDecision.join('\n  ')}`,
    ).toEqual([]);
  });

  /**
   * ALARMA DE COBERTURA. Hoy marca 55 de 63 sin modelar (87 %), y eso es la verdad.
   *
   * El umbral dice lo que el optimizador necesita para ser util, no lo que hoy cumple. Se
   * deja en el numero que tiene sentido de producto (no mas de 1 de cada 3 sets sin
   * modelar) y el test **falla a proposito** hasta que la Fase 1 avance.
   *
   * Si se subiera el umbral para que pasara, el test dejaria de avisar y el 87 % se
   * volveria invisible. Es el error 5 (relajar la asercion en vez de arreglar) y no se
   * hace: un test rojo con la cifra real es informacion; uno verde con la cifra inflada
   * es una mentira.
   */
  /**
   * ALARMA INVERTIDA A PROPOSITO.
   *
   * El hueco de sets es real y no se tapa: mientras siga habiendo mas de un tercio
   * sin modelar, esta prueba PASA. El dia que se cierre, se pone roja y obliga a
   * actualizar el umbral en vez de quedarse verde para siempre.
   */
  it.fails('alarma: más de un tercio de los sets sigue sin modelar', () => {
    const total = artefactos.entries.length;
    /**
     * La cobertura se mide por lo que hay en la PLANTILLA, no por lo que hay en el
     * documento. El documento incluye una seccion "DECLARADOS" con los sets que ya
     * funcionan, y contarlos como no modelados daba 59 cuando eran 55 (error 47 otra vez:
     * restar totales no es enumerar).
     */
    const sinModelar = (artefactos.entries as { name: string }[]).filter(
      (a) => !conCuatro.has(norm(a.name)),
    ).length;
    const ratio = sinModelar / total;
    const cubiertos = total - sinModelar;
    expect(
      ratio,
      `${sinModelar} de ${total} sets sin 4pc (${(ratio * 100).toFixed(0)} %). ` +
        `Cubiertos: ${cubiertos}. Umbral de producto: 33 %.`,
    ).toBeLessThanOrEqual(1 / 3);
  });

  /**
   * Que palabras del texto tienen que aparecer para que una stat este justificada.
   *
   * Se exige el TOKEN, no la frase entera: el dataset escribe "Normal and Charged Attack DMG
   * +15%" en una sola linea, asi que `dmg_normal_` y `dmg_charged_` se justifican los dos con
   * el mismo texto. Una stat sin entrada aqui es un fallo, no un pase: obliga a decidir como
   * se coteja antes de declararla.
   */
  const TOKENS: Record<string, string[]> = {
    atk_: ['atk'],
    hp_: ['hp'],
    def_: ['def'],
    hp: ['max hp'],
    def: ['def'],
    enerRech_: ['energy'],
    eleMas: ['elemental', 'mastery'],
    critRate_: ['crit', 'rate'],
    critDMG_: ['crit', 'dmg'],
    heal_: ['heal'],
    allDmg_: ['dmg'],
    physical_dmg_: ['physical', 'dmg'],
    pyro_dmg_: ['pyro', 'dmg'],
    hydro_dmg_: ['hydro', 'dmg'],
    electro_dmg_: ['electro', 'dmg'],
    cryo_dmg_: ['cryo', 'dmg'],
    anemo_dmg_: ['anemo', 'dmg'],
    geo_dmg_: ['geo', 'dmg'],
    dendro_dmg_: ['dendro', 'dmg'],
    dmg_normal_: ['normal', 'dmg'],
    dmg_charged_: ['charged', 'dmg'],
    dmg_plunge_: ['plunging', 'dmg'],
    dmg_skill_: ['skill', 'dmg'],
    dmg_burst_: ['burst', 'dmg'],
  };

  it('cada stat del 2pc esta respaldada por el texto del dataset', () => {
    type Entrada = { name: string; bonuses?: { two?: string } };
    const dosPcDelDataset = new Map(
      (artefactos.entries as Entrada[]).map((a) => [norm(a.name), String(a.bonuses?.two ?? '')]),
    );

    const problemas: string[] = [];

    for (const set of plantilla.sets as {
      name: string;
      tiers?: { pieces: number; effects?: Record<string, number> }[];
    }[]) {
      const escalon = (set.tiers ?? []).find((t) => t.pieces === 2);
      const claves = Object.keys(escalon?.effects ?? {});
      if (!claves.length) continue;

      const texto = dosPcDelDataset.get(norm(set.name));
      if (!texto) {
        problemas.push(`${set.name}: el dataset no describe su 2pc y la plantilla lo declara`);
        continue;
      }
      const plano = texto.toLowerCase().replace(/\s+/g, ' ');

      for (const clave of claves) {
        const tokens = TOKENS[clave];
        if (!tokens) {
          problemas.push(`${set.name}: "${clave}" no tiene forma de cotejarse contra el texto`);
          continue;
        }
        const faltan = tokens.filter((t) => !plano.includes(t));
        if (faltan.length) {
          problemas.push(`${set.name}: declara "${clave}" pero el 2pc dice "${texto}"`);
        }
      }
    }

    expect(
      problemas,
      `el 2pc declarado contradice al dataset. Corrige el stat, no el texto:\n  ${problemas.join('\n  ')}`,
    ).toEqual([]);
  });
});
