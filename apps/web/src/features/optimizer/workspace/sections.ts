import type { ComponentType } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { OptimizerPage } from '../../../app/OptimizerPage';
import {
  IconCharacter,
  IconConfig,
  IconDamage,
  IconGrid,
  IconInventory,
  IconOptimize,
  IconOverview,
  IconSkills,
} from '../../../components/icons';
import { DamageCalculatorPage } from '../../damage/DamageCalculatorPage';
import { ConfigurationPage } from '../../editor/ConfigurationPage';
import { InventoryPage } from '../../inventory/InventoryPage';
import { OverviewPage } from '../../optimizer/OverviewPage';
import { CharacterSheetPage } from '../../sheet/CharacterSheetPage';
import { SkillTreePage } from '../../skills/SkillTreePage';
import { TeamsPage } from '../../teams/TeamsPage';

export type WorkspaceSectionId =
  | 'overview'
  | 'optimize'
  | 'character'
  | 'inventory'
  | 'teams'
  | 'skills'
  | 'damage'
  | 'config';

export interface WorkspaceSection {
  id: WorkspaceSectionId;
  /** Segmento de URL despues de `/optimizer/:id`; vacio para la seccion base. */
  path: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  Component: ComponentType;
  /** Secciones que dependen de una capacidad declarada en la plantilla. */
  isAvailable?: (template: GameTemplate) => boolean;
}

/**
 * El orden es el de lectura del rail. Las secciones opcionales se esconden si
 * la plantilla no declara la capacidad; las URLs existentes no cambian.
 *
 * La seccion base (`/optimizer/:id`) es Overview: la ficha del juego. Optimize
 * vive en `/optimize`, que es donde se calcula.
 */
export const WORKSPACE_SECTIONS: WorkspaceSection[] = [
  {
    id: 'overview',
    path: '',
    label: 'Overview',
    Icon: IconOverview,
    Component: OverviewPage,
  },
  {
    id: 'optimize',
    path: 'optimize',
    label: 'Optimize',
    Icon: IconOptimize,
    Component: OptimizerPage,
  },
  {
    id: 'character',
    path: 'personaje',
    label: 'Character',
    Icon: IconCharacter,
    Component: CharacterSheetPage,
  },
  {
    id: 'inventory',
    path: 'inventario',
    label: 'Inventory',
    Icon: IconInventory,
    Component: InventoryPage,
  },
  /**
   * Teams solo si la plantilla declara aliados: sin ellos no hay equipo que
   * guardar, y una entrada que siempre contesta que no hay es peor que no
   * tenerla.
   */
  {
    id: 'teams',
    path: 'equipos',
    label: 'Teams',
    Icon: IconGrid,
    Component: TeamsPage,
    isAvailable: (template) =>
      (template.allies?.length ?? 0) > 0 || (template.allyBuffs?.length ?? 0) > 0,
  },
  {
    id: 'skills',
    path: 'habilidades',
    label: 'Skills',
    Icon: IconSkills,
    Component: SkillTreePage,
    isAvailable: (template) => Boolean(template.skillTrees?.length),
  },
  {
    id: 'damage',
    path: 'dano',
    label: 'Damage',
    Icon: IconDamage,
    Component: DamageCalculatorPage,
    isAvailable: (template) => Boolean(template.damageCalculator),
  },
  // Al final del rail a proposito: se consulta cuando algo no cuadra, no es
  // por donde se empieza. Siempre disponible, porque un juego a medio armar
  // es justo el que mas necesita que le digan que le falta.
  {
    id: 'config',
    path: 'configuracion',
    label: 'Configuration',
    Icon: IconConfig,
    Component: ConfigurationPage,
  },
];

/** Seccion a la que pertenece el splat de la ruta (`''` es Optimize). */
export function sectionFromSplat(splat: string | undefined): WorkspaceSection | undefined {
  const path = (splat ?? '').replace(/^\/+|\/+$/g, '');
  return WORKSPACE_SECTIONS.find((section) => section.path === path);
}

/** URL de una seccion dentro del workspace. */
export function sectionHref(id: string, section: WorkspaceSection): string {
  return `/optimizer/${id}${section.path ? `/${section.path}` : ''}`;
}
