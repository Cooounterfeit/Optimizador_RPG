import type { UiDef } from './game-template.js';

/** Layouts que la interfaz sabe dibujar. */
export const LAYOUTS = ['cards', 'compact', 'grid'] as const;
export type LayoutId = (typeof LAYOUTS)[number];

export interface UiResolved {
  layout: LayoutId;
  allowed: LayoutId[];
}

/**
 * Que layout usar, y cuales ofrecer.
 *
 * La plantilla manda si declara `ui.layout`. Si no declara nada, rige una regla
 * por numero de ranuras: pocas piezas se leen mejor como tarjetas; muchas se
 * convierten en filas compactas o en rejilla. Nunca se ofrece un layout que la
 * plantilla prohibio, y si el `default` declarado no esta permitido se cae a la
 * regla automatica en vez de dejarlo vacio.
 */
export function uiDefaults(ui: UiDef | undefined, slotCount: number): UiResolved {
  const allowed: LayoutId[] = ui?.layout?.allowed?.length
    ? [...(ui.layout.allowed as LayoutId[])]
    : [...LAYOUTS];

  const automatico: LayoutId = slotCount <= 8 ? 'cards' : slotCount <= 16 ? 'compact' : 'grid';
  const pedido = ui?.layout?.default as LayoutId | undefined;

  const layout: LayoutId =
    pedido && allowed.includes(pedido)
      ? pedido
      : allowed.includes(automatico)
        ? automatico
        : allowed[0];

  return { layout, allowed };
}
