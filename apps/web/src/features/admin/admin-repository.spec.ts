import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import {
  createSupabaseAdminRepository,
  getAdminRepository,
} from './admin-repository';

/**
 * Lo que se prueba es el contrato con Postgres: que tabla se lee, con que
 * filtro, y como se aplanan las filas que devuelve. Los permisos no: esos los
 * impone la RLS y no hay como fingirlos aqui.
 */

type Result = {
  data?: unknown;
  count?: number;
  error?: { message: string } | null;
};

/** Cliente de mentira: anota cada llamada y responde segun tabla y filtros. */
const clienteFalso = (
  responder: (table: string, calls: string[]) => Result,
  calls: string[] = [],
) =>
  ({
    from(table: string) {
      const propias: string[] = [];
      const anota =
        (op: string) =>
        (...args: unknown[]) => {
          const call = `${table}.${op}(${args.map((a) => JSON.stringify(a)).join(',')})`;
          propias.push(call);
          calls.push(call);
          return q;
        };
      const q = {
        select: anota('select'),
        eq: anota('eq'),
        gte: anota('gte'),
        order: anota('order'),
        limit: anota('limit'),
        update: anota('update'),
        then: (ok: (r: Result) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve({ error: null, ...responder(table, propias) }).then(
            ok,
            ko,
          ),
      };
      return q;
    },
  }) as unknown as SupabaseClient;

describe('repositorio del panel con Supabase', () => {
  it('cuenta usuarios, optimizadores, publicados y votos', async () => {
    const conteos: Record<string, number> = {
      profiles: 4,
      optimizers: 10,
      votes: 7,
    };
    const repo = createSupabaseAdminRepository(
      clienteFalso((table, calls) => ({
        count: calls.some((c) => c.includes('"published",true'))
          ? 6
          : conteos[table],
      })),
    );

    expect(await repo.stats()).toEqual({
      users: 4,
      optimizers: 10,
      published: 6,
      votes: 7,
    });
  });

  it('un conteo sin numero cuenta como cero y un error se propaga', async () => {
    const vacio = createSupabaseAdminRepository(
      clienteFalso(() => ({ count: undefined })),
    );
    expect(await vacio.stats()).toEqual({
      users: 0,
      optimizers: 0,
      published: 0,
      votes: 0,
    });

    const roto = createSupabaseAdminRepository(
      clienteFalso(() => ({ error: { message: 'sin permiso' } })),
    );
    await expect(roto.stats()).rejects.toThrow('sin permiso');
  });

  it('trae las fechas de alta de cada tabla desde hace N dias', async () => {
    const calls: string[] = [];
    const repo = createSupabaseAdminRepository(
      clienteFalso(
        (table) => ({ data: [{ created_at: `${table}-fecha` }] }),
        calls,
      ),
    );

    expect(await repo.activity(30)).toEqual({
      optimizers: ['optimizers-fecha'],
      users: ['profiles-fecha'],
      votes: ['votes-fecha'],
    });
    expect(calls.filter((c) => c.includes('.gte("created_at"'))).toHaveLength(
      3,
    );
  });

  it('la actividad falla si una tabla falla', async () => {
    const repo = createSupabaseAdminRepository(
      clienteFalso((table) =>
        table === 'votes'
          ? { error: { message: 'votos caidos' } }
          : { data: [] },
      ),
    );
    await expect(repo.activity(7)).rejects.toThrow('votos caidos');
  });

  it('da el juego de cada optimizador, vacio si no tiene', async () => {
    const repo = createSupabaseAdminRepository(
      clienteFalso(() => ({
        data: [{ game: { name: 'Mi juego' } }, { game: null }],
      })),
    );
    expect(await repo.optimizerGames()).toEqual(['Mi juego', '']);

    const roto = createSupabaseAdminRepository(
      clienteFalso(() => ({ error: { message: 'x' } })),
    );
    await expect(roto.optimizerGames()).rejects.toThrow('x');
  });

  it('aplana los reportes abiertos, aunque el optimizador ya no exista', async () => {
    const calls: string[] = [];
    const repo = createSupabaseAdminRepository(
      clienteFalso(
        () => ({
          data: [
            {
              id: 'r1',
              reason: 'spam',
              detail: 'publicidad',
              created_at: '2026-12-01',
              reporter: { display_name: 'Kaelis' },
              optimizer: { id: 'o1', name: 'Build', published: true },
            },
            {
              id: 'r2',
              reason: 'other',
              detail: '',
              created_at: '2026-12-02',
              reporter: null,
              optimizer: null,
            },
          ],
        }),
        calls,
      ),
    );

    expect(await repo.openReports()).toEqual([
      {
        id: 'r1',
        reason: 'spam',
        detail: 'publicidad',
        createdAt: '2026-12-01',
        reporter: 'Kaelis',
        optimizer: { id: 'o1', name: 'Build', published: true },
      },
      {
        id: 'r2',
        reason: 'other',
        detail: '',
        createdAt: '2026-12-02',
        reporter: '',
        optimizer: null,
      },
    ]);
    expect(calls).toContain('reports.eq("status","open")');
  });

  it('sin filas no hay reportes, y un error se propaga', async () => {
    const nulo = createSupabaseAdminRepository(
      clienteFalso(() => ({ data: null })),
    );
    expect(await nulo.openReports()).toEqual([]);

    const roto = createSupabaseAdminRepository(
      clienteFalso(() => ({ error: { message: 'reportes caidos' } })),
    );
    await expect(roto.openReports()).rejects.toThrow('reportes caidos');
  });

  it('al resolver un reporte solo manda el estado; el resto lo pone el trigger', async () => {
    const calls: string[] = [];
    const repo = createSupabaseAdminRepository(clienteFalso(() => ({}), calls));

    await repo.setReportStatus('r1', 'dismissed');
    expect(calls).toEqual([
      'reports.update({"status":"dismissed"})',
      'reports.eq("id","r1")',
    ]);

    const roto = createSupabaseAdminRepository(
      clienteFalso(() => ({ error: { message: 'no' } })),
    );
    await expect(roto.setReportStatus('r1', 'reviewed')).rejects.toThrow('no');
  });

  it('lista los ultimos optimizadores, 50 por defecto, y rellena lo que falta', async () => {
    const calls: string[] = [];
    const repo = createSupabaseAdminRepository(
      clienteFalso(
        () => ({
          data: [
            {
              id: 'o1',
              name: 'Build',
              published: true,
              score: 3,
              created_at: '2026-12-01',
              author: { display_name: 'Kaelis' },
              game: { name: 'Mi juego' },
            },
            {
              id: 'o2',
              name: 'Otro',
              published: null,
              score: null,
              created_at: '2026-12-02',
              author: null,
              game: null,
            },
          ],
        }),
        calls,
      ),
    );

    expect(await repo.recentOptimizers()).toEqual([
      {
        id: 'o1',
        name: 'Build',
        gameName: 'Mi juego',
        author: 'Kaelis',
        published: true,
        score: 3,
        createdAt: '2026-12-01',
      },
      {
        id: 'o2',
        name: 'Otro',
        gameName: '',
        author: '',
        published: false,
        score: 0,
        createdAt: '2026-12-02',
      },
    ]);
    expect(calls).toContain(
      'optimizers.order("created_at",{"ascending":false})',
    );
    expect(calls).toContain('optimizers.limit(50)');
  });

  it('el top ordena por puntaje con el limite pedido', async () => {
    const calls: string[] = [];
    const repo = createSupabaseAdminRepository(
      clienteFalso(() => ({ data: null }), calls),
    );

    expect(await repo.topOptimizers(5)).toEqual([]);
    expect(calls).toContain('optimizers.order("score",{"ascending":false})');
    expect(calls).toContain('optimizers.limit(5)');

    const roto = createSupabaseAdminRepository(
      clienteFalso(() => ({ error: { message: 'top caido' } })),
    );
    await expect(roto.topOptimizers(5)).rejects.toThrow('top caido');
  });
});

describe('repositorio del panel sin cuentas configuradas', () => {
  it('lee vacio y no deja resolver reportes', async () => {
    const repo = getAdminRepository();

    expect(await repo.stats()).toEqual({
      users: 0,
      optimizers: 0,
      published: 0,
      votes: 0,
    });
    expect(await repo.activity(30)).toEqual({
      optimizers: [],
      users: [],
      votes: [],
    });
    expect(await repo.optimizerGames()).toEqual([]);
    expect(await repo.topOptimizers(5)).toEqual([]);
    expect(await repo.openReports()).toEqual([]);
    expect(await repo.recentOptimizers()).toEqual([]);
    await expect(repo.setReportStatus('r1', 'reviewed')).rejects.toThrow(
      'Accounts are not configured',
    );
  });
});
