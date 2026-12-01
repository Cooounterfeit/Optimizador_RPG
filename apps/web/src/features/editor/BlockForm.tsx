import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { errorClass } from '../../components/ui/form';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import { editorCopy } from './copy';

/**
 * Formulario de fila para los bloques que se editan igual
 * =======================================================
 * Seis bloques comparten la misma forma: un nombre, unos campos propios, y
 * guardar. Escribir ese formulario seis veces era la duplicacion que este
 * directorio ya limpio una vez (ver `StatFields`).
 *
 * Lo que NO se generaliza son los campos: cada bloque decide que se edita y
 * como se valida. Esto solo pone el marco —titulo, error, botones, estado— y
 * deja el resto por composicion.
 *
 * `editing` a `undefined` es el alta; con id es la edicion en la fila. La
 * diferencia visible es una linea que dice que se esta tocando: con cuarenta
 * entradas, un formulario que no lo dice obliga a recordar cual era.
 */

interface BlockFormProps {
  /** Texto del boton. Se usa tambien como nombre accesible del formulario. */
  submitLabel: string;
  pendingLabel: string;
  /** Id que se esta editando, si es edicion. */
  editing?: string;
  /** Mensaje de error del ultimo intento, si lo hubo. */
  error?: string | null;
  /** Aviso de confirmacion (por ejemplo, cambio de acumulacion). */
  warning?: string | null;
  /** Si hay aviso, el boton dice "guardar igualmente". */
  confirmAnyway?: boolean;
  pending?: boolean;
  onSubmit: () => void | Promise<void>;
  onCancel: () => void;
  children: ReactNode;
}

export function BlockForm({
  submitLabel,
  pendingLabel,
  editing,
  error,
  warning,
  confirmAnyway,
  pending,
  onSubmit,
  onCancel,
  children,
}: BlockFormProps) {
  function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSubmit();
  }

  /**
   * El foco del primer campo, puesto desde el MARCO y no desde cada editor.
   *
   * Antes cada formulario llevaba `autoFocus` en su primer `<input>`. Sonar lo
   * marca (S6847, "puede reducir la usabilidad y la accesibilidad") por una
   * razon concreta: `autoFocus` mueve el foco en cuanto el nodo aparece en el
   * DOM, incluso si el componente se monto por un re-render que el usuario no
   * pidio, y ademas se salta el orden que espera quien navega con teclado.
   *
   * Aqui se hace una sola vez, al montar el formulario —que es justo cuando el
   * usuario acaba de pulsar "Add" o "Edit"— y solo si el foco no esta ya dentro
   * del formulario. Asi se conserva lo que se queria (escribir sin hacer clic) y
   * se evita lo que molestaba (robar el foco a mitad de una edicion).
   */
  const form = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    const nodo = form.current;
    if (!nodo) return;
    if (nodo.contains(document.activeElement)) return;
    const primero = nodo.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    primero?.focus();
  }, []);

  return (
    <form
      ref={form}
      onSubmit={handle}
      noValidate
      className="border border-border bg-card px-4 py-4"
    >
      {error ? (
        <p className={errorClass} role="alert">
          {error}
        </p>
      ) : null}

      {editing ? (
        <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          {editorCopy.generic.editing} <span className="normal-case">{editing}</span>
        </p>
      ) : null}

      {children}

      {warning ? (
        <p
          className="mt-4 border-l-2 border-l-[oklch(0.80_0.11_72)] bg-raised px-4 py-3 text-[13px]"
          role="alert"
        >
          {warning}
        </p>
      ) : null}

      <div className="mt-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? pendingLabel : confirmAnyway ? editorCopy.stats.saveAnyway : submitLabel}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {editorCopy.stats.cancel}
        </button>
      </div>
    </form>
  );
}

/**
 * Estado de guardado que comparten los seis bloques.
 *
 * Existe para que cada editor no repita el `try/catch` ni el `pending`. La
 * firma devuelve si salio bien, que es lo unico que el llamante necesita para
 * decidir si cierra el formulario.
 */
export function useBlockSave() {
  const { template, saveTemplate } = useOptimizerWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  /**
   * Guarda la plantilla completa. Cada editor construye la suya: son listas
   * independientes y componerlas aqui obligaria a pasar seis callbacks.
   */
  const save = async (next: GameTemplate): Promise<boolean> => {
    setError(null);
    setPending(true);
    try {
      await saveTemplate(next);
      return true;
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : editorCopy.generic.failed);
      return false;
    } finally {
      setPending(false);
    }
  };

  return { template, save, error, pending, setError };
}
