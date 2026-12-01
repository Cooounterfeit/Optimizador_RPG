import type { ComponentType } from 'react';

import { ConstrainableDeleteRow, ConstrainableEditor } from './ConstrainableEditor';
import { ContextDeleteRow, ContextEditRow, ContextEditor } from './ContextEditor';
import { DatasetsEditor } from './DatasetsEditor';
import { DerivedDeleteRow, DerivedEditRow, DerivedEditor } from './DerivedEditor';
import { EnemyDeleteRow, EnemyEditRow, EnemiesEditor } from './EnemiesEditor';
import { InventoryEditor } from './InventoryEditor';
import { ObjectiveDeleteRow, ObjectiveEditRow, ObjectivesEditor } from './ObjectivesEditor';
import { ProfileDeleteRow } from './ProfileDeleteRow';
import { ProfileEditRow } from './ProfileEditRow';
import { ProfilesEditor } from './ProfilesEditor';
import { SetDeleteRow, SetEditRow, SetsEditor } from './SetsEditor';
import { SlotDeleteRow, SlotEditRow, SlotsEditor } from './SlotsEditor';
import { StatDeleteRow } from './StatDeleteRow';
import { StatEditRow } from './StatEditRow';
import { StatsEditor } from './StatsEditor';

/**
 * Que bloque de la plantilla sabe editarse
 * ========================================
 * `blocks.ts` dice que partes hay y como listarlas, y es dato puro: no sabe de
 * React y asi se prueba sin montar nada. Este registro es la otra mitad, la que
 * dice cual de esas partes ya tiene editor, y de que tipo.
 *
 * `Create` se pinta debajo de la lista. `Edit` se pinta EN EL SITIO de la fila
 * que se esta editando, porque con cuarenta entradas un formulario que aparece
 * al final obliga a recordar cual se estaba tocando.
 *
 * Es un registro y no una cadena de `if` en la pagina por lo de siempre: cada
 * bloque anade una entrada aqui y no toca nada mas. Hoy los siete la tienen.
 */
/** `onDone` puede traer el mensaje de exito que la seccion muestra despues. */
export type RowDone = (message?: string) => void;

export interface BlockEditor {
  /** `onDone` al abrir (limpia el aviso) y al crear (con el mensaje). */
  Create?: ComponentType<{ onDone: RowDone }>;
  Edit?: ComponentType<{ id: string; onDone: RowDone }>;
  Delete?: ComponentType<{ id: string; onDone: RowDone }>;
}

export const BLOCK_EDITORS: Record<string, BlockEditor> = {
  stats: { Create: StatsEditor, Edit: StatEditRow, Delete: StatDeleteRow },
  slots: { Create: SlotsEditor, Edit: SlotEditRow, Delete: SlotDeleteRow },
  objectives: { Create: ObjectivesEditor, Edit: ObjectiveEditRow, Delete: ObjectiveDeleteRow },
  profiles: { Create: ProfilesEditor, Edit: ProfileEditRow, Delete: ProfileDeleteRow },
  derived: { Create: DerivedEditor, Edit: DerivedEditRow, Delete: DerivedDeleteRow },
  sets: { Create: SetsEditor, Edit: SetEditRow, Delete: SetDeleteRow },
  /**
   * `constrainable` no tiene `Edit`: su dato es una lista de ids, y la fila
   * entera es la accion. Quitar uno no rompe ninguna formula, asi que tampoco
   * necesita confirmacion con formulario.
   */
  constrainable: { Create: ConstrainableEditor, Delete: ConstrainableDeleteRow },
  context: { Create: ContextEditor, Edit: ContextEditRow, Delete: ContextDeleteRow },
  enemies: { Create: EnemiesEditor, Edit: EnemyEditRow, Delete: EnemyDeleteRow },
  /**
   * `inventory` y `datasets` solo tienen `Create`: su dato no es una lista de
   * filas, es UN puntero por juego. `Create` es el boton de apertura, y el
   * formulario guarda el objeto entero, asi que no hay "editar la fila tres" ni
   * "borrar la fila tres". Borrarlos tampoco es una operacion con sentido: un
   * juego sin puntero de inventario simplemente no importa archivos.
   */
  inventory: { Create: InventoryEditor },
  datasets: { Create: DatasetsEditor },
};
