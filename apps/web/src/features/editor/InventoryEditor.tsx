import { useState } from 'react';

import { inventoryPointer, type InventoryPointer, type InventoryRules } from '@zenith/inventory';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { editorCopy } from './copy';

/**
 * Puntero de inventario
 * =====================
 * `blocks.ts` ya listaba este bloque y `BLOCK_EDITORS` no tenia editor: la lista
 * lo mostraba y **no se podia abrir**. Para el Maestro es el hueco central —
 * "consume el dataset del juego para complementar su plantilla"— y sin el la
 * unica via era escribir el JSON a mano.
 *
 * Aqui se edita el PUNTERO, no el contenido: donde vive el catalogo y como se
 * llaman sus ranuras y stats. El catalogo entero se importa en otro sitio, y
 * mezclar las dos cosas en un formulario haria que un cambio de URL pareciera
 * una importacion.
 *
 * Los mapas de ranuras y stats se editan como TEXTO (`clave = id`) y no como
 * filas: son diccionarios, pueden tener cuarenta entradas, y un formulario de
 * alta por fila obligaria a hacer cuarenta viajes para retocar una coma.
 */

/** Dice si el puntero actual viene embebido, por URL o no existe. */
export function inventoryState(pointer: InventoryPointer | null): string {
  if (!pointer) return editorCopy.inventory.none;
  if (pointer.catalog) return editorCopy.inventory.embedded;
  return pointer.catalogUrl ?? editorCopy.inventory.none;
}

interface Draft {
  catalogUrl: string;
  format: string;
  weaponSlot: string;
  /** Pares `clave = id`, uno por linea. */
  slots: string;
  stats: string;
  rarities: string;
  artifactMin: string;
  artifactMax: string;
  itemMin: string;
  itemMax: string;
}

const pares = (record: Record<string, string>): string =>
  Object.entries(record)
    .map(([key, value]) => `${key} = ${value}`)
    .join('\n');

/** Lee `clave = id` por lineas. Ignora lineas vacias y comentarios con `#`. */
export function parsePairs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const linea of text.split('\n')) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) continue;
    const corte = limpia.indexOf('=');
    if (corte < 0) continue;
    const clave = limpia.slice(0, corte).trim();
    const valor = limpia.slice(corte + 1).trim();
    if (clave) out[clave] = valor;
  }
  return out;
}

/**
 * Lee una lista de numeros separados por coma o espacio.
 *
 * El filtro de cadenas vacias NO es decorativo: `Number('')` es `0`, no `NaN`,
 * asi que sin el una entrada vacia producia `[0]` y el autor guardaba una
 * rareza cero sin haber escrito nada. Lo encontro un test; se arreglo el codigo,
 * no la prueba.
 */
export function parseNumbers(text: string): number[] {
  return text
    .split(/[\s,]+/)
    .filter((parte) => parte.trim() !== '')
    .map((parte) => Number(parte))
    .filter((n) => Number.isFinite(n));
}

const draftOf = (pointer: InventoryPointer | null): Draft => ({
  catalogUrl: pointer?.catalogUrl ?? '',
  format: pointer?.rules.format ?? 'good',
  weaponSlot: pointer?.rules.weaponSlot ?? '',
  slots: pares(pointer?.rules.slots ?? {}),
  stats: pares(pointer?.rules.stats ?? {}),
  rarities: (pointer?.rules.rarities ?? []).join(', '),
  artifactMin: String(pointer?.rules.artifactLevelRange?.min ?? 0),
  artifactMax: String(pointer?.rules.artifactLevelRange?.max ?? 0),
  itemMin: String(pointer?.rules.itemLevelRange?.min ?? 0),
  itemMax: String(pointer?.rules.itemLevelRange?.max ?? 0),
});

export function InventoryEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  /**
   * El puntero y el borrador se calculan ANTES del retorno temprano.
   *
   * `useState` despues de un `if (...) return null` se salta en el primer render
   * y React rompe con "rendered more hooks than during the previous render".
   * Es el mismo fallo que ya aparecio en `TeamsPage`; aqui queda fijado.
   */
  const pointer = template ? inventoryPointer(template) : null;
  const [draft, setDraft] = useState<Draft>(() => draftOf(pointer));

  if (!template) return null;

  const submit = async () => {
    /**
     * El esquema exige catalogo o URL. Se comprueba aqui para dar el mensaje
     * ANTES de guardar: el validador tambien lo diria, pero despues de cerrar el
     * formulario y sin señalar el campo.
     */
    if (!pointer?.catalog && !draft.catalogUrl.trim()) {
      setError(editorCopy.inventory.needSource);
      return;
    }

    /**
     * Las reglas previas se conservan enteras: este formulario no edita curvas
     * de stat principal ni ascension, y perderlas al guardar seria borrar datos
     * que el autor ya tenia.
     *
     * El tipo base va explicito (`InventoryRules`) y no por inferencia del
     * `??`: el spread de un objeto sin campos opcionales deja esos campos como
     * `undefined` y el asignado deja de encajar.
     */
    const previas: InventoryRules = pointer?.rules ?? {
      format: 'good',
      slots: {},
      stats: {},
      rarities: [],
      artifactLevelRange: { min: 0, max: 0 },
      itemLevelRange: { min: 0, max: 0 },
      ascensionLevels: [],
      mainStats: {},
      labels: {},
    };

    const rules: InventoryRules = {
      ...previas,
      format: draft.format.trim() || 'good',
      ...(draft.weaponSlot.trim() ? { weaponSlot: draft.weaponSlot.trim() } : {}),
      slots: parsePairs(draft.slots),
      stats: parsePairs(draft.stats),
      rarities: parseNumbers(draft.rarities),
      artifactLevelRange: {
        min: Number(draft.artifactMin) || 0,
        max: Number(draft.artifactMax) || 0,
      },
      itemLevelRange: {
        min: Number(draft.itemMin) || 0,
        max: Number(draft.itemMax) || 0,
      },
    };

    const next: InventoryPointer = {
      kind: 'inventory',
      ...(draft.catalogUrl.trim() ? { catalogUrl: draft.catalogUrl.trim() } : {}),
      // El catalogo embebido se conserva: este formulario no lo toca y borrarlo
      // dejaria al juego sin sus entradas sin que el autor lo pidiera.
      ...(pointer?.catalog ? { catalog: pointer.catalog } : {}),
      ...(pointer?.catalogVersion ? { catalogVersion: pointer.catalogVersion } : {}),
      rules,
    };

    if (
      await save({
        ...template,
        extensions: { ...template.extensions, inventory: next },
      })
    ) {
      setDone(editorCopy.inventory.saved);
      setOpen(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDone(null);
            setDraft(draftOf(pointer));
            setOpen(true);
          }}
        >
          {pointer ? editorCopy.inventory.edit : editorCopy.inventory.add}
        </Button>
        <p className="m-0 font-mono text-[11px] text-muted-foreground">{inventoryState(pointer)}</p>
        {done ? (
          <p className="m-0 text-[13px] text-muted-foreground" role="status">
            {done}
          </p>
        ) : null}
      </div>
    );
  }

  const campo = (key: keyof Draft, etiqueta: string, id: string, placeholder?: string) => (
    <div>
      <label className={labelClass} htmlFor={id}>
        {etiqueta}
      </label>
      <input
        id={id}
        className={fieldClass}
        value={draft[key]}
        placeholder={placeholder}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      />
    </div>
  );

  return (
    <BlockForm
      submitLabel={editorCopy.generic.save}
      pendingLabel={editorCopy.generic.pending}
      error={error}
      pending={pending}
      onSubmit={submit}
      onCancel={() => {
        setDraft(draftOf(pointer));
        setError(null);
        setOpen(false);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {campo('catalogUrl', editorCopy.inventory.catalogUrl, 'inv-url', '/catalog.json')}
        {campo('format', editorCopy.inventory.format, 'inv-format', 'good')}
        {campo('weaponSlot', editorCopy.inventory.weaponSlot, 'inv-weapon', 'weapon')}
        {campo('rarities', editorCopy.inventory.rarities, 'inv-rarities', '5, 4, 3')}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {campo('artifactMin', editorCopy.inventory.artifactMin, 'inv-art-min')}
        {campo('artifactMax', editorCopy.inventory.artifactMax, 'inv-art-max')}
        {campo('itemMin', editorCopy.inventory.itemMin, 'inv-item-min')}
        {campo('itemMax', editorCopy.inventory.itemMax, 'inv-item-max')}
      </div>

      <div>
        <label className={labelClass} htmlFor="inv-slots">
          {editorCopy.inventory.slots}
        </label>
        <textarea
          id="inv-slots"
          rows={4}
          className={fieldClass}
          value={draft.slots}
          placeholder={'Hand = hand\nHead = head'}
          onChange={(event) => setDraft({ ...draft, slots: event.target.value })}
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="inv-stats">
          {editorCopy.inventory.statsMap}
        </label>
        <textarea
          id="inv-stats"
          rows={4}
          className={fieldClass}
          value={draft.stats}
          placeholder={'HP = hp\nATK = atk'}
          onChange={(event) => setDraft({ ...draft, stats: event.target.value })}
        />
      </div>
    </BlockForm>
  );
}
