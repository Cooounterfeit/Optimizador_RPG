import { describe, expect, it } from 'vitest';

import { loadExample } from './example-fixture.js';
import { validateTemplate } from './validate.js';

/**
 * Tres de estos ejemplos son symlinks en git, y un checkout de Windows sin modo
 * desarrollador los materializa como texto con la ruta destino dentro. El helper
 * resuelve el enlace; antes, esas tres plantillas fallaban por JSON invalido.
 *
 * `loadExample` ya devuelve el paquete validado: no hace falta castear, y el
 * cast anterior (`items?: unknown[]`) era justo lo que rompia el typecheck.
 */
const load = (file: string) => loadExample(file);
const errores = (r: ReturnType<typeof validateTemplate>) =>
  r.issues.filter((i) => i.severity === 'error').map((i) => i.message).join(' | ');

/**
 * Margen para validar el ejemplo grande.
 *
 * `gacha.zenith.json` es una COPIA de la plantilla real (`tools/_fixture.mjs` la
 * regenera): 131 perfiles, 63 conjuntos y 17 objetivos. `validateTemplate`
 * compila todas sus formulas, y en frio tarda unos 5 s; en un runner de CI con
 * otros proyectos corriendo en paralelo pasa de los 20 s por defecto y el test
 * expira sin que nada este roto.
 *
 * Se copia en vez de enlazar porque la version anterior era un symlink que se
 * materializo como copia y luego se quedo congelada: conservaba los datos de
 * personajes que ya se habian borrado de la plantilla, y el test los validaba
 * como si fueran buenos.
 *
 * El limite no tapa un fallo de rendimiento: se midio el coste y es lineal en
 * el tamano de la plantilla. Se deja margen para que la prueba mida lo que
 * dice medir (que la plantilla valida) y no la carga de la maquina.
 */
const TIMEOUT_PLANTILLA_GRANDE = 120_000;

describe('validateTemplate sobre los fixtures', () => {
  it(
    'la plantilla gacha valida (selfTests inline, sin inventario externo)',
    () => {
      const r = validateTemplate(load('gacha.zenith.json').template);
      expect(r.ok, errores(r)).toBe(true);
    },
    TIMEOUT_PLANTILLA_GRANDE,
  );
  it('la plantilla ARPG (simplificada) valida', () => {
    const arpg = load('arpg.zenith.json');
    const r = validateTemplate(arpg.template, arpg.items);
    expect(r.ok, errores(r)).toBe(true);
  });
  it('la plantilla sandbox (simplificada) valida', () => {
    const t = load('sandbox.zenith.json');
    const r = validateTemplate(t.template, t.items);
    expect(r.ok, errores(r)).toBe(true);
  });
});

describe('plantilla rota a proposito', () => {
  const rota = {
    schemaVersion: '0.2',
    gameId: 'rota', name: 'Plantilla rota', description: '',
    stats: [{ id: 'atk', name: 'atk', unit: 'flat' }, { id: 'atk', name: 'repetida', unit: 'flat' },
            { id: 'er', name: 'recarga', unit: 'percent' }],
    slots: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    sets: [{ id: 's1', name: 'Conjunto imposible', tiers: [{ pieces: 7, label: '7pz', effects: { noExiste: 10 } }] }],
    derived: [
      { id: 'x', name: 'x', formula: 'y * 2' },
      { id: 'y', name: 'y', formula: 'x + 1' },
    ],
    objectives: [{ id: 'o', name: 'o', description: '', kind: 'linear', monotonic: true, formula: 'atk * ' }],
    baseProfiles: [{ id: 'p', name: 'p', base: { atk: 100 } }],
    constrainableStats: [],
  };

  it('no se puede usar y reporta los problemas esperados', () => {
    const r = validateTemplate(rota);
    expect(r.ok).toBe(false);
    const codes = new Set(r.issues.map((i) => i.code));
    expect(codes.has('E_ID_DUP'), 'id repetido').toBe(true);
    expect(codes.has('E_CICLO'), 'ciclo de derivados').toBe(true);
    expect(codes.has('E_FORMULA'), 'formula rota').toBe(true);
    expect(codes.has('W_VERSION'), 'version desconocida').toBe(true);
  });
});

describe('objetivo no monotono declarado como monotono', () => {
  it('lo detecta y avisa', () => {
    const sandbox = load('sandbox.zenith.json');
    const noMonotona = {
      ...sandbox.template,
      selfTests: [],
      objectives: [{
        id: 'exacto', name: 'Defensa exactamente 100', description: '',
        kind: 'nonlinear', monotonic: true,
        formula: '1000 - abs(defense - 100)',
      }],
    };
    const r = validateTemplate(noMonotona, sandbox.items);
    expect(r.issues.some((i) => i.code === 'W_MONOTONIA'), errores(r)).toBe(true);
  });
});
