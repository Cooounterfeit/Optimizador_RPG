/**
 * Cargas del arma de punta a punta: catalogo -> pieza -> motor.
 *
 * El motor ya sabia multiplicar un `porCarga` por `ctx_<cond>`, pero el catalogo no declara
 * `cond`. Ahora la plantilla dice cual es el contador (`weapon_stacks`, por defecto 1). Esta
 * prueba fija el numero real del Tome: 14 por carga, hasta 3.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluar } from '@zenith/core-engine';
import { hidratarPerfiles } from '@zenith/datasets';
import { entryItem, inventoryRules } from '@zenith/inventory';

import { rutaDatosDelJuego, rutaPlantillaDeReferencia } from '../optimizer/referencia';

describe('el Tome cuenta las cargas', () => {
  const leer = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const cruda = leer(rutaPlantillaDeReferencia()).template;
  const personajes = leer(resolve(rutaDatosDelJuego(), 'characters.json'));
  /** La plantilla publicada no lleva `base`: lo pone el dataset al hidratar. */
  const plantilla = hidratarPerfiles(cruda, personajes).template;
  const catalogo = leer(resolve(rutaDatosDelJuego(), 'catalog.json'));
  const rules = inventoryRules(plantilla);
  if (!rules) throw new Error('la plantilla de referencia no declara reglas de inventario');
  const stacksCond = plantilla.extensions.inventory.weaponEffects.stacksCond as string;

  const item = entryItem(
    catalogo,
    rules,
    'Tome of the Eternal Flow',
    90,
    'weapon',
    6,
    1,
    [],
    stacksCond,
  );

  const conCargas = (weapon_stacks: number) => {
    /** El arma tiene que estar EQUIPADA: con `eq` vacio la pasiva no se aplica. */
    const ev = evaluar(
      plantilla,
      [item as never],
      { weapon: (item as { id: string }).id },
      'Neuvillette',
      {},
      { context: { weapon_stacks } },
    );
    if (typeof ev === 'string') throw new Error(ev);
    return ev.finalStats['dmg_charged_'];
  };

  it('la pasiva declara el contexto de cargas', () => {
    expect(item?.passives?.[0]).toMatchObject({ statId: 'dmg_charged_', cond: stacksCond });
  });

  it('con 3 cargas da 42, no 14', () => {
    expect(conCargas(3)).toBeCloseTo(42, 6);
  });

  it('con 1 carga da 14', () => {
    expect(conCargas(1)).toBeCloseTo(14, 6);
  });

  it('con 0 cargas no aporta', () => {
    expect(conCargas(0)).toBeCloseTo(0, 6);
  });
});
