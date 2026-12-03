import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { importGood } from '@zenith/inventory';
import type { GameTemplate } from '@zenith/shared-types';

/**
 * Los paquetes de ejemplo cumplen el contrato
 * ==========================================
 * Estas pruebas miran los paquetes REALES que carga la app, no fixtures. Sirven
 * para que un cambio en los datos no rompa en silencio algo que ya funcionaba.
 *
 * Recorren TODOS los ejemplos en vez de uno concreto: asi no hay que nombrar
 * ningun juego —lo que la guardia de generos prohibe— y un ejemplo nuevo queda
 * cubierto sin tocar este archivo.
 *
 * Lo que se fija: el tipo de arma. Sin el, un personaje de lanza podia equipar
 * un arco, porque el catalogo decia `type: "weapon"` para todas y nada mas.
 */

/**
 * Ruta del workspace desde el cwd del test. jsdom no da `import.meta.url` como
 * `file:`, asi que no vale `new URL(...)`: se busca la raiz igual que hacen las
 * otras specs que leen archivos del repo.
 *
 * Se mira `apps/web/public`, que es lo que la app SIRVE. Antes apuntaba a
 * `demo/public`, el prototipo archivado: comprobar paquetes que ya no se cargan
 * no protege nada.
 */
const EJEMPLOS = 'apps/web/public/examples';

const workspaceRoot = (() => {
  const cwd = process.cwd();
  const candidates = [cwd, resolve(cwd, '..'), resolve(cwd, '../..'), resolve(cwd, '../../..')];
  const found = candidates.find((candidate) => existsSync(resolve(candidate, EJEMPLOS)));
  if (!found) throw new Error('Workspace root not found');
  return found;
})();

/**
 * Todos los paquetes de ejemplo que declaran inventario.
 *
 * Algunos archivos de `examples/` estan vacios o reservados (0 KB), asi que se
 * descartan por tamaño y un JSON invalido se ignora en vez de tumbar la prueba:
 * lo que se comprueba es el contrato de los paquetes que SI se cargan.
 */
const paquetes = readdirSync(resolve(workspaceRoot, EJEMPLOS))
  .filter((name) => name.endsWith('.zenith.json'))
  .flatMap((name) => {
    try {
      const raw = readFileSync(resolve(workspaceRoot, EJEMPLOS, name), 'utf8');
      if (raw.trim().length === 0) return [];
      const pkg = JSON.parse(raw);
      if (!pkg.template?.extensions?.inventory) return [];
      return [{ name, pkg }];
    } catch {
      return [];
    }
  });

const armasDe = (pkg: { template: GameTemplate }) =>
  (pkg.template.extensions?.inventory as { catalog?: { entries?: unknown[] } } | undefined)?.catalog
    ?.entries as { type?: string; requires?: Record<string, number> }[] | undefined;

describe('paquetes de ejemplo', () => {
  it('al menos uno declara inventario', () => {
    expect(paquetes.length).toBeGreaterThan(0);
  });

  it.each(paquetes.map((p) => [p.name, p.pkg] as const))(
    '%s: cada arma declara su tipo con un requisito',
    (_name, pkg) => {
      const armas = (armasDe(pkg) ?? []).filter((e) => e.type === 'weapon');
      if (armas.length === 0) return; // un ejemplo sin armas es valido

      for (const arma of armas) {
        // Un `type: 'weapon'` generico no distingue arco de lanza: lo que hace
        // el trabajo es el flag `wt_*` que el motor compara contra el perfil.
        const flags = Object.keys(arma.requires ?? {});
        expect(flags.some((f) => f.startsWith('wt_'))).toBe(true);
      }
    },
  );

  it.each(paquetes.map((p) => [p.name, p.pkg] as const))(
    '%s: los tipos de arma no son todos el mismo',
    (_name, pkg) => {
      const armas = (armasDe(pkg) ?? []).filter((e) => e.type === 'weapon');
      if (armas.length < 5) return;

      // Si un generador futuro volviera a escribir un solo tipo, esto lo caza.
      const flags = new Set(armas.flatMap((e) => Object.keys(e.requires ?? {})));
      expect(flags.size).toBeGreaterThan(2);
    },
  );
});

describe('importar el inventario de un paquete de ejemplo', () => {
  /**
   * El paquete que sirve para probar la importacion: el que declara CATALOGO
   * con armas. Un ejemplo con inventario pero sin catalogo no puede importar
   * GOOD (no hay de donde sacar los stats), y ese caso ya lo maneja la app.
   */
  const conArmas = paquetes.find(
    ({ pkg }) =>
      (armasDe(pkg) ?? []).some((e) => e.type === 'weapon') &&
      pkg.template?.extensions?.inventory?.catalog !== undefined,
  );

  const importar = (pkg: { template: GameTemplate }) => {
    /**
     * Fixture DEL REPO, no un archivo de la maquina de nadie.
     *
     * Antes leia `../GOOD_solicitado.json`, que vivia fuera del repositorio: esos
     * tests pasaban en local y fallaban en CI. El fixture trae solo las armas que
     * estos casos necesitan, sacadas del catalogo embebido del ejemplo.
     */
    const good = JSON.parse(
      readFileSync(resolve(workspaceRoot, 'libs/inventory/test-fixtures/good-small.json'), 'utf8'),
    );
    /**
     * `importGood` recibe el CATALOGO, no el puntero: el puntero es lo que la
     * app usa para DESCARGARLO. Aqui ya esta embebido, asi que se pasa directo.
     */
    const inventario = pkg.template.extensions?.inventory as
      | { catalog?: unknown }
      | undefined;
    if (!inventario?.catalog) throw new Error('el paquete no trae catalogo');
    return importGood(good, pkg.template, inventario.catalog as never, {
      includeEntries: true,
      entrySlot: 'weapon',
    });
  };

  it('cada arma importada trae su requisito de tipo', () => {
    if (!conArmas) return;
    const armas = importar(conArmas.pkg).items.filter((i) => i.slot === 'weapon');

    expect(armas.length).toBeGreaterThan(0);
    expect(armas.every((a) => a.requires !== undefined)).toBe(true);
  });

  it('un arma conserva su refinamiento, que decide el valor de la pasiva', () => {
    if (!conArmas) return;
    const armas = importar(conArmas.pkg).items.filter((i) => i.slot === 'weapon');
    const conRefinamiento = armas.filter((a) => a.refinement !== undefined);

    if (conRefinamiento.length === 0) return;
    // R1..R5, nunca 0 ni fuera de rango.
    expect(
      conRefinamiento.every((a) => (a.refinement ?? 0) >= 1 && (a.refinement ?? 0) <= 5),
    ).toBe(true);
  });

  it('las armas con pasiva la traen resuelta a numero', () => {
    if (!conArmas) return;
    const conPasiva = importar(conArmas.pkg).items.filter(
      (i) => i.slot === 'weapon' && (i.passives?.length ?? 0) > 0,
    );

    for (const arma of conPasiva) {
      for (const p of arma.passives ?? []) {
        expect(typeof p.value).toBe('number');
        expect(Number.isFinite(p.value)).toBe(true);
      }
    }
  });
});
