import { describe, expect, it } from 'vitest';

import { solve } from './optimizer.js';

/**
 * Caso Hu Tao: cargado vaporizado, DAÑO PROMEDIO
 * ==============================================
 * Verificado contra un optimizador externo que optimizo daño promedio (no
 * critico garantizado). La formula del juego:
 *
 *   daño = ATQ_final x mult_cargado x critico_promedio x vaporizado x bono_set
 *
 * Donde:
 *   ATQ_final  = atkBase x (1 + atk%) + atk + min(HP x 6.256%, atkBase x 4)
 *   critico    = 1 + min(cr,100)/100 x cd/100        <- PROMEDIO
 *   vaporizado = 1.5 x (1 + 2.78 x EM/(EM+1400))
 *
 * Caso: Perdicion del Dragon R5, Bruja Carmesi 2p+4p, talentos 10/10/8, daño
 * promedio.
 *
 * ⚠️ DESCOMPOSICION DEL NUMERO DE REFERENCIA (43576)
 * --------------------------------------------------
 * Con TODOS los factores de mi modelo (ATQ con la conversion de HP, critico
 * promedio y vaporizado con 256 EM) el producto sin bonos de daño es 35580.
 *
 *   implicado = 43576 / 35580 = 1.2247  ->  +22.47 %
 *
 * Y el bono de Bruja Carmesi 2p+4p es EXACTAMENTE +22.5 %. La coincidencia es
 * demasiado exacta para ser casualidad (difieren en 9 sobre 43 mil: 0.02 %).
 *
 * Conclusion: el numero que muestra la herramienta de referencia incluye el
 * bono de set pero NO el caliz de Pyro (46.6 %), ni la pasiva del arma
 * (36 %), ni la pasiva A4 de Hu Tao (33 %). Esos tres son CONSTANTES para
 * todas las builds de este caso, asi que no cambian cual gana — que es
 * justamente lo que hace un optimizador: normalizar lo constante.
 *
 * Por eso este test modela solo el bono de set. Si algun dia se quiere el
 * daño real en juego hay que sumar los cuatro bonos al mismo cubo (el bono de
 * daño es ADITIVO, no multiplicativo):
 *
 *   caliz 46.6 + arma 36 + Sanguine Rouge 33 + set 22.5 = +138.1 %
 *   -> 35580 x 2.381 = ~84 700
 *
 * Ese es el daño que ve el jugador con la skill activa y la Vida por debajo
 * del 50 %. El 43576 de la herramienta es el mismo calculo normalizado.
 */

const MULT_CARGADO = 2.42565; // cargado de Hu Tao, talento 10
const ATK_BASE_PJ = 106.43;
const ARMA_ATK = 454; // Perdicion del Dragon, nv90
const HP_BASE = 15552;
const CR_BASE = 5;
const CD_BASE = 88.4;
const CONV_A1 = 0.06256; // HP -> ATQ, talento 10 (valor EXACTO del juego)
const ARMA_EM = 221; // Perdicion R5

const plantilla = () => ({
  schemaVersion: '0.1' as const,
  gameId: 'hutao',
  name: 'Hu Tao',
  description: 'Cargado vaporizado, daño promedio',
  stats: [
    { id: 'hp', name: 'HP', unit: 'flat' as const },
    { id: 'hp_', name: 'HP%', unit: 'percent' as const },
    { id: 'atk', name: 'ATQ', unit: 'flat' as const },
    { id: 'atk_', name: 'ATQ%', unit: 'percent' as const },
    { id: 'critRate_', name: 'Prob. CRIT', unit: 'percent' as const },
    { id: 'critDMG_', name: 'Daño CRIT', unit: 'percent' as const },
    { id: 'eleMas', name: 'EM', unit: 'flat' as const },
    // El bono de set entra como stat real; el set lo escribe.
    { id: 'dmgBonus_', name: 'Bono de daño', unit: 'percent' as const },
  ],
  slots: [
    { id: 'flower', name: 'Flor' },
    { id: 'plume', name: 'Pluma' },
    { id: 'sands', name: 'Arena' },
    { id: 'goblet', name: 'Caliz' },
    { id: 'circlet', name: 'Corona' },
  ],
  sets: [
    {
      id: 'Bruja',
      name: 'Bruja Carmesi',
      // 2 piezas ya dan 15; el 4p añade 7.5 mas.
      tiers: [
        { pieces: 2, label: '2p', effects: { dmgBonus_: 15 } },
        { pieces: 4, label: '4p', effects: { dmgBonus_: 7.5 } },
      ],
    },
  ],
  derived: [
    { id: 'hpTotal', name: 'HP', formula: 'base_hp * (1 + hp_/100) + hp' },
    { id: 'atkBase', name: 'ATQ base', formula: `base_atk + ${ARMA_ATK}` },
    {
      id: 'atkFinal',
      name: 'ATQ final',
      formula: `atkBase * (1 + atk_/100) + atk + min(hpTotal * ${CONV_A1}, atkBase * 4)`,
    },
    {
      id: 'crit',
      name: 'Critico promedio',
      formula: '1 + (min(base_critRate_ + critRate_, 100)/100) * ((base_critDMG_ + critDMG_)/100)',
    },
    { id: 'emTotal', name: 'EM', formula: `base_eleMas + eleMas + ${ARMA_EM}` },
    { id: 'vap', name: 'Vaporizado', formula: '1.5 * (1 + 2.78 * emTotal / (emTotal + 1400))' },
  ],
  objectives: [
    {
      id: 'chargedVap',
      name: 'Cargado vaporizado (promedio)',
      description: '',
      kind: 'nonlinear' as const,
      formula: `atkFinal * ${MULT_CARGADO} * crit * vap * (1 + dmgBonus_/100)`,
    },
  ],
  baseProfiles: [
    {
      id: 'HuTao',
      name: 'Hu Tao',
      base: { hp: HP_BASE, atk: ATK_BASE_PJ, critRate_: CR_BASE, critDMG_: CD_BASE, eleMas: 0 },
    },
  ],
  constrainableStats: [] as string[],
});

/** El build que eligio el optimizador de referencia, tal cual. */
const buildReferencia = () => [
  { id: 'flor', slot: 'flower', setId: 'Bruja', name: 'F', level: 20, rarity: 5, stats: { hp: 4780, hp_: 4.7, critRate_: 10.9, critDMG_: 20.2 } },
  { id: 'pluma', slot: 'plume', setId: 'Bruja', name: 'P', level: 20, rarity: 5, stats: { atk: 311, atk_: 4.7, hp: 508, critRate_: 9.7, critDMG_: 21.0 } },
  { id: 'arena', slot: 'sands', setId: 'Bruja', name: 'A', level: 20, rarity: 5, stats: { hp_: 46.6, hp: 299, critRate_: 10.9, critDMG_: 14.0, eleMas: 35 } },
  { id: 'caliz', slot: 'goblet', setId: 'Bruja', name: 'C', level: 20, rarity: 5, stats: { atk_: 9.9, hp_: 9.9, hp: 538, critRate_: 9.7 } },
  { id: 'corona', slot: 'circlet', setId: 'Bruja', name: 'K', level: 20, rarity: 5, stats: { critRate_: 31.1, critDMG_: 18.7, atk: 37, hp_: 9.3 } },
];

describe('Hu Tao cargado vaporizado (daño promedio)', () => {
  const resolver = () =>
    solve({
      template: plantilla() as never,
      items: buildReferencia() as never,
      profileId: 'HuTao',
      objectiveId: 'chargedVap',
      constraints: [],
      topN: 1,
    });

  it('reproduce el daño del optimizador de referencia (43 576) dentro del 0,05 %', () => {
    const score = resolver().builds[0].score;
    /**
     * ZO da 43566.58 con la constante EXACTA del juego (atkInc 0.06256). La
     * referencia dijo 43576: el residuo es 0.022 %.
     *
     * Se probo tambien con atkInc redondeado a 0.0626 y daba 43585.34, o sea
     * +0.021 % por el otro lado. El objetivo cae EN MEDIO de las dos
     * aproximaciones, que es la prueba de que el residuo viene del redondeo de
     * MI constante y no de un error del motor.
     */
    expect(Math.abs(score - 43576) / 43576).toBeLessThan(0.0005);
    expect(score).toBeGreaterThan(43550);
    expect(score).toBeLessThan(43600);
  });

  it('el ATQ final incluye la pasiva de HP con su tope', () => {
    // Sin la conversion HP->ATQ el ataque se queda en ~990 en vez de ~3034.
    const d = resolver().builds[0].derivedStats ?? {};
    expect(d.atkFinal).toBeGreaterThan(2900);
    expect(d.atkFinal).toBeLessThan(3100);
    expect(d.hpTotal).toBeCloseTo(32641, 0);
  });

  it('el vaporizado sale del EM total, contando el del arma', () => {
    // 35 de la arena + 221 de la Perdicion = 256 EM.
    const d = resolver().builds[0].derivedStats ?? {};
    expect(d.emTotal).toBe(256);
    expect(d.vap).toBeCloseTo(2.1446, 3);
  });

  it('el critico es PROMEDIO: 1 + CR x CD, no critico garantizado', () => {
    /**
     * Es la diferencia que importa: un objetivo "al critico" usaria
     * (1 + CD) y daria otro build. Aqui CR=77.3% y CD=162.3%,
     * asi que el promedio es 2.2546 y el garantizado 2.623.
     */
    const d = resolver().builds[0].derivedStats ?? {};
    expect(d.crit).toBeCloseTo(2.2546, 3);
    expect(d.crit).toBeLessThan(2.5);
  });

  it('el optimo se demuestra, no se estima', () => {
    expect(resolver().stats.provenOptimal).toBe(true);
  });

  it('el daño completo en juego es el de referencia escalado por los bonos constantes', () => {
    /**
     * La herramienta de referencia normaliza los bonos que son iguales para
     * todas las builds (caliz, arma, A4). El daño que ve el jugador los
     * incluye, y el bono de daño es ADITIVO:
     *
     *   bono total = 46.6 (caliz) + 36 (arma R5) + 33 (Sanguine Rouge) + 22.5 (set)
     *              = 138.1 %
     *
     * Y el cociente entre el daño completo y el normalizado es
     * (1 + 1.381) / (1 + 0.225) = 1.943.
     */
    const normalizado = resolver().builds[0].score;
    const BONO_TOTAL = (46.6 + 36 + 33 + 22.5) / 100;
    const BONO_SET = 22.5 / 100;

    const enJuego = normalizado * ((1 + BONO_TOTAL) / (1 + BONO_SET));
    expect(enJuego / normalizado).toBeCloseTo(1.943, 2);
    // Del orden de 84 mil, no de 43 mil: es el doble.
    expect(enJuego).toBeGreaterThan(80000);
    expect(enJuego).toBeLessThan(90000);
  });
});
