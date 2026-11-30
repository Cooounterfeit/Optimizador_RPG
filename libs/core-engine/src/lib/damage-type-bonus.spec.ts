import { describe, expect, it } from 'vitest';

import type { GameTemplate } from '@zenith/shared-types';

import { solve } from './optimizer.js';

/**
 * El bono de un tipo de dano se puede pedir por separado
 * ===================================================
 * Antes no lo hacía, y `importGood` rechazaba cualquier GOOD real con
 * "The game does not declare inventory rules". Este test fija que ya las tiene,
 * y que el bono fisico es una cosa que se puede pedir.
 *
 * No comprueba el GOOD entero (eso necesita el archivo del usuario): comprueba
 * la forma del contrato, que es lo que el codigo tiene que garantizar.
 */

const plantilla = (): GameTemplate => ({
  schemaVersion: '0.1',
  gameId: 'elemental',
  name: 'Elemental game',
  description: '',
  stats: [
    { id: 'atk', name: 'ATQ', unit: 'flat' },
    { id: 'atk_', name: 'ATQ %', unit: 'percent' },
    { id: 'critRate_', name: 'Prob. critico', unit: 'percent' },
    { id: 'critDMG_', name: 'Dano critico', unit: 'percent' },
    { id: 'physical_dmg_', name: 'Bono fisico', unit: 'percent' },
  ],
  slots: [
    { id: 'weapon', name: 'Arma' },
    { id: 'flower', name: 'Flor' },
    { id: 'plume', name: 'Pluma' },
  ],
  sets: [],
  derived: [
    { id: 'totalAtk', name: 'ATQ total', formula: 'base_atk * (1 + atk_/100) + atk' },
    { id: 'critRateEff', name: 'Critico efectivo', formula: 'min(base_critRate_ + critRate_, 100)' },
    { id: 'critMult', name: 'Multiplicador critico', formula: '1 + (critRateEff/100) * (base_critDMG_ + critDMG_)/100' },
    // El derivado que faltaba: el bono fisico aislado.
    { id: 'physicalBonus', name: 'Bono de dano fisico', formula: 'physical_dmg_ * base_sel_physical', unit: '%' },
  ],
  objectives: [
    { id: 'dps', name: 'DPS (dano por golpe)', description: '', kind: 'nonlinear', formula: 'totalAtk * critMult' },
    {
      id: 'hitPhysical',
      name: 'Golpe fisico',
      description: 'Solo bono fisico.',
      kind: 'nonlinear',
      formula: 'totalAtk * critMult * (1 + physicalBonus/100)',
    },
  ],
  baseProfiles: [
    {
      id: 'Eula',
      name: 'Eula',
      // El fisico activado: antes estaba a 0 en TODOS los perfiles.
      base: { atk: 342, atk_: 0, critRate_: 5, critDMG_: 50, physical_dmg_: 0, sel_physical: 1 },
    },
  ],
  constrainableStats: [],
});

const piezas = () => [
  { id: 'w', slot: 'weapon', setId: null, name: 'W', level: 1, stats: { atk: 100 } },
  { id: 'f1', slot: 'flower', setId: null, name: 'F1', level: 1, stats: { atk: 40 } },
  { id: 'f2', slot: 'flower', setId: null, name: 'F2', level: 1, stats: { atk: 20, physical_dmg_: 58.3 } },
  { id: 'p1', slot: 'plume', setId: null, name: 'P1', level: 1, stats: { atk: 30 } },
];

describe('el bono fisico se puede pedir y cuenta', () => {
  it('el optimo de golpe fisico lleva bono fisico; el de dano general, no', () => {
    /**
     * Es la prueba de que `sel_physical` y el derivado funcionan. Si el perfil
     * lo ignorara, los dos objetivos elegirian la misma pieza (la de mas
     * ataque) y el bono fisico daria igual.
     */
    const fisico = solve({
      template: plantilla(),
      items: piezas() as never,
      profileId: 'Eula',
      objectiveId: 'hitPhysical',
      constraints: [],
      topN: 1,
    });
    const general = solve({
      template: plantilla(),
      items: piezas() as never,
      profileId: 'Eula',
      objectiveId: 'dps',
      constraints: [],
      topN: 1,
    });

    // Con bono fisico, la pieza de 58,3 % gana aunque de menos ataque.
    expect(fisico.builds[0].itemIds).toContain('f2');
    // Sin el, gana la de mas ataque: el bono no aporta nada.
    expect(general.builds[0].itemIds).toContain('f1');
  });

  it('la build expone el derivado para poder auditarla', () => {
    const r = solve({
      template: plantilla(),
      items: piezas() as never,
      profileId: 'Eula',
      objectiveId: 'hitPhysical',
      constraints: [],
      topN: 1,
    });
    const b = r.builds[0];
    // `finalStats` sigue siendo solo stats: el contrato no cambia.
    expect(Object.keys(b.finalStats).sort()).toEqual(
      ['atk', 'atk_', 'critDMG_', 'critRate_', 'physical_dmg_'].sort(),
    );
    // Y los derivados van aparte, con el valor real.
    expect(b.derivedStats?.physicalBonus).toBeCloseTo(58.3, 6);
  });
});
