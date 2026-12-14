import { useId, useMemo, useState } from 'react';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { Dialog } from '../../../components/ui/Dialog';
import { gameCopy } from '../../game/copy';
import { ItemCard } from '../../inventory/ItemCard';
import { groupByRarity } from '../weapon-choice';
import { piecesFor } from './TeamPicker';

/**
 * Elegir con que armas se busca
 * =============================
 * Dos usos con el mismo control:
 *
 *  - marcar UNA y dejar las demas fuera: busca alrededor de esa arma.
 *  - marcar VARIAS: busca entre ellas cual da el mejor resultado.
 *
 * Sin nada marcado se usan todas, que es el comportamiento de siempre. Por eso
 * el estado vacio no es "ninguna" sino "todas", y la interfaz lo dice: un
 * selector donde nada marcado significa "ninguna" hace que la busqueda no
 * devuelva nada sin que se entienda por que.
 *
 * Se agrupa por rareza porque asi es como el jugador las piensa. Con cuarenta
 * armas ordenadas por nombre no se decide nada.
 */

interface WeaponPickerProps {
  /** Plantilla, para saber que tipo de arma admite el personaje. */
  template: GameTemplate;
  /**
   * Personaje que se optimiza. Sus requisitos deciden que armas se ofrecen: un
   * arco no lo empuna una espadachina.
   *
   * Sin esto, el selector listaba TODAS las armas de la ranura y dejaba marcar
   * un arma imposible. La busqueda no la elegia (el motor descarta la pieza),
   * pero el jugador veia un resultado que no coincidia con lo que habia marcado.
   */
  profileId: string | undefined;
  /** Ranura que hace de arma en este juego. */
  slotId: string;
  /** Todo el inventario; aqui se filtran las que caben en la ranura. */
  items: readonly Item[];
  /** Ids marcados. Vacio = todas. */
  chosen: readonly string[];
  onChange: (ids: string[]) => void;
  /**
   * Quien lleva cada arma (id de pieza -> id de perfil).
   *
   * Marcar un arma que lleva otro personaje pide confirmacion: quitarsela a
   * alguien cambia SU build, y eso no puede pasar sin que el jugador lo vea.
   */
  owners?: ReadonlyMap<string, string>;
  disabled?: boolean;
}

const MAX_LISTED = 60;

export function WeaponPicker({
  template,
  profileId,
  slotId,
  items,
  chosen,
  onChange,
  owners,
  disabled,
}: WeaponPickerProps) {
  const [query, setQuery] = useState('');
  /** Arma ajena esperando permiso para quitarsela a su duenio. */
  const [pendiente, setPendiente] = useState<string | null>(null);
  const avisoId = useId();

  /**
   * Solo las armas que ESTE personaje puede llevar.
   *
   * Se reutiliza `piecesFor`, la misma funcion que viste a los aliados: aplica
   * los requisitos de la pieza contra la base del perfil, que es exactamente lo
   * que hace el motor antes de buscar. Una sola definicion de "compatible".
   */
  const armas = useMemo(
    () => (profileId ? piecesFor(template, profileId, slotId, items) : []),
    [template, profileId, slotId, items],
  );
  const grupos = useMemo(() => groupByRarity(armas), [armas]);

  const marcado = new Set(chosen);
  const todas = chosen.length === 0;

  const nombreDePersonaje = (profileId: string) =>
    template.baseProfiles.find((profile) => profile.id === profileId)?.name ?? profileId;
  /** Nombre del duenio, si el arma esta puesta en alguien. */
  const duenio = (id: string): string | undefined => {
    const profileId = owners?.get(id);
    return profileId ? nombreDePersonaje(profileId) : undefined;
  };

  const alternar = (id: string) => {
    const next = new Set(marcado);
    if (next.has(id)) {
      next.delete(id);
      onChange([...next]);
      return;
    }
    /** Quitarle el arma a otro personaje se pregunta, no se hace. */
    if (duenio(id)) {
      setPendiente(id);
      return;
    }
    next.add(id);
    onChange([...next]);
  };

  const confirmarCesion = () => {
    if (!pendiente) return;
    onChange([...new Set([...marcado, pendiente])]);
    setPendiente(null);
  };

  const needle = query.trim().toLocaleLowerCase();
  const visibles = grupos
    .map((g) => ({
      ...g,
      items: needle
        ? g.items.filter((w) => w.name.toLocaleLowerCase().includes(needle))
        : g.items,
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 text-sm font-semibold">{gameCopy.cockpit.weapons.title}</p>
        <p className="m-0 font-mono text-[10.5px] text-muted-foreground">
          {todas
            ? gameCopy.cockpit.weapons.all.replace('{n}', String(armas.length))
            : gameCopy.cockpit.weapons.chosen.replace('{n}', String(chosen.length))}
        </p>
      </div>

      <p className="m-0 text-[12.5px] text-muted-foreground">
        {todas ? gameCopy.cockpit.weapons.hintAll : gameCopy.cockpit.weapons.hintSome}
      </p>

      {/*
        Se pregunta en una ventana centrada y no en un aviso en linea: el aviso
        vivia arriba del bloque mientras el jugador pulsaba una carta a media
        rejilla, asi que marcar el arma parecia no hacer nada.
      */}
      {pendiente ? (
        <Dialog
          titleId={avisoId}
          onClose={() => setPendiente(null)}
          widthClassName="max-w-[420px]"
        >
          <div className="grid gap-3">
            <h3 id={avisoId} className="m-0 text-[13px] font-semibold">
              {gameCopy.cockpit.weapons.inUseTitle}
            </h3>
            <p className="m-0 text-[12.5px] text-muted-foreground">
              <strong className="font-semibold text-foreground">
                {armas.find((arma) => arma.id === pendiente)?.name ?? pendiente}
              </strong>{' '}
              {gameCopy.cockpit.weapons.takenBy(duenio(pendiente) ?? '')}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="h-[28px] rounded-[2px] border border-line px-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground"
                onClick={() => setPendiente(null)}
              >
                {gameCopy.cockpit.weapons.cancel}
              </button>
              <button
                type="button"
                className="h-[28px] rounded-[2px] border border-line-strong px-2.5 font-mono text-[10px] uppercase tracking-[0.1em] text-foreground"
                onClick={confirmarCesion}
              >
                {gameCopy.cockpit.weapons.takeIt}
              </button>
            </div>
          </div>
        </Dialog>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          className="h-[32px] min-w-[180px] flex-1 rounded-[2px] border border-line bg-surface px-2 text-[12.5px] text-foreground outline-none focus:border-line-strong"
          placeholder={gameCopy.cockpit.weapons.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {/* Volver a "todas" tiene que ser un boton: con cuarenta marcadas, ir
            una por una no es una opcion. */}
        <button
          type="button"
          className="h-[32px] rounded-[2px] border border-line px-3 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground disabled:opacity-40"
          onClick={() => onChange([])}
          disabled={disabled || todas}
        >
          {gameCopy.cockpit.weapons.clear}
        </button>
      </div>

      <div className="max-h-[380px] overflow-y-auto border-y border-line">
        {visibles.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
            {armas.length === 0 ? gameCopy.cockpit.weapons.empty : gameCopy.cockpit.weapons.noMatches}
          </p>
        ) : (
          visibles.map((grupo) => (
            <div key={grupo.rarity}>
              <p className="label-caps sticky top-0 z-10 m-0 bg-raised px-3 py-1.5">
                {gameCopy.cockpit.weapons.rarity.replace('{n}', String(grupo.rarity))}
              </p>
              {/*
                Rejilla de cartas, no lista. Se mantiene todo lo que la lista
                resolvia y que no es decorativo: checkbox, refinamiento, nivel y
                las pasivas con su condicion. Las pasivas siguen visibles porque
                son lo que permite juzgar POR QUE gana un arma.
              */}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2 p-2">
                {grupo.items.slice(0, MAX_LISTED).map((arma) => (
                  <ItemCard
                    key={arma.id}
                    template={template}
                    item={arma}
                    /** Mientras se pregunta, la carta ya se ve elegida: sin eso,
                     * pulsarla parecia no hacer nada. */
                    selected={marcado.has(arma.id) || pendiente === arma.id}
                    ownerName={duenio(arma.id)}
                    className={disabled ? 'opacity-60' : undefined}
                    onClick={() => {
                      if (!disabled) alternar(arma.id);
                    }}
                    footer={
                      <div className="grid gap-1">
                        <label className="flex cursor-pointer items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={marcado.has(arma.id)}
                            disabled={disabled}
                            onChange={() => alternar(arma.id)}
                            onClick={(event) => event.stopPropagation()}
                          />
                          {arma.refinement === undefined ? null : `R${arma.refinement}`}
                          {arma.level === undefined ? null : ` · Lv. ${arma.level}`}
                        </label>
                        {arma.passives?.length ? (
                          <span className="flex flex-wrap gap-x-2 gap-y-0.5">
                            {arma.passives.map((p, i) => (
                              <span
                                key={`${p.statId}-${i}`}
                                className="font-mono text-[9.5px] text-muted-foreground"
                              >
                                {p.cond ? `${p.cond}: ` : ''}
                                {p.value >= 0 ? '+' : ''}
                                {p.value} {p.statId}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </div>
                    }
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
