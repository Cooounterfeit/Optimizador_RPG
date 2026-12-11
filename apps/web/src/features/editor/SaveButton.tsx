import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { validateTemplate } from '@zenith/core-engine';
import type { GameTemplate, Item } from '@zenith/shared-types';

import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';

import { missingRequired } from './blocks';
import { editorCopy } from './copy';
import { useSaveOptimizer } from './useSaveOptimizer';

/**
 * Guardar en la cuenta, desde cualquier parte del optimizador
 * ===========================================================
 * El boton vive fijo abajo a la derecha y esta SIEMPRE en pantalla mientras se
 * trabaja en un optimizador propio. Dos intentos anteriores fallaron por lo
 * mismo: estaba en la cabecera, asi que se iba con el scroll, y se apagaba
 * cuando no se podia guardar, asi que no explicaba nada.
 *
 * Ahora nunca se apaga. Siempre se puede pulsar y siempre contesta algo, y eso
 * cambia donde viven las reglas: se evaluan AL HACER CLIC, no en cada render.
 * De paso sale gratis lo que antes costaba caro, porque `validateTemplate`
 * recorre la plantilla entera y no tiene por que correr mientras alguien
 * escribe el nombre de una estadistica.
 *
 * El orden de las comprobaciones no es casual, va de la mas barata a la mas
 * cara y de la mas accionable a la menos: cuenta, bloques vacios y solo
 * entonces el motor.
 */

type Paso =
  | { kind: 'needAccount' }
  | { kind: 'unavailable' }
  | { kind: 'checking' }
  | { kind: 'incomplete'; missing: string[] }
  | { kind: 'errors' }
  | { kind: 'choose' };

const TITULO = 'save-dialog-title';

export function SaveButton({
  template,
  items,
}: {
  template: GameTemplate;
  items: Item[];
}) {
  const { availability, phase, link, error, detail, goSignIn, save } =
    useSaveOptimizer(template);
  const navigate = useNavigate();
  const [paso, setPaso] = useState<Paso | null>(null);
  /**
   * Titulo del optimizador, para la fila de la nube.
   *
   * Sin el, todas las builds de un juego salen en el hub con el nombre del
   * juego. Arranca con el nombre de la plantilla porque es lo que el autor ya
   * escribio, y se puede cambiar sin volver al editor.
   */
  const [title, setTitle] = useState(template.name);

  const copy = editorCopy.save;

  const abrir = useCallback(async () => {
    if (availability === 'unavailable') return setPaso({ kind: 'unavailable' });
    if (availability === 'needsSession') return setPaso({ kind: 'needAccount' });

    const missing = missingRequired(template).map((block) => block.label);
    if (missing.length > 0) return setPaso({ kind: 'incomplete', missing });

    setPaso({ kind: 'checking' });
    // Un respiro para que el dialogo llegue a pintarse: lo siguiente bloquea
    // el hilo mientras el motor recorre la plantilla entera.
    await new Promise((listo) => setTimeout(listo, 0));

    const report = validateTemplate(template, items);
    const errores = report.issues.filter((issue) => issue.severity === 'error');
    setPaso(errores.length > 0 ? { kind: 'errors' } : { kind: 'choose' });
  }, [availability, template, items]);

  const cerrar = useCallback(() => setPaso(null), []);

  const etiqueta = phase === 'saving' ? copy.saving : link ? copy.again : copy.first;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-end px-5 pb-5">
        <Button
          className="pointer-events-auto shadow-[0_6px_24px_oklch(0_0_0/0.45)]"
          onClick={() => void abrir()}
        >
          {etiqueta}
        </Button>
      </div>

      {paso ? (
        <Dialog titleId={TITULO} onClose={cerrar}>
          <Contenido
            paso={paso}
            phase={phase}
            link={link}
            error={error}
            detail={detail}
            onSave={(shared) => void save(shared, title).then(cerrar)}
            onClose={cerrar}
            onSignIn={goSignIn}
            title={title}
            setTitle={setTitle}
            onRegister={() =>
              void navigate(`/registro?next=${encodeURIComponent(window.location.pathname)}`)
            }
          />
        </Dialog>
      ) : null}
    </>
  );
}

interface ContenidoProps {
  paso: Paso;
  phase: ReturnType<typeof useSaveOptimizer>['phase'];
  link: ReturnType<typeof useSaveOptimizer>['link'];
  error: string | null;
  detail: string | null;
  onSave: (shared: boolean) => void;
  onClose: () => void;
  onSignIn: () => void;
  onRegister: () => void;
  title: string;
  setTitle: (value: string) => void;
}

function Contenido({
  paso,
  phase,
  link,
  error,
  detail,
  onSave,
  onClose,
  onSignIn,
  onRegister,
  title,
  setTitle,
}: ContenidoProps) {
  const copy = editorCopy.save;
  // Que nota esta abierta: la del boton privado (false), la del publico (true) o ninguna.
  const [ayuda, setAyuda] = useState<boolean | null>(null);

  const titulo = (texto: string) => (
    <h2 id={TITULO} className="m-0 mb-2 text-[15px] font-bold tracking-[-0.02em]">
      {texto}
    </h2>
  );

  const cerrarBoton = (
    <button
      type="button"
      onClick={onClose}
      className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
    >
      {copy.close}
    </button>
  );

  if (paso.kind === 'needAccount') {
    return (
      <>
        {titulo(copy.needAccountTitle)}
        <p className="m-0 text-[13.5px] text-muted-foreground">{copy.needAccount}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={onSignIn}>{copy.signInAction}</Button>
          <Button variant="outline" onClick={onRegister}>
            {copy.createAccount}
          </Button>
          {cerrarBoton}
        </div>
      </>
    );
  }

  if (paso.kind === 'unavailable') {
    return (
      <>
        {titulo(copy.needAccountTitle)}
        <p className="m-0 text-[13.5px] text-muted-foreground">{copy.unavailable}</p>
        <div className="mt-4">{cerrarBoton}</div>
      </>
    );
  }

  if (paso.kind === 'checking') {
    return (
      <>
        {titulo(copy.dialogTitle)}
        <p className="m-0 text-[13.5px] text-muted-foreground" role="status">
          {copy.checking}
        </p>
      </>
    );
  }

  if (paso.kind === 'incomplete') {
    return (
      <>
        {titulo(copy.notReadyTitle)}
        <p className="m-0 text-[13.5px] text-muted-foreground">
          {copy.blockedMissing.replace('{what}', paso.missing.join(', '))}
        </p>
        <div className="mt-4">{cerrarBoton}</div>
      </>
    );
  }

  if (paso.kind === 'errors') {
    return (
      <>
        {titulo(copy.notReadyTitle)}
        <p className="m-0 text-[13.5px] text-muted-foreground">{copy.blockedErrors}</p>
        <div className="mt-4">{cerrarBoton}</div>
      </>
    );
  }

  return (
    <>
      {titulo(copy.dialogTitle)}
      <p className="m-0 mb-3 font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
        {copy.visibility}
      </p>

      {/*
        Titulo arriba de los dos botones: es el dato que ambos guardan, asi que
        se elige una vez y vale para las dos salidas.
      */}
      <label className="mb-3 block text-[13px]" htmlFor="save-title">
        {copy.titleLabel}
      </label>
      <input
        id="save-title"
        className="mb-1 w-full rounded-[2px] border border-line bg-surface px-2 py-1.5 text-[13px] text-foreground outline-none focus:border-line-strong"
        type="text"
        value={title}
        disabled={phase === 'saving'}
        onChange={(event) => setTitle(event.target.value)}
      />
      <p className="m-0 mb-3 text-[12px] text-muted-foreground">{copy.titleHint}</p>

      {/* Dos botones que guardan directo: elegir y confirmar eran dos pasos para una sola decision. */}
      <div className="flex flex-col gap-2">
        {(
          [
            { value: false, label: copy.privateLabel, note: copy.privateNote },
            { value: true, label: copy.sharedLabel, note: copy.sharedNote },
          ] as const
        ).map((option) => (
          <div key={String(option.value)}>
            <div className="flex items-center gap-2">
              <Button
                className="flex-1"
                variant={option.value ? 'outline' : undefined}
                disabled={phase === 'saving'}
                onClick={() => onSave(option.value)}
              >
                {option.label}
              </Button>
              <button
                type="button"
                aria-label={copy.explain.replace('{label}', option.label)}
                aria-expanded={ayuda === option.value}
                onClick={() => setAyuda(ayuda === option.value ? null : option.value)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border-strong text-[13px] font-bold text-muted-foreground hover:text-foreground"
              >
                ?
              </button>
            </div>
            {ayuda === option.value ? (
              <p className="m-0 mt-1.5 text-[12px] text-muted-foreground">{option.note}</p>
            ) : null}
          </div>
        ))}
      </div>

      <p className="m-0 mt-3 border-l-2 border-l-border-strong pl-3 text-[12px] text-muted-foreground">
        {copy.whatTravels}
      </p>

      {link ? (
        <p className="m-0 mt-3 text-[12px] text-muted-foreground" role="status">
          {link.shared ? copy.savedShared : copy.savedPrivate}
        </p>
      ) : null}

      {error ? (
        <div className="mt-3" role="alert">
          <p className="m-0 text-[13px] text-[oklch(0.78_0.16_25)]">{error}</p>
          {detail ? (
            <p className="m-0 mt-0.5 font-mono text-[11px] text-muted-foreground">{detail}</p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-3">
        {phase === 'saving' ? (
          <span className="text-[13px] text-muted-foreground" role="status">
            {copy.saving}
          </span>
        ) : null}
        {cerrarBoton}
      </div>
    </>
  );
}
