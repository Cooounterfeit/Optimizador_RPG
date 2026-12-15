import { useId, useMemo, useState } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { Dialog } from '../../../components/ui/Dialog';
import { gameCopy } from '../../game/copy';

interface ConstraintPickerProps {
  template: GameTemplate;
  onPick: (statId: string) => void;
  onClose: () => void;
}

/**
 * Elegir que estadistica restringir, en un dialogo con buscador y grupos.
 *
 * Antes el boton "Add constraint" creaba directamente la primera stat libre:
 * para exigir Recarga habia que anadir otra cosa y cambiarla en la fila. Aqui se
 * ofrece solo lo que la plantilla declara como restringible, agrupado por su
 * `group` (Defense, Survival, Enchantments...).
 */
export function ConstraintPicker({ template, onPick, onClose }: ConstraintPickerProps) {
  const titleId = useId();
  const [texto, setTexto] = useState('');

  const grupos = useMemo(() => {
    const out = new Map<string, { id: string; name: string }[]>();
    const needle = texto.trim().toLowerCase();
    for (const id of template.constrainableStats) {
      const stat = template.stats.find((s) => s.id === id);
      if (!stat) continue;
      if (needle && !stat.name.toLowerCase().includes(needle)) continue;
      const grupo = (stat as { group?: string }).group ?? 'Stats';
      const lista = out.get(grupo) ?? [];
      lista.push(stat);
      out.set(grupo, lista);
    }
    return [...out.entries()];
  }, [template, texto]);

  return (
    <Dialog titleId={titleId} onClose={onClose} widthClassName="max-w-[520px]">
      <div className="grid gap-3">
        <h3 id={titleId} className="m-0 text-[13px] font-semibold">
          {gameCopy.cockpit.addConstraint}
        </h3>
        <input
          type="search"
          aria-label={gameCopy.cockpit.addConstraint}
          className="h-8 w-full rounded-[2px] border border-line bg-background px-2 text-[12.5px] text-foreground outline-none focus:border-line-strong"
          placeholder={gameCopy.cockpit.addConstraint}
          value={texto}
          onChange={(event) => setTexto(event.target.value)}
        />
        <div className="grid max-h-[50vh] gap-3 overflow-y-auto">
          {grupos.length === 0 ? (
            <p className="m-0 text-[12px] text-muted-foreground">
              {gameCopy.cockpit.weapons.noMatches}
            </p>
          ) : null}
          {grupos.map(([grupo, stats]) => (
            <div key={grupo}>
              <p className="label-caps m-0 mb-1">{grupo}</p>
              <div className="flex flex-wrap gap-1.5">
                {stats.map((stat) => (
                  <button
                    key={stat.id}
                    type="button"
                    onClick={() => onPick(stat.id)}
                    className="rounded-[2px] border border-line px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                  >
                    {stat.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
