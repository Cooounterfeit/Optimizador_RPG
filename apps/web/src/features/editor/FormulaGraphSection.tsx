import { useMemo, useState } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { FormulaGraph } from './FormulaGraph';
import { editorCopy } from './copy';

/**
 * El grafo de la plantilla, en su propia seccion (CFG-04)
 * ======================================================
 * `FormulaGraph` dibuja UN objetivo. Esta seccion resuelve las dos cosas que
 * faltan para que se pueda usar desde la configuracion: que pasa cuando no hay
 * ningun objetivo declarado (no hay nada que dibujar) y cual se dibuja cuando
 * hay varios.
 *
 * Se dibuja un objetivo cada vez a proposito: sumar los grafos de cinco
 * objetivos en un lienzo daria un unico diagrama ilegible, y la pregunta que se
 * trae aqui es "de donde sale ESTE numero".
 */
export function FormulaGraphSection({ template }: { template: GameTemplate }) {
  /**
   * El perfil con el que se evaluan los valores del grafo. No hay build todavia
   * en esta pantalla, asi que se usa el primero y sus stats base: el grafo
   * muestra la estructura y los valores de las hojas, no un resultado de
   * busqueda. Con un perfil sin declarar no se puede evaluar nada.
   */
  const profile = template.baseProfiles[0];
  const [picked, setPicked] = useState<string | null>(null);

  const objectives = template.objectives;
  const objective = useMemo(
    () => objectives.find((o) => o.id === picked) ?? objectives[0],
    [objectives, picked],
  );

  return (
    <section className="bg-card px-4 py-4">
      <h2 className="mb-1 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">
        {editorCopy.config.graphTitle}
      </h2>
      <p className="mb-3 max-w-prose text-sm text-muted-foreground">
        {editorCopy.config.graphLede}
      </p>

      {!objective || !profile ? (
        <p className="text-sm text-muted-foreground">
          {editorCopy.config.graphNoObjective}
        </p>
      ) : (
        <>
          {objectives.length > 1 ? (
            <label className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">
                {editorCopy.config.graphPickObjective}
              </span>
              <select
                className="rounded border border-line-strong bg-background px-2 py-1 text-sm"
                value={objective.id}
                onChange={(event) => setPicked(event.target.value)}
              >
                {objectives.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <FormulaGraph
            template={template}
            objective={objective}
            profileId={profile.id}
          />
        </>
      )}
    </section>
  );
}
