import { rollValuePct } from '@zenith/datasets';
import type { Item } from '@zenith/shared-types';

/**
 * La celda de roll value en la lista del inventario.
 *
 * POR QUE ES UN COMPONENTE Y NO UNA EXPRESION EN LA FILA
 * ------------------------------------------------------
 * El color no es decoracion: es la unica forma de que 300 piezas se puedan
 * escanear de un vistazo. Y el color necesita umbrales, que aqui estan escritos
 * una vez en vez de repetidos en el marcado de la tabla.
 *
 * POR QUE "—" Y NO 0
 * ------------------
 * Una pieza importada de un formato sin `initialValue` no se puede puntuar. Un 0
 * se leeria como "esta pieza es mala", y el jugador la tiraria. "—" dice lo que
 * pasa: no hay dato.
 */

/** Umbrales de color. Por debajo de `medio` la pieza no destaca. */
const BUENO = 80;
const MEDIO = 60;

export function RollValueCell({ item }: { item: Item }) {
  const pct = rollValuePct(item);

  if (pct === null) {
    return (
      <span
        className="hidden text-right font-mono text-[11px] text-muted-foreground md:block"
        title="Sin datos de tirada: no se puede calcular"
      >
        —
      </span>
    );
  }
  /**
   * El modificador de color se elige por umbral, no por un ternario anidado:
   * asi añadir un nivel intermedio es una linea, no reescribir la expresion.
   */
  const tono =
    pct >= BUENO
      ? 'text-[oklch(0.72_0.14_150)]'
      : pct >= MEDIO
        ? 'text-foreground'
        : 'text-muted-foreground';

  return (
    <span
      className={`hidden text-right font-mono text-[11px] tabular-nums md:block ${tono}`}
      title={`${pct}% de las tiradas utiles de la pieza`}
    >
      {pct}%
    </span>
  );
}
