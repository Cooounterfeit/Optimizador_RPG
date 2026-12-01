import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { relativeTime } from '../../lib/relative-time';
import { getOptimizerRepository } from '../optimizer/optimizer-repository';

import {
  getAdminRepository,
  type AdminOptimizer,
  type AdminReport,
  type AdminStats,
  type ReportStatus,
} from './admin-repository';
import { adminCopy as copy } from './copy';

interface Data {
  stats: AdminStats;
  reports: AdminReport[];
  optimizers: AdminOptimizer[];
}

const ALERTA = 'text-[13px] text-[oklch(0.78_0.16_25)]';
const ACCION =
  'font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50';

/**
 * Panel de administracion
 * =======================
 * Tres cosas, en el orden en que un admin las necesita: como esta la comunidad
 * (cifras), que espera una decision (reportes abiertos) y que se subio ultimo
 * (optimizadores, publicados o no). Las acciones recargan todo despues de que
 * el servidor confirma: con estos volumenes no hace falta ser optimista, y asi
 * las cifras nunca mienten.
 */
export function AdminPage() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<AdminOptimizer | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const repo = getAdminRepository();
      const [stats, reports, optimizers] = await Promise.all([
        repo.stats(),
        repo.openReports(),
        repo.recentOptimizers(),
      ]);
      setData({ stats, reports, optimizers });
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (id: string, change: () => Promise<void>) => {
    setBusy(id);
    setActionError(false);
    try {
      await change();
      await load();
    } catch {
      setActionError(true);
    } finally {
      setBusy(null);
    }
  };

  const resolve = (report: AdminReport, status: ReportStatus) =>
    act(report.id, () => getAdminRepository().setReportStatus(report.id, status));

  const togglePublished = (row: { id: string; published: boolean }) =>
    act(row.id, () => getOptimizerRepository().setPublished(row.id, !row.published));

  const remove = async (row: AdminOptimizer) => {
    setToDelete(null);
    await act(row.id, () => getOptimizerRepository().deleteOptimizer(row.id));
  };

  return (
    <div className="mx-auto max-w-[1200px] px-6 pb-[72px] pt-8 max-[860px]:px-4">
      <h1 className="m-0 text-2xl font-bold tracking-[-0.025em]">{copy.title}</h1>
      <p className="m-0 mt-1 text-[13px] text-muted-foreground">{copy.lede}</p>

      {failed ? (
        <div className="mt-8">
          <p className={ALERTA} role="alert">
            {copy.loadFailed}
          </p>
          <Button className="mt-3" variant="outline" onClick={() => void load()}>
            {copy.retry}
          </Button>
        </div>
      ) : !data ? (
        <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground" role="status">
          {copy.loading}
        </p>
      ) : (
        <>
          <Stats stats={data.stats} openReports={data.reports.length} />

          {actionError ? (
            <p className={`mt-6 ${ALERTA}`} role="alert">
              {copy.actionFailed}
            </p>
          ) : null}

          <section className="mt-10" aria-labelledby="admin-reports">
            <h2 id="admin-reports" className="m-0 mb-3 text-lg font-bold">
              {copy.reports.title}
            </h2>
            {data.reports.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">{copy.reports.empty}</p>
            ) : (
              <ul className="m-0 list-none space-y-3 p-0">
                {data.reports.map((report) => (
                  <li key={report.id} className="rounded-[6px] border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[13px] font-semibold">
                        {copy.reports.reasons[report.reason] ?? report.reason}
                      </span>
                      {report.optimizer ? (
                        <Link
                          to={`/optimizer/${report.optimizer.id}`}
                          className="text-[13px] underline underline-offset-4"
                        >
                          {report.optimizer.name}
                        </Link>
                      ) : (
                        <span className="text-[13px] text-muted-foreground">{copy.reports.deleted}</span>
                      )}
                      <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                        {copy.reports.by} @{report.reporter} · {relativeTime(report.createdAt)}
                      </span>
                    </div>
                    {report.detail ? (
                      <p className="m-0 mt-2 whitespace-pre-wrap text-[13px] text-muted-foreground">
                        {report.detail}
                      </p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-4">
                      {report.optimizer?.published ? (
                        <button
                          type="button"
                          className={ACCION}
                          disabled={busy !== null}
                          onClick={() => report.optimizer && void togglePublished(report.optimizer)}
                        >
                          {copy.optimizers.unpublish}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={ACCION}
                        disabled={busy !== null}
                        onClick={() => void resolve(report, 'reviewed')}
                      >
                        {copy.reports.reviewed}
                      </button>
                      <button
                        type="button"
                        className={ACCION}
                        disabled={busy !== null}
                        onClick={() => void resolve(report, 'dismissed')}
                      >
                        {copy.reports.dismiss}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-10" aria-labelledby="admin-optimizers">
            <h2 id="admin-optimizers" className="m-0 mb-3 text-lg font-bold">
              {copy.optimizers.title}
            </h2>
            {data.optimizers.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">{copy.optimizers.empty}</p>
            ) : (
              <div className="overflow-x-auto rounded-[6px] border border-line">
                <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                  <thead className="bg-surface font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{copy.optimizers.name}</th>
                      <th className="px-3 py-2 font-medium">{copy.optimizers.game}</th>
                      <th className="px-3 py-2 font-medium">{copy.optimizers.author}</th>
                      <th className="px-3 py-2 font-medium">{copy.optimizers.score}</th>
                      <th className="px-3 py-2 font-medium">{copy.optimizers.status}</th>
                      <th className="px-3 py-2 font-medium">{copy.optimizers.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.optimizers.map((row) => (
                      <tr key={row.id} className="border-t border-line">
                        <td className="px-3 py-2">
                          <Link to={`/optimizer/${row.id}`} className="underline-offset-4 hover:underline">
                            {row.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{row.gameName}</td>
                        <td className="px-3 py-2 text-muted-foreground">@{row.author}</td>
                        <td className="px-3 py-2 font-mono">{row.score}</td>
                        <td className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em]">
                          {row.published ? copy.optimizers.published : copy.optimizers.private}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex gap-4">
                            <button
                              type="button"
                              className={ACCION}
                              disabled={busy !== null}
                              onClick={() => void togglePublished(row)}
                            >
                              {row.published ? copy.optimizers.unpublish : copy.optimizers.publish}
                            </button>
                            <button
                              type="button"
                              className={ACCION}
                              disabled={busy !== null}
                              onClick={() => setToDelete(row)}
                            >
                              {copy.optimizers.delete}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {toDelete ? (
        <Dialog titleId="admin-delete" onClose={() => setToDelete(null)}>
          <h2 id="admin-delete" className="m-0 text-base font-semibold">
            {copy.optimizers.deleteAsk.replace('{name}', toDelete.name)}
          </h2>
          <div className="mt-5 flex items-center gap-3">
            <Button variant="outline" onClick={() => void remove(toDelete)}>
              {copy.optimizers.deleteConfirm}
            </Button>
            <button
              type="button"
              onClick={() => setToDelete(null)}
              className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              {copy.optimizers.cancel}
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

function Stats({ stats, openReports }: { stats: AdminStats; openReports: number }) {
  const tiles = [
    [copy.stats.users, stats.users],
    [copy.stats.optimizers, stats.optimizers],
    [copy.stats.published, stats.published],
    [copy.stats.drafts, stats.optimizers - stats.published],
    [copy.stats.votes, stats.votes],
    [copy.stats.openReports, openReports],
  ] as const;

  return (
    <dl className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
      {tiles.map(([label, value]) => (
        <div key={label} className="rounded-[6px] border border-line bg-surface px-4 py-3">
          <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{label}</dt>
          <dd className="m-0 mt-1 text-2xl font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
