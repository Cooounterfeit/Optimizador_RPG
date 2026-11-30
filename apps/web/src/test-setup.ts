import { configure } from '@testing-library/react';

/**
 * jsdom tarda cerca de un segundo en dejar lista una pagina con Dexie, workers
 * simulados y las secciones del workspace montadas. La suite corre en paralelo
 * y el margen por defecto de `waitFor` (1 s) dejaba las esperas al filo. El
 * limite es del entorno, no del producto: no cambia ninguna asercion.
 */
configure({ asyncUtilTimeout: 15_000 });

/**
 * jsdom no trae `ResizeObserver` y React Flow lo usa para medir el lienzo. Sin
 * el, montar el grafo lanza. El sustituto no simula medidas —no las hay en
 * jsdom—: solo evita el error, y por eso las pruebas del grafo comprueban los
 * nodos y no la geometria de las aristas.
 */
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    /** En jsdom no hay medidas que observar: no hay nada que hacer al entrar. */
    observe(): void {
      /* sin medidas */
    }
    unobserve(): void {
      /* sin medidas */
    }
    disconnect(): void {
      /* sin medidas */
    }
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
}

/**
 * React Flow mide el contenedor con `getBoundingClientRect`, que en jsdom
 * devuelve ceros. Un tamano minimo hace que `fitView` no divida por cero.
 */
if (typeof Element !== 'undefined') {
  Element.prototype.getBoundingClientRect ??= function getBoundingClientRect() {
    return { x: 0, y: 0, width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) } as DOMRect;
  };
}
