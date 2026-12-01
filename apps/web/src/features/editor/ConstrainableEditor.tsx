import { useState } from 'react';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { BlockForm, useBlockSave } from './BlockForm';
import { editorCopy } from './copy';

/**
 * Elegir que estadisticas se pueden restringir
 * ============================================
 * No es una lista de filtros: el motor usa los minimos y maximos para **podar
 * ramas enteras** antes de mirarlas. Por eso el bloque importa y por eso
 * tambien es el mas simple de editar — se elige de un desplegable, no se escribe
 * nada.
 *
 * La lista no crea estadisticas: solo dice cuales de las que ya existen pueden
 * llevar un tope. Una estadistica que no esta aqui sigue participando en el
 * calculo, simplemente el jugador no puede exigirle un minimo.
 *
 * Como el dato es una lista de ids sin nombre propio, `Edit` y `Delete` no
 * necesitan formulario: la fila entera es la accion. Se resuelven con un boton
 * por fila, que es lo que el registro permite.
 */

export function ConstrainableEditor() {
  const { template, save, error, pending, setError } = useBlockSave();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState('');

  if (!template) return null;

  /** Solo las que aun no estan: repetir un id no aporta y confunde. */
  const available = template.stats.filter(
    (stat) => !template.constrainableStats.includes(stat.id),
  );

  const add = async () => {
    if (!picked) {
      setError(editorCopy.constrainable.pickFirst);
      return;
    }
    if (template.constrainableStats.includes(picked)) return;
    if (
      await save({
        ...template,
        constrainableStats: [...template.constrainableStats, picked],
      })
    ) {
      setPicked('');
      setOpen(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={available.length === 0}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          {`${editorCopy.generic.add} ${editorCopy.constrainable.noun}`}
        </Button>
        {available.length === 0 ? (
          <p className="m-0 text-[13px] text-muted-foreground">
            {editorCopy.constrainable.allUsed}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <BlockForm
      submitLabel={editorCopy.generic.add}
      pendingLabel={editorCopy.generic.pending}
      error={error}
      pending={pending}
      onSubmit={add}
      onCancel={() => {
        setPicked('');
        setError(null);
        setOpen(false);
      }}
    >
      <div>
        <label className={labelClass} htmlFor="constrainable-stat">
          {editorCopy.constrainable.pickStat}
        </label>
        <select
          id="constrainable-stat"
          className={fieldClass}
          value={picked}
          onChange={(event) => setPicked(event.target.value)}
        >
          <option value="">{editorCopy.constrainable.pickStat}</option>
          {available.map((stat) => (
            <option key={stat.id} value={stat.id}>
              {stat.name}
            </option>
          ))}
        </select>
      </div>
    </BlockForm>
  );
}

/**
 * Quitar una estadistica de la lista.
 *
 * La fila entera es la accion: el registro pinta `Delete` en el sitio de la
 * fila, y aqui no hay nada que confirmar porque quitar un tope no rompe ninguna
 * formula. Se resuelve sin preguntar y sin formulario.
 */
export function ConstrainableDeleteRow({
  id,
  onDone,
}: {
  id: string;
  onDone: (message?: string) => void;
}) {
  const { template, save, error, pending } = useBlockSave();

  if (!template) return null;

  const remove = async () => {
    if (
      await save({
        ...template,
        constrainableStats: template.constrainableStats.filter((entry) => entry !== id),
      })
    ) {
      onDone(editorCopy.generic.deleted);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 px-1 py-2">
      <p className="m-0 flex-1 text-[13px]">
        {editorCopy.constrainable.removeIntro}
      </p>
      <Button type="button" variant="outline" disabled={pending} onClick={() => void remove()}>
        {editorCopy.generic.deleteConfirm}
      </Button>
      <button
        type="button"
        onClick={() => onDone()}
        className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        {editorCopy.stats.cancel}
      </button>
      {error ? (
        <p className="m-0 w-full text-[12.5px] text-[oklch(0.78_0.16_25)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
