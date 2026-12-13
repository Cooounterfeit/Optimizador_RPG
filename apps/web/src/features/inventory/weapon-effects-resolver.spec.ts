/**
 * El resolvedor que junta dataset + mapa + refinamiento.
 *
 * Es la pieza que decide si el Tome recupera su 16 % de HP y si una arma excluida no suma nada.
 * Se prueba sin montar React: `crearResolver` es pura.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from '../optimizer/referencia';
import { crearResolver } from './useWeaponEffects';

describe('resolvedor de efectos del texto', () => {
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const plantilla = leer(rutaPlantillaDeReferencia()).template;
  const config = plantilla.extensions.inventory.weaponEffects;
  const armas = leer(resolve(rutaDatosDelJuego(), 'weapons.json')).entries;
  const resolver = crearResolver(armas, config);

  it('el Tome recupera el 16 % de HP que su catalogo no trae', () => {
    expect(resolver('Tome of the Eternal Flow', 1)).toEqual([
      expect.objectContaining({ statId: 'hp_', value: 16 }),
    ]);
  });

  it('y en R5 da el valor de R5', () => {
    expect(resolver('Tome of the Eternal Flow', 5)).toEqual([
      expect.objectContaining({ statId: 'hp_', value: 32 }),
    ]);
  });

  it('no repite lo que ya declara el catalogo', () => {
    // El catalogo del Tome ya trae dmg_charged_; el texto no debe volver a aportarlo.
    expect(resolver('Tome of the Eternal Flow', 1).map((e) => e.statId)).not.toContain('dmg_charged_');
  });

  it('una arma excluida a mano no aporta nada', () => {
    expect(resolver('Elegy for the End', 1)).toEqual([]);
    expect(resolver('Halberd', 1)).toEqual([]);
  });

  it('un arma sin texto de refinamiento no rompe', () => {
    expect(resolver('Dull Blade', 1)).toEqual([]);
    expect(resolver('No Existe', 1)).toEqual([]);
  });
});

/**
 * El inventario consulta con la CLAVE del catalogo (`entry.key`), no con el nombre visible del
 * dataset. Indexar solo por nombre hace que la pasiva entre unicamente cuando clave ≡ nombre.
 * Estos casos usan un dataset sintetico: no dependen de como se llame hoy cada arma.
 */
describe('el resolvedor indexa por clave, con el nombre como respaldo', () => {
  const reglas = [{ statIds: ['atk_'], match: 'atk is increased' }];
  const maxHp = [{ statIds: ['hp_'], match: 'max hp|hp is increased' }];

  it('entra por la clave del catalogo aunque el nombre visible no coincida', () => {
    const armas = [
      {
        key: 'astral_edge',
        name: 'Astral Edge · Ascended',
        refinements: { r1: { description: 'ATK is increased by 16%.' } },
      },
    ];
    expect(crearResolver(armas, { rules: reglas })('astral_edge', 1)).toEqual([
      expect.objectContaining({ statId: 'atk_', value: 16 }),
    ]);
  });

  it('con la clave del catalogo y un nombre visible igual, entra por los dos lados', () => {
    const armas = [
      {
        key: 'astral_edge',
        name: 'Astral Edge',
        refinements: { r1: { description: 'Max HP is increased by 20%.' } },
      },
    ];
    const resolverArmas = crearResolver(armas, { rules: maxHp });
    const esperado = [expect.objectContaining({ statId: 'hp_', value: 20 })];
    expect(resolverArmas('astral_edge', 1)).toEqual(esperado);
    expect(resolverArmas('Astral Edge', 1)).toEqual(esperado);
  });

  /**
   * El tope de refinamientos sale de la propia entrada, no de un 5 cableado: una arma con `r6`
   * debe leerse en R6, no recortarse a R5 (que es otro texto y otro numero).
   */
  it('usa el refinamiento r6 cuando la entrada lo trae', () => {
    const refinamientos: Record<string, { description: string }> = {};
    for (let r = 1; r <= 6; r += 1) {
      refinamientos[`r${r}`] = { description: `ATK is increased by ${10 + r}%.` };
    }
    const armas = [{ key: 'astral_edge', name: 'Astral Edge', refinements: refinamientos }];
    const resolverArmas = crearResolver(armas, { rules: reglas });
    expect(resolverArmas('astral_edge', 6)).toEqual([
      expect.objectContaining({ statId: 'atk_', value: 16 }),
    ]);
    expect(resolverArmas('astral_edge', 5)).toEqual([
      expect.objectContaining({ statId: 'atk_', value: 15 }),
    ]);
  });
});
