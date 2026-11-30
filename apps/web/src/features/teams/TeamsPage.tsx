import { useState } from 'react';

import type { Team } from '@zenith/data-access';

import { gameCopy } from '../game/copy';
import { useTeams } from '../game/useTeams';
import { declaredAllies } from '../optimizer/cockpit/TeamPicker';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

/**
 * Equipos guardados
 * =================
 * La seleccion de aliados vivia en un `useState`: se marcaba, se cambiaba de
 * pestaña y se perdia. Aqui se guarda con nombre y se vuelve a cargar.
 *
 * Un equipo guarda QUIEN va, no que lleva puesto. Por eso esta pantalla no deja
 * vestir a nadie: eso es de la hoja de personaje, y son dos actos distintos.
 *
 * El personaje activo sale del workspace, igual que en Overview: asi el equipo
 * que se lista es el del personaje que el jugador esta mirando.
 */
export function TeamsPage() {
  const { id, template } = useOptimizerWorkspace();
  const profileId = template?.baseProfiles[0]?.id;
  const { teams, ready, error, save, rename, setAllies, remove, suggestedName } = useTeams(
    id,
    profileId,
  );

  /**
   * Los dos estados van ANTES de cualquier `return`: un hook despues de un
   * retorno temprano se salta en un render y React rompe con "rendered more
   * hooks than during the previous render".
   */
  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState('');

  if (!template) return null;
  const aliados = declaredAllies(template);
  const max = template.team?.maxSize ?? 3;

  if (!profileId) {
    return (
      <p className="px-6 py-10 text-sm text-muted-foreground">{gameCopy.teams.needCharacter}</p>
    );
  }

  if (aliados.length === 0) {
    return <p className="px-6 py-10 text-sm text-muted-foreground">{gameCopy.teams.noAllies}</p>;
  }

  /** Marca o desmarca un aliado, respetando el limite de la plantilla. */
  const alternar = (team: Team, allyId: string) => {
    const tiene = team.allyIds.includes(allyId);
    const siguiente = tiene
      ? team.allyIds.filter((id) => id !== allyId)
      : team.allyIds.length >= max
        ? team.allyIds
        : [...team.allyIds, allyId];
    void setAllies(team.id, siguiente);
  };

  return (
    <div className="mx-auto max-w-[720px] px-6 py-10">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold tracking-[-0.03em]">{gameCopy.teams.title}</h1>
        <button
          type="button"
          onClick={() => void save({ name: suggestedName, allyIds: [] })}
          className="h-7 rounded-[2px] border border-line px-3 font-mono text-[10px] uppercase tracking-[0.08em] text-foreground transition-colors hover:border-line-strong"
        >
          {gameCopy.teams.create}
        </button>
      </div>

      <p className="mb-6 text-sm text-muted-foreground">{gameCopy.teams.lede}</p>

      {error ? (
        <p role="alert" className="mb-4 text-[12.5px] text-[oklch(0.78_0.16_25)]">
          {error}
        </p>
      ) : null}

      {!ready ? (
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          {gameCopy.loading}
        </p>
      ) : teams.length === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">{gameCopy.teams.empty}</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
          {teams.map((team) => (
            <li key={team.id} className="px-2 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {editando === team.id ? (
                  <input
                    autoFocus
                    value={borrador}
                    aria-label={gameCopy.teams.nameLabel}
                    onChange={(event) => setBorrador(event.target.value)}
                    onBlur={() => {
                      if (borrador.trim()) void rename(team.id, borrador.trim());
                      setEditando(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                      if (event.key === 'Escape') setEditando(null);
                    }}
                    className="h-6 flex-1 rounded-[2px] border border-line bg-background px-1.5 text-[12.5px] text-foreground outline-none focus:border-line-strong"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditando(team.id);
                      setBorrador(team.name);
                    }}
                    className="min-w-0 flex-1 truncate text-start text-[13px] font-medium hover:underline"
                  >
                    {team.name}
                  </button>
                )}
                <span className="font-mono text-[10px] text-muted-foreground">
                  {gameCopy.teams.allies
                    .replace('{n}', String(team.allyIds.length))
                    .replace('{max}', String(max))}
                </span>
                <button
                  type="button"
                  aria-label={gameCopy.teams.remove}
                  onClick={() => void remove(team.id)}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-[2px] border border-line text-[11px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                >
                  ×
                </button>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                {aliados.map(({ ally, name }) => {
                  const marcado = team.allyIds.includes(ally.profileId);
                  const lleno = !marcado && team.allyIds.length >= max;
                  return (
                    <label
                      key={ally.profileId}
                      className={`flex items-center gap-1.5 text-[12px] ${lleno ? 'opacity-50' : ''}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`${name}, in ${team.name}`}
                        checked={marcado}
                        disabled={lleno}
                        onChange={() => alternar(team, ally.profileId)}
                      />
                      <span className="truncate">{name}</span>
                    </label>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
