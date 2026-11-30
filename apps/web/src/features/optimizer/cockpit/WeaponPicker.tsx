import { useMemo, useState } from 'react';

import type { GameTemplate, Item } from '@zenith/shared-types';

import { gameCopy } from '../../game/copy';
import { itemIconUrls } from '../../../lib/images';
import { ItemGlyph } from '../../inventory/ItemGlyph';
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
  disabled,
}: WeaponPickerProps) {
  const [query, setQuery] = useState('');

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

  const alternar = (id: string) => {
    const next = new Set(marcado);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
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

      <div className="max-h-[280px] overflow-y-auto border-y border-line">
        {visibles.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
            {armas.length === 0 ? gameCopy.cockpit.weapons.empty : gameCopy.cockpit.weapons.noMatches}
          </p>
        ) : (
          visibles.map((grupo) => (
            <div key={grupo.rarity}>
              <p className="label-caps m-0 bg-raised px-3 py-1.5">
                {gameCopy.cockpit.weapons.rarity.replace('{n}', String(grupo.rarity))}
              </p>
              <ul className="m-0 list-none p-0">
                {grupo.items.slice(0, MAX_LISTED).map((arma) => (
                  <li key={arma.id}>
                    <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-[12.5px] hover:bg-surface">
                      <input
                        type="checkbox"
                        className="mt-[3px]"
                        checked={marcado.has(arma.id)}
                        disabled={disabled}
                        onChange={() => alternar(arma.id)}
                      />
                      {/*
                        Icono del arma. Faltaba: el selector solo mostraba texto,
                        y con cuarenta nombres seguidos reconocer un arma de un
                        vistazo es imposible — es justo lo que el icono resuelve.
                        `itemIconUrls` ya resuelve el nombre con sufijo
                        ("AmosBow · Lv. 90") y cae al monograma si no hay icono.
                      */}
                      <ItemGlyph
                        name={arma.name}
                        rarity={arma.rarity}
                        sources={itemIconUrls(template.assets, arma)}
                        className="mt-0.5 h-7 w-7 text-[9px]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="truncate">{arma.name}</span>
                          {arma.refinement !== undefined ? (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              R{arma.refinement}
                            </span>
                          ) : null}
                          {arma.level !== undefined ? (
                            <span className="ms-auto font-mono text-[10.5px] text-muted-foreground">
                              Lv. {arma.level}
                            </span>
                          ) : null}
                        </span>
                        {/*
                          Las pasivas se ven ANTES de buscar: es lo que permite
                          juzgar por que gana un arma y no solo cual gana. La
                          condicion se muestra porque es la que hay que encender
                          en el bloque de contexto.
                        */}
                        {arma.passives?.length ? (
                          <span className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                            {arma.passives.map((p, i) => (
                              <span
                                key={`${p.statId}-${i}`}
                                className="font-mono text-[10px] text-muted-foreground"
                              >
                                {p.cond ? `${p.cond}: ` : ''}
                                {p.value >= 0 ? '+' : ''}
                                {p.value} {p.statId}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
