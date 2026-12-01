import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  getOptimizerRepository,
  type MineRecord,
} from '../optimizer/optimizer-repository';
import { getGameRepository } from '../game/repositories';

import { copy } from '../catalog/copy';

/**
 * Mis optimizadores (PUB-04)
 * ==========================
 * Lo que un autor tiene en la nube, publicado o no. Antes era texto muerto:
 * "Publishing comes in the next phase", sin lista y sin accion.
 *
 * La lista existe por dos razones que se notan tarde:
 *
 *  1. Sin ella, un autor no sabe que subio. `getOptimizer` pide por id y el
 *     catalogo solo devuelve lo publicado ajeno, asi que sus propios borradores
 *     eran invisibles desde cualquier pantalla.
 *  2. El vinculo local (`remoteId`) vive en IndexedDB. Si el navegador se
 *     limpia, el autor no podia volver a tocar `published` de su propia fila.
 *     Aqui se hace por id, sin necesitar el borrador.
 */
export function MyOptimizers() {
  const [rows, setRows] = useState<MineRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await getOptimizerRepository().listMine());
    } catch (cause) {
      setRows([]);
      setError(cause instanceof Error && cause.message ? cause.message : copy.profile.myOptimizersFailed);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (row: MineRecord) => {
    setBusy(row.id);
    setError(null);
    try {
      await getOptimizerRepository().setPublished(row.id, !row.published);
      /**
       * El borrador local se marca DESPUES de que la nube confirme.
       *
       * La cabecera del editor lee `shared` del borrador, no de la nube: sin
       * esto, publicar aqui dejaba la cabecera diciendo "draft" hasta recargar.
       * Al contrario (marcar antes) un fallo de red dejaria la cabecera
       * mintiendo, que es peor.
       */
      await getGameRepository().setSharedByRemote(row.id, !row.published);
      // Se relee del servidor en vez de invertir el estado local: si otra
      // pestaña cambio la visibilidad, invertir a mano mostraria lo contrario.
      await load();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : copy.profile.myOptimizersFailed);
    } finally {
      setBusy(null);
    }
  };

  if (rows === null) {
    return (
      <p className="text-[12.5px] text-muted-foreground" role="status">
        {copy.profile.myOptimizersLoading}
      </p>
    );
  }

  if (rows.length === 0) {
    /**
     * Un fallo y una lista vacia no se dicen igual: "no tienes nada" cuando en
     * realidad no se pudo preguntar seria mentir sobre el estado de la cuenta.
     * Por eso el error va como alerta y el vacio como texto normal.
     */
    return error ? (
      <p className="text-[12.5px] text-[oklch(0.78_0.16_25)]" role="alert">
        {error}
      </p>
    ) : (
      <p className="text-[12.5px] text-muted-foreground">{copy.profile.myOptimizersEmpty}</p>
    );
  }

  return (
    <div>
      <ul className="m-0 list-none space-y-2 p-0">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line pb-2 last:border-b-0 last:pb-0"
          >
            <Link
              to={`/optimizer/${row.id}`}
              className="min-w-0 flex-1 truncate text-[13px] underline-offset-4 hover:underline"
            >
              {row.name}
            </Link>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {row.gameName}
            </span>
            <span
              className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground"
              aria-label={row.published ? copy.profile.published : copy.profile.draft}
            >
              {row.published ? copy.profile.published : copy.profile.draft}
            </span>
            <button
              type="button"
              disabled={busy === row.id}
              onClick={() => void toggle(row)}
              className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
            >
              {row.published ? copy.profile.unpublish : copy.profile.publish}
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p className="mt-2 text-[12px] text-[oklch(0.78_0.16_25)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
