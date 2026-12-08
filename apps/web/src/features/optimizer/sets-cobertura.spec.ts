/**
 * GUARDA: ningun set del dataset se queda sin decision.
 *
 * POR QUE EXISTE
 * --------------
 * La plantilla publica 63 sets y solo 8 tienen bono de 4 piezas. Eso no es un detalle: un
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
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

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
const NO_MODELADOS = resolve(process.cwd(), '..', 'docs', 'sets-no-modelados.md');

/** Set -> motivo, leidos del documento. Formato: `| Nombre | motivo |`. */
function deLaLista(): Map<string, string> {
  if (!existsSync(NO_MODELADOS)) return new Map();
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
   * La lista de no modelados no puede crecer sin control: si la mayoria de los sets no
   * se modela, el optimizador no sirve aunque el test este verde. Este umbral es una
   * alarma, no una meta.
   */
  it('la lista de no modelados no supera al 60 % de los sets', () => {
    const total = artefactos.entries.length;
    const ratio = declarados.size / total;
    expect(
      ratio,
      `${declarados.size} de ${total} sets sin modelar (${(ratio * 100).toFixed(0)} %)`,
    ).toBeLessThanOrEqual(0.6);
  });
});
