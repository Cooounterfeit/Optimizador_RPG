/**
 * `finalStats` TIENE QUE INCLUIR LAS PASIVAS DE LA PIEZA.
 *
 * EL DEFECTO
 * ----------
 * `materializar` reconstruye `totals` para cada build y sumaba:
 *
 *   - `it.stats`                  stats de la pieza        SI
 *   - los escalones de conjunto                           SI
 *   - `L.efectosDeclarados`       pasivas del PERSONAJE   SI
 *   - `it.passives`               pasivas de la PIEZA     **NO**
 *
 * Consecuencia: con un arma de pasiva, `finalStats` no incluye ese bono y la ficha le dice al
 * jugador que su arma no da nada.
 *
 * QUE NO ESTABA ROTO
 * ------------------
 * El `score` SI la lleva: el vector del candidato la suma en `optimizer.ts:1588`, y
 * `passives.spec.ts:68-75` ya lo fija. Lo que mentia era la ficha de estadisticas.
 *
 * SE MIDE CON `atk_`, NO CON UN BONO ELEMENTAL
 * -------------------------------------------
 * Los `sel_*` solo existen tras hidratar, y este test usa la plantilla cruda. `atk_` no
 * depende de ningun selector, asi que aisla el defecto sin arrastrar otro.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { solve } from '@zenith/core-engine';
import { hidratarPerfiles } from '@zenith/datasets';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from './referencia';

const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

/**
 * HIDRATADA, no cruda.
 *
 * `analyzeDirections` recorre todos los derivados, y `dmgBonus` nombra `base_sel_pyro` y
 * compania. Esas claves solo existen cuando el perfil se hidrata con el catalogo. Con la
 * plantilla cruda el motor lanza «Variable desconocida "base_sel_physical"» antes de llegar
 * al defecto que este test mide.
 */
const { template: plantilla } = hidratarPerfiles(
  leer(rutaPlantillaDeReferencia()).template,
  leer(`${rutaDatosDelJuego()}/characters.json`),
);
const perfil = plantilla.baseProfiles.find((p: { id: string }) => p.id === 'Alhaitham');

const pieza = (id: string, slot: string, stats: Record<string, number>, passives?: unknown[]) => ({
  id,
  slot,
  setId: null,
  name: id,
  level: 20,
  rarity: 5,
  stats,
  ...(passives ? { passives } : {}),
});

function evaluarCon(items: unknown[], objectiveId = 'maxAtk') {
  const res = solve(
    {
      template: {
        ...plantilla,
        budgets: [],
        slots: plantilla.slots.map((s: { id: string }) => ({ ...s, optional: s.id !== 'goblet' })),
      },
      items,
      profileId: perfil.id,
      objectiveId,
      constraints: [],
      topN: 1,
      skills: {},
      context: { crit_mode: 1, enemy_level: 100, enemy_res: 10 },
    } as never,
    { deadlineMs: 5000 },
  );
  const b = res.builds[0];
  if (!b) throw new Error('sin builds');
  return b;
}

describe('finalStats incluye las pasivas de la pieza', () => {
  const porStat = pieza('stat', 'goblet', { atk_: 20 });
  const porPasiva = pieza('pasiva', 'goblet', {}, [{ statId: 'atk_', value: 20 }]);

  it('el score ya las llevaba: stat y pasiva puntuan igual', () => {
    const a = evaluarCon([porStat]);
    const b = evaluarCon([porPasiva]);
    expect(b.score, 'el score no lleva la pasiva: seria un defecto DISTINTO').toBeCloseTo(a.score, 6);
  });

  /**
   * El aserto que falla hoy. La pasiva da +20 % de ATK; `finalStats.atk_` tiene que verlo.
   */
  it('finalStats.atk_ ve el bono dado por pasiva', () => {
    const b = evaluarCon([porPasiva]);
    expect(b.finalStats.atk_, 'la pasiva de la pieza no entra en finalStats').toBeCloseTo(20, 4);
  });

  it('finalStats de la pasiva y del stat dan lo mismo', () => {
    const a = evaluarCon([porStat]);
    const b = evaluarCon([porPasiva]);
    expect(b.finalStats.atk_).toBeCloseTo(a.finalStats.atk_, 4);
  });

  /** Control: sin pasiva no se inventa nada. */
  it('sin pasiva, el stat vale 0', () => {
    const b = evaluarCon([pieza('vacio', 'goblet', {})]);
    expect(b.finalStats.atk_ ?? 0).toBeCloseTo(0, 4);
  });
});
