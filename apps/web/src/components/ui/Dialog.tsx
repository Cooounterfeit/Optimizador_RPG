import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Un dialogo modal, a mano
 * ========================
 * No hay libreria de componentes en el proyecto y no se agrega una por esto.
 * Lo que si se respeta es lo que un modal tiene que hacer para no ser una
 * trampa:
 *
 *  - Se anuncia como dialogo y queda asociado a su titulo.
 *  - `aria-modal` dice que lo de detras no cuenta mientras este abierto.
 *  - Escape lo cierra, y un clic en el fondo tambien.
 *  - El foco entra al abrirse y vuelve a donde estaba al cerrarse. Sin esto,
 *    quien navega con teclado queda detras del dialogo sin saberlo.
 *  - Tab queda DENTRO del dialogo mientras esta abierto. La trampa es lo que
 *    convierte "el foco vuelve al cerrar" en algo cierto: sin ella se puede
 *    tabular al contenido de atras, y al cerrar el foco vuelve desde un sitio
 *    que no era el de origen.
 *
 * El fondo es `bg-surface` y no `bg-card` a proposito: el tema no define
 * `--color-card`, asi que `bg-card` no pinta nada. En el resto de la aplicacion
 * eso no se nota, porque detras hay pagina casi negra; aqui si, porque detras
 * hay contenido que se transparentaba a traves del dialogo.
 */
export function Dialog({
  titleId,
  onClose,
  children,
  /** Ancho de la caja. Las rejillas de cartas necesitan mas que un formulario. */
  widthClassName = 'max-w-[460px]',
}: {
  titleId: string;
  onClose: () => void;
  children: ReactNode;
  widthClassName?: string;
}) {
  const caja = useRef<HTMLDivElement | null>(null);
  const origen = useRef<HTMLElement | null>(null);

  useEffect(() => {
    origen.current = document.activeElement as HTMLElement | null;
    caja.current?.focus();

    /**
     * Tab circular.
     *
     * Se recalculan los enfocables en cada pulsacion a proposito: la lista
     * cambia mientras el dialogo esta abierto (un buscador filtra las cartas,
     * se abre un detalle), y una lista capturada al abrir dejaria fuera los
     * controles nuevos.
     */
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !caja.current) return;

      const enfocables = Array.from(
        caja.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((node) => node.getAttribute('aria-hidden') !== 'true' && !node.hidden);

      if (enfocables.length === 0) {
        event.preventDefault();
        return;
      }

      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      const activo = document.activeElement;

      if (event.shiftKey && (activo === primero || !caja.current.contains(activo))) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && activo === ultimo) {
        event.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      origen.current?.focus();
    };
  }, [onClose]);

  return (
    // El fondo es un atajo de raton; con teclado se cierra con Escape.
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[oklch(0_0_0/0.6)] px-6"
      onMouseDown={(event) => {
        // Solo el fondo: un arrastre que empieza dentro no deberia cerrarlo.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${widthClassName} rounded-[2px] border border-line-strong bg-surface px-5 py-4 shadow-2xl outline-none`}
      >
        {children}
      </div>
    </div>
  );
}
