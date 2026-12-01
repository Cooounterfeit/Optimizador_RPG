import { useMemo, useState } from 'react';

import type { DatasetRef } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { editorCopy } from './copy';

/**
 * Datasets del juego
 * ==================
 * La plantilla apunta a datasets (codex, catalogo) y hasta hoy solo se podian
 * tocar editando el JSON. El Maestro no tiene por que saber que el puntero vive
 * en `template.datasets`.
 *
 * La pieza importante no es el formulario, es la **previsualizacion de
 * cobertura**: al aplicar un dataset de texto, se dice cuantos ids del dataset
 * existen en la plantilla y cuantos no. Aplicar a ciegas un dataset con ids que
 * no existen no rompe nada visible — simplemente el texto no aparece y el autor
 * cree que guardo mal.
 */

interface Draft {
  kind: string;
  url: string;
  version: string;
  sha256: string;
  required: boolean;
}

const draftOf = (ref: DatasetRef | null): Draft => ({
  kind: ref?.kind ?? 'codex',
  url: ref?.url ?? '',
  version: ref?.version ?? '',
  sha256: ref?.sha256 ?? '',
  required: ref?.required === true,
});

/**
 * ¿Es una URL que puede servir un dataset?
 *
 * Relativa al sitio (`/datasets/x.json`) o `http(s)`. Se rechaza cualquier otro
 * esquema —`data:`, `blob:`, `javascript:`, `file:`— antes de llamar a `fetch`:
 * una URL mal pegada no debe convertirse en una peticion que el autor no pidio,
 * y `file:` intentaria leer del disco del propio usuario.
 */
export function esUrlDeDataset(url: string): boolean {
  const limpia = url.trim();
  if (!limpia) return false;
  // Relativa al sitio: empieza por `/` o por `./` y no lleva esquema.
  if (/^\.{0,2}\//.test(limpia)) return !/^\/\//.test(limpia);
  try {
    const parsed = new URL(limpia);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    // Sin esquema valido y sin barra inicial: no es una URL usable.
    return false;
  }
}

/**
 * Cobertura de un dataset frente a la plantilla.
 *
 * Se compara contra los ids que la plantilla conoce: perfiles, sets y stats. Un
 * dataset es texto por id, asi que un id que no exista aqui no se aplicara.
 * `null` cuando el contenido no tiene la forma esperada (no es objeto).
 */
export function coverageOf(
  content: unknown,
  known: ReadonlySet<string>,
): { total: number; missing: string[] } | null {
  if (!content || typeof content !== 'object') return null;
  const claves = new Set<string>();
  for (const bloque of Object.values(content as Record<string, unknown>)) {
    if (!bloque || typeof bloque !== 'object') continue;
    for (const key of Object.keys(bloque as Record<string, unknown>)) claves.add(key);
  }
  if (claves.size === 0) return null;
  const missing = [...claves].filter((id) => !known.has(id));
  return { total: claves.size, missing };
}

export function DatasetsEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(() => draftOf(null));
  /** Previsualizacion: que se aplicaria y que quedaria fuera. */
  const [preview, setPreview] = useState<{ total: number; missing: string[] } | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  /** Ids que la plantilla conoce, para medir la cobertura. */
  const known = useMemo(() => {
    const ids = new Set<string>();
    if (!template) return ids;
    for (const p of template.baseProfiles) ids.add(p.id);
    for (const s of template.sets) ids.add(s.id);
    for (const st of template.stats) ids.add(st.id);
    return ids;
  }, [template]);

  if (!template) return null;

  const datasets = template.datasets ?? {};

  const submit = async () => {
    const kind = draft.kind.trim();
    const url = draft.url.trim();
    if (!kind) {
      setError(editorCopy.datasets.kindRequired);
      return;
    }
    if (!url && !datasets[kind]) {
      setError(editorCopy.datasets.urlRequired);
      return;
    }

    const ref: DatasetRef = {
      kind,
      url,
      version: draft.version.trim() || '1',
      ...(draft.sha256.trim() ? { sha256: draft.sha256.trim() } : {}),
      ...(draft.required ? { required: true } : {}),
    };

    if (await save({ ...template, datasets: { ...datasets, [kind]: ref } })) {
      setDone(editorCopy.datasets.saved);
      setOpen(false);
    }
  };

  /**
   * Descarga el dataset y mide la cobertura sin tocar la plantilla.
   *
   * Es una lectura: si la URL falla o el contenido no es un objeto, no se
   * guarda nada y se dice por que. Aplicar sin esto seria pedirle al autor que
   * confie en una URL a ciegas.
   */
  const previsualizar = async () => {
    setPreview(null);
    setPreviewNote(null);
    const url = draft.url.trim();
    if (!url) {
      setPreviewNote(editorCopy.datasets.urlRequired);
      return;
    }
    /**
     * Solo se descarga `http(s)` o una ruta del propio sitio.
     *
     * `fetch` acepta `data:`, `blob:` y `javascript:`; una URL pegada por error
     * (o copiada de un sitio ajeno) no debe convertirse en una peticion que el
     * autor no esperaba. Se acepta lo que puede servir un dataset — una ruta del
     * sitio o un host— y se rechaza el resto antes de tocar la red.
     */
    if (!esUrlDeDataset(url)) {
      setPreviewNote(editorCopy.datasets.badUrl);
      return;
    }

    try {
      const respuesta = await fetch(url);
      if (!respuesta.ok) {
        setPreviewNote(editorCopy.datasets.previewFailed.replace('{n}', String(respuesta.status)));
        return;
      }
      const contenido: unknown = await respuesta.json();
      const cobertura = coverageOf(contenido, known);
      if (!cobertura) {
        setPreviewNote(editorCopy.datasets.previewShape);
        return;
      }
      setPreview(cobertura);
    } catch {
      setPreviewNote(editorCopy.datasets.previewFailed.replace('{n}', '?'));
    }
  };

  if (!open) {
    return (
      <div className="mt-3 grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDone(null);
              setDraft(draftOf(null));
              setPreview(null);
              setPreviewNote(null);
              setOpen(true);
            }}
          >
            {editorCopy.datasets.add}
          </Button>
          {done ? (
            <p className="m-0 text-[13px] text-muted-foreground" role="status">
              {done}
            </p>
          ) : null}
        </div>
        {Object.keys(datasets).length === 0 ? (
          <p className="m-0 text-[12.5px] text-muted-foreground">{editorCopy.datasets.empty}</p>
        ) : null}
      </div>
    );
  }

  return (
    <BlockForm
      submitLabel={editorCopy.generic.save}
      pendingLabel={editorCopy.generic.pending}
      error={error}
      pending={pending}
      onSubmit={submit}
      onCancel={() => {
        setError(null);
        setPreview(null);
        setPreviewNote(null);
        setOpen(false);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="ds-kind">
            {editorCopy.datasets.kind}
          </label>
          <input
            id="ds-kind"
            className={fieldClass}
            value={draft.kind}
            placeholder="codex"
            onChange={(event) => setDraft({ ...draft, kind: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="ds-version">
            {editorCopy.datasets.version}
          </label>
          <input
            id="ds-version"
            className={fieldClass}
            value={draft.version}
            placeholder="1"
            onChange={(event) => setDraft({ ...draft, version: event.target.value })}
          />
        </div>
      </div>

      <div>
        <label className={labelClass} htmlFor="ds-url">
          {editorCopy.datasets.url}
        </label>
        <input
          id="ds-url"
          className={fieldClass}
          value={draft.url}
          placeholder="/datasets/game/codex.en.json"
          onChange={(event) => setDraft({ ...draft, url: event.target.value })}
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="ds-sha">
          {editorCopy.datasets.sha}
        </label>
        <input
          id="ds-sha"
          className={fieldClass}
          value={draft.sha256}
          onChange={(event) => setDraft({ ...draft, sha256: event.target.value })}
        />
      </div>

      <label className="flex items-center gap-2 text-[12.5px]">
        <input
          type="checkbox"
          checked={draft.required}
          onChange={(event) => setDraft({ ...draft, required: event.target.checked })}
        />
        {editorCopy.datasets.required}
      </label>

      <div className="grid gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => void previsualizar()}>
            {editorCopy.datasets.preview}
          </Button>
          {previewNote ? (
            <p className="m-0 text-[12.5px] text-muted-foreground" role="status">
              {previewNote}
            </p>
          ) : null}
        </div>
        {preview ? (
          <div role="status" className="text-[12.5px]">
            <p className="m-0">{editorCopy.datasets.previewOk.replace('{n}', String(preview.total))}</p>
            {preview.missing.length > 0 ? (
              <p className="m-0 mt-1 text-[oklch(0.80_0.11_72)]">
                {editorCopy.datasets.previewMissing
                  .replace('{n}', String(preview.missing.length))
                  .replace('{ids}', preview.missing.slice(0, 8).join(', '))}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </BlockForm>
  );
}
