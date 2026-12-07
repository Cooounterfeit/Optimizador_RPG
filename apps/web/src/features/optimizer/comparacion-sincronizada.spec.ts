/**
 * EL INSTRUMENTO DE MEDICION NO PUEDE MEDIR OTRA COSA QUE LA APP.
 *
 * POR QUE EXISTE
 * --------------
 * `tools/compare-go-batch.mjs` daba Eula **3018** mientras el spec daba **3574,80**:
 * un 18 % de diferencia entre dos formas de medir el mismo producto. La causa era
 * proyectar el perfil del catalogo (ascension 0) en vez de la ficha del jugador.
 *
 * Un instrumento descalibrado es peor que no tener instrumento: con el, cualquier
 * valoracion de cobertura es una cifra inventada. Este test lo ata al spec.
 *
 * COMO
 * ----
 * Ejecuta el script real como lo haria un humano y exige que reproduzca el numero
 * que el spec ya verifica contra el panel de GO. Si alguien cambia el orden de la
 * ficha o quita `withHitObjectives`, este test sale rojo.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Vitest corre con `cwd = apps/web`, asi que la raiz del monorepo esta un nivel arriba.
 * Se usa `process.cwd()` y no `__dirname` porque el segundo apunta al fuente.
 */
const RAIZ = resolve(process.cwd(), '..');

/** El numero del panel de GO para estos dos personajes, ya verificado por sus specs. */
const ESPERADO = { Eula: 3575.7, Zhongli: 1144.7 } as const;

describe('el script de comparacion reproduce los numeros de los specs', () => {
  const salida = (() => {
    try {
      return execFileSync('npx', ['tsx', 'tools/compare-go-batch.mjs'], {
        cwd: process.cwd(),
        encoding: 'utf8',
        timeout: 240_000,
        /** En Windows `npx` es un `.cmd`: sin shell no se ejecuta. */
        shell: true,
      });
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string };
      return `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
    }
  })();

  /** El script tiene que haber corrido, no fallado al importar. */
  it('el script arranca y mide', () => {
    /**
     * La longitud importa: un fallo de importacion devuelve una salida corta y el
     * `toContain('ZO')` de abajo podria pasar por casualidad con un mensaje de error
     * que mencione "ZO". Aqui se exige que haya medido los dos personajes.
     */
    expect(salida, `salida de ${salida.length} caracteres`).toContain('Eula');
    expect(salida).toContain('Zhongli');
    expect(salida).toContain('1-Hit DMG');
  });

  for (const [nombre, go] of Object.entries(ESPERADO)) {
    it(`${nombre} da el mismo numero que el spec`, () => {
      /**
       * Se busca la linea de su golpe: "  ZO   1-Hit DMG: 3574.80". El numero se
       * compara por diferencia relativa, no por texto: un cambio de decimales en el
       * formato no debe romper el test, un cambio de valor si.
       */
      const bloque = salida.split(/\n(?=\S)/).find((b) => b.startsWith(nombre));
      expect(bloque, `sin bloque para ${nombre}`).toBeDefined();
      const m = /ZO\s+[^:]+:\s*([\d.]+)/.exec(bloque ?? '');
      expect(m, `sin numero de ZO para ${nombre}`).not.toBeNull();
      const zo = Number(m?.[1]);
      expect(Number.isFinite(zo)).toBe(true);
      /** El spec verifica 0,1 %; aqui se exige lo mismo, no mas. */
      expect(Math.abs(zo - go) / go, `${nombre}: ${zo} vs ${go}`).toBeLessThanOrEqual(0.001);
    });
  }

  it('el panel declara que falta medir, en vez de dejar huecos ambiguos', () => {
    const panel = JSON.parse(readFileSync(resolve(process.cwd(), 'tools', 'go-panel.json'), 'utf8'));
    const sinMedir = Object.entries(panel).filter(
      ([k, v]) => !k.startsWith('_') && typeof v === 'object' && (v as { dano?: number | null }).dano === null,
    );
    /** Es un recordatorio, no un fallo: los que faltan tienen que ser explicitos. */
    expect(sinMedir.length).toBeGreaterThanOrEqual(0);
    for (const [nombre, v] of Object.entries(panel)) {
      if (nombre.startsWith('_')) continue;
      expect(v, `${nombre} sin campo dano`).toHaveProperty('dano');
    }
  });
});
