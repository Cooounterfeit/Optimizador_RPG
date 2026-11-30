import { canRaise } from '@zenith/core-engine';
import type { GameTemplate, SkillSelection } from '@zenith/shared-types';

import { cn } from '../../../lib/cn';

/**
 * Niveles de talento
 * ==================
 * En GO, los talentos del personaje se suben en la misma pantalla donde se
 * optimiza, porque cambian el dano igual que un artefacto. Aqui pasa lo mismo:
 * el multiplicador del ataque cargado sale de `skill_tal_charged`, asi que
 * subirlo mueve el resultado de la busqueda.
 *
 * Se presenta como un deslizador por talento y no como el arbol completo: un
 * talento de este tipo no se reparte, se sube de un rango al siguiente. El
 * arbol queda para los juegos que si reparten puntos.
 */

interface TalentPanelProps {
  template: GameTemplate;
  selection: SkillSelection;
  onChange: (next: SkillSelection) => void;
  disabled?: boolean;
}

/** Solo los talentos: nodos con `maxRank` y sin coste de puntos. */
export const talentTrees = (template: GameTemplate) =>
  (template.skillTrees ?? []).filter((tree) => tree.budget === undefined);

export function TalentPanel({ template, selection, onChange, disabled }: TalentPanelProps) {
  const trees = talentTrees(template);
  if (trees.length === 0) return null;

  const nodos = trees.flatMap((tree) => tree.nodes);

  const subir = (id: string, rango: number) => {
    const next: SkillSelection = { ...selection };
    if (rango <= 0) delete next[id];
    else next[id] = rango;
    onChange(next);
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="label-caps">Talents</span>
      <div className="grid gap-1">
        {nodos.map((node) => {
          const max = node.maxRank ?? 1;
          const actual = selection[node.id] ?? 0;
          /**
           * `canRaise` conoce los requisitos del nodo. Se consulta para no
           * ofrecer un rango que el motor rechazaria.
           */
          const bloqueo = actual < max ? canRaise(template, selection, node.id) : null;

          return (
            <label key={node.id} className="flex items-center gap-2">
              {/*
                 22ch y no 13: "Frostflake bloom" se cortaba a "Frostflake blo…",
                 y un talento truncado no se sabe cual es.
              */}
              <span
                className="w-[22ch] shrink-0 truncate text-[11.5px] text-muted-foreground"
                title={node.description ?? node.name}
              >
                {node.name}
              </span>
              <input
                type="range"
                min={0}
                max={max}
                step={1}
                value={actual}
                disabled={disabled || (bloqueo !== null && actual >= max)}
                aria-label={node.name}
                title={bloqueo ?? undefined}
                onChange={(event) => subir(node.id, Number(event.target.value))}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-foreground disabled:opacity-40"
              />
              <span
                className={cn(
                  'w-[3ch] shrink-0 text-end font-mono text-[11px] tabular-nums',
                  actual === 0 ? 'text-muted-foreground' : 'text-foreground',
                )}
              >
                {actual === 0 ? '—' : actual}
              </span>
            </label>
          );
        })}
      </div>
      <p className="m-0 font-mono text-[9.5px] leading-snug text-muted-foreground">
        Talents change the damage multipliers used by the objectives.
      </p>
    </div>
  );
}
