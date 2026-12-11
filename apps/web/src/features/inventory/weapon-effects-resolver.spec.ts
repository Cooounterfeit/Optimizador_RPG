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
