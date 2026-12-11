/**
 * Declarar que derivado representa a cada estadistica al ensenarla.
 *
 * Logica PURA: recibe la plantilla y un mapa, devuelve la plantilla.
 *
 * POR QUE EXISTE
 * --------------
 * El panel de resultados pinta `finalStats`, que es el ACUMULADO interno. En una
 * plantilla donde `hp` son los puntos planos que suman las piezas, pintar eso
 * como "vida" es incorrecto: la vida es el derivado. Medido en una plantilla
 * real, el panel decia 20.864 donde la vida era 52.212,7 — una diferencia de
 * 30.000 puntos que no existia y que parecia un bug del motor.
 *
 * El emparejamiento se declara en un mapa y no en el codigo porque es
 * vocabulario de la plantilla: cada juego decide que derivado representa a que
 * estadistica.
 */

interface ConStatsYDerivados {
  stats?: Array<{ id: string; displayAs?: string }>;
  derived?: Array<{ id: string }>;
}

export interface DisplayReport {
  puestos: number;
  huerfanos: string[];
  sinMapeo: string[];
}

/**
 * Escribe `stats[].displayAs`.
 *
 * Un mapeo a un derivado inexistente se rechaza y se reporta en vez de
 * escribirse: seria un error mudo, y el panel mostraria en blanco sin que nada
 * fallara.
 */
export function declareDisplayDerivations(
  template: ConStatsYDerivados,
  mapa: Record<string, string>,
): { template: ConStatsYDerivados; report: DisplayReport } {
  const derivados = new Set((template.derived ?? []).map((d) => d.id));

  let puestos = 0;
  const huerfanos: string[] = [];
  const sinMapeo: string[] = [];

  for (const stat of template.stats ?? []) {
    const destino = mapa[stat.id];
    if (!destino) {
      sinMapeo.push(stat.id);
      continue;
    }
    if (!derivados.has(destino)) {
      huerfanos.push(`${stat.id} -> ${destino}`);
      continue;
    }
    stat.displayAs = destino;
    puestos++;
  }

  return { template, report: { puestos, huerfanos, sinMapeo } };
}
