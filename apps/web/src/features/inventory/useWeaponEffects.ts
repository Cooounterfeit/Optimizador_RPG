/**
 * Efectos del texto de refinamiento, resueltos y listos para el inventario.
 *
 * POR QUE UN HOOK
 * ---------------
 * `entryItem` no sabe de donde salen los datos del juego: recibe los efectos ya resueltos. Aqui se
 * juntan las tres piezas que si lo saben: el dataset de armas (que la plantilla declara), el mapa
 * de etiquetas (que la plantilla trae en `extensions.inventory.weaponEffects`) y el refinamiento
 * de cada pieza.
 *
 * SI EL DATASET NO CARGA, NO PASA NADA: devuelve una funcion que no aporta efectos y todo queda
 * como hoy. Es "tolerar y avisar", no "funcionar sin red".
 */
import { useMemo } from 'react';

import type { GameTemplate } from '@zenith/shared-types';
import { claveDe, efectosSumables, type EfectoSumable, type ReglaEfecto } from '@zenith/inventory';

import { useDataset } from '../datasets/useDataset';

interface ConfigWeaponEffects {
  dataset?: string;
  rules?: ReglaEfecto[];
  /** Contexto que lleva el numero de cargas (lo declara la plantilla en `context.values`). */
  stacksCond?: string;
  /**
   * Armas que el lector NO debe tocar, con el motivo revisado a mano.
   *
   * No es una lista de excepciones por comodidad: son los casos en que el texto describe el efecto
   * de forma que el lector confunde el numero o la condicion. Se prefiere no sumar nada a sumar un
   * bono que no existe (el error plausible y falso).
   */
  exclude?: Record<string, string>;
}

interface ArmaDelDataset {
  /** Clave del catalogo, si la entrada la trae. Es lo que consulta el inventario. */
  key?: string;
  name?: string;
  refinements?: Record<string, { description?: string }>;
}

const configDe = (template: GameTemplate | undefined): ConfigWeaponEffects | undefined => {
  const inventory = (template?.extensions as Record<string, unknown> | undefined)?.['inventory'];
  if (!inventory || typeof inventory !== 'object') return undefined;
  return (inventory as Record<string, unknown>)['weaponEffects'] as ConfigWeaponEffects | undefined;
};

/** Contexto de cargas declarado por la plantilla, o `undefined` si no lo hay. */
export const stacksCondDe = (template: GameTemplate | undefined): string | undefined =>
  configDe(template)?.stacksCond;

export type ResolverEfectos = (key: string, refinement: number) => EfectoSumable[];

/**
 * La parte pura del hook, para poder probarla sin montar React.
 *
 * Indexa por la CLAVE del catalogo (`entry.key`, que es con lo que consulta el inventario) y deja
 * el nombre visible como respaldo, porque los imports viejos y los datasets que no traen `key` solo
 * tienen nombre. Antes se indexaba solo por nombre: la pasiva entraba unicamente cuando
 * clave ≡ nombre. Respeta las exclusiones revisadas y elige la descripcion del refinamiento pedido.
 */
export function crearResolver(
  entradas: readonly ArmaDelDataset[],
  config: ConfigWeaponEffects | undefined,
): ResolverEfectos {
  const rules = config?.rules ?? [];
  if (!rules.length) return () => [];

  const porClave = new Map<string, ArmaDelDataset>();
  const porNombre = new Map<string, ArmaDelDataset>();
  for (const arma of entradas) {
    if (arma?.key) porClave.set(claveDe(arma.key), arma);
    if (arma?.name) porNombre.set(claveDe(arma.name), arma);
  }

  return (key, refinement) => {
    const buscada = claveDe(String(key ?? ''));
    const arma = porClave.get(buscada) ?? porNombre.get(buscada);
    if (!arma?.name) return [];
    if (config?.exclude?.[arma.name]) return [];
    /**
     * El tope sale de la propia entrada: una arma con seis niveles de refinamiento se lee en R6.
     * Un 5 cableado recortaba R6 a R5, que es otro texto (y otro numero).
     */
    const niveles = Object.keys(arma.refinements ?? {}).length;
    const r = Math.max(1, Math.min(niveles > 0 ? niveles : 5, Math.floor(refinement || 1)));
    const descripcion = arma.refinements?.[`r${r}`]?.description;
    if (!descripcion) return [];
    return efectosSumables(descripcion, rules);
  };
}

export function useWeaponEffects(template: GameTemplate | undefined): ResolverEfectos {
  const config = configDe(template);
  const datasetId = config?.dataset ?? 'weapons';
  const ref = template?.datasets?.[datasetId] ?? null;
  const dataset = useDataset(template?.gameId ?? '', ref ? datasetId : null, ref);

  return useMemo<ResolverEfectos>(() => {
    const entradas = (dataset.content as { entries?: ArmaDelDataset[] } | null)?.entries ?? [];
    return crearResolver(entradas, config);
  }, [config, dataset.content]);
}
