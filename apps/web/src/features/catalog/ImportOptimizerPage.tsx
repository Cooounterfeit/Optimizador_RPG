import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import { errorClass, labelClass } from '../../components/ui/form';
import {
  getGameRepository,
  getImagesRepository,
  getInventoryRepository,
} from '../game/repositories';

import { copy } from './copy';
import { adoptPackage, readPackageFile, type PackageSummary } from './package-adoption';

/**
 * Abrir un optimizador ajeno
 * ==========================
 * El circuito estaba abierto por la mitad: se podia exportar un `.zenith.json`
 * y no habia forma de volver a abrirlo. Quien recibia el archivo tenia que
 * rehacer a mano los atributos, los conjuntos y —lo que es peor— las reglas de
 * inventario, que no las puede escribir el editor todavia.
 *
 * Se muestra la vista previa ANTES de guardar, y por una razon concreta: si el
 * juego no declara reglas de inventario, se puede abrir pero no importar piezas
 * del juego. Enterarse despues, con el inventario vacio y sin saber por que, es
 * peor que enterarse aqui.
 *
 * Nada de esto sabe que juego es. El nombre se lee del archivo.
 */

export function ImportOptimizerPage() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState('');
  const [raw, setRaw] = useState<unknown>(null);
  const [summary, setSummary] = useState<PackageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const reset = () => {
    setRaw(null);
    setSummary(null);
    setFileName('');
    setError(null);
    if (input.current) input.current.value = '';
  };

  const onFile = async (file: File | undefined) => {
    reset();
    if (!file) return;
    setFileName(file.name);

    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setError(copy.importBadJson);
      return;
    }

    const result = readPackageFile(parsed);
    if ('error' in result) {
      setError(result.error);
      return;
    }

    setRaw(parsed);
    setSummary(result.summary);
  };

  const onSubmit = async () => {
    if (!raw) return;
    setError(null);
    setPending(true);
    try {
      const { id } = await adoptPackage(raw, {
        games: getGameRepository(),
        inventory: getInventoryRepository(),
        images: getImagesRepository(),
      });
      void navigate(`/optimizer/${id}/configuracion`, { replace: true, state: { created: true } });
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message ? cause.message : copy.importFailed,
      );
      setPending(false);
    }
  };

  const nf = new Intl.NumberFormat('en-US');

  return (
    <div className="mx-auto max-w-[520px] px-6 py-20">
      <h1 className="mb-2 text-2xl font-extrabold tracking-[-0.03em]">{copy.importTitle}</h1>
      <p className="mb-8 text-sm text-muted-foreground">{copy.importLede}</p>

      <label className={labelClass} htmlFor="import-file">
        {copy.importFile}
      </label>
      <input
        id="import-file"
        ref={input}
        type="file"
        accept="application/json,.json"
        className="block w-full cursor-pointer text-[13px] text-muted-foreground file:me-3 file:cursor-pointer file:rounded-[2px] file:border file:border-line-strong file:bg-transparent file:px-3 file:py-1.5 file:text-[12.5px] file:font-semibold file:text-foreground"
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      <p className="mt-1.5 text-[12px] text-muted-foreground">{copy.importHint}</p>

      {error ? (
        <p className={`${errorClass} mt-4`} role="alert">
          {error}
        </p>
      ) : null}

      {summary ? (
        <div className="mt-6 border border-border bg-card px-4 py-4">
          <p className="m-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {fileName}
          </p>
          <p className="mt-2 text-base font-bold">{summary.name}</p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">{summary.gameId}</p>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2">
            {[
              [copy.importStats, summary.stats],
              [copy.importSlots, summary.slots],
              [copy.importSets, summary.sets],
              [copy.importObjectives, summary.objectives],
              [copy.importProfiles, summary.profiles],
              [copy.importItems, summary.items],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                  {label}
                </dt>
                <dd className="m-0 font-mono text-sm">{nf.format(Number(value))}</dd>
              </div>
            ))}
          </dl>

          {/*
            Este es el aviso que justifica la vista previa. Se dice en los dos
            sentidos: cuando faltan, porque limita lo que se podra hacer; y
            cuando estan, porque es la razon por la que merece la pena abrirlo.
          */}
          <p
            className={`mt-4 border-l-2 px-3 py-2 text-[12.5px] ${
              summary.declaresInventory
                ? 'border-l-[oklch(0.72_0.13_150)]'
                : 'border-l-[oklch(0.80_0.11_72)]'
            }`}
          >
            {summary.declaresInventory ? copy.importHasInventory : copy.importNoInventory}
          </p>
        </div>
      ) : null}

      <div className="mt-8 flex items-center gap-3">
        <Button type="button" onClick={() => void onSubmit()} disabled={!raw || pending}>
          {pending ? copy.importPending : copy.importSubmit}
        </Button>
        {raw ? (
          <button
            type="button"
            onClick={reset}
            className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {copy.importClear}
          </button>
        ) : (
          <Link
            to="/"
            className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {copy.importCancel}
          </Link>
        )}
      </div>
    </div>
  );
}
