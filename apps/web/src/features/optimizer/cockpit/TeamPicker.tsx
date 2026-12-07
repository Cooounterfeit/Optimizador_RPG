import { useMemo, useState } from 'react';

import { baseOf, type Ally, type Equipment, type GameTemplate, type Item } from '@zenith/shared-types';

import { ItemGlyph } from '../../inventory/ItemGlyph';
import { itemIconUrls } from '../../../lib/images';
import { gameCopy } from '../../game/copy';

/**
 * El equipo del jugador
 * =====================
 * La plantilla declara que aliados EXISTEN y que aporta cada uno; el jugador
 * elige cuales lleva y CON QUE los lleva. Son tres decisiones distintas y por
 * eso no se mezclan:
 *
 *  - el Maestro declara en `template.allies` (quien hay y que da);
 *  - el jugador marca a quien lleva (y eso decide que buffs entran);
 *  - el jugador viste a cada uno, y de esa build sale el valor del buff.
 *
 * Lo tercero es lo que faltaba: sin poder vestir al aliado, el panel solo podia
 * decir "le falta la build" y mandar al jugador a otra pantalla. Un buff como
 * "56 % del ATK base de Bennett" no vale nada si Bennett no lleva arma.
 *
 * Por que no se deriva el equipo de quien tiene build: estar en el juego no es
 * estar en el equipo. Un aliado con build pero no elegido no aporta nada.
 */

interface TeamPickerProps {
  template: GameTemplate;
  /** Ids de perfil elegidos. Vacio = ninguno. */
  chosen: readonly string[];
  onChange: (ids: string[]) => void;
  /** Build de cada aliado, para poder decir si aporta algo o no. */
  builds: Record<string, Equipment>;
  /** Guarda la build de un aliado. */
  onBuild: (profileId: string, slots: Equipment) => Promise<void>;
  /** Todo el inventario: de aqui salen las armas y piezas que se ofrecen. */
  items: readonly Item[];
  disabled?: boolean;
}

/**
 * Los aliados que el jugador puede elegir, con su nombre visible.
 *
 * Dos formas de plantilla, mismo resultado:
 *
 *  - `allies`: el formato viejo, que nombra a cada uno y le da sus buffs.
 *  - `allyBuffs`: solo formulas. Entonces CUALQUIER perfil puede ser aliado, y
 *    el que no pueda alimentar una formula aporta 0. Asi un personaje nuevo del
 *    dataset entra sin editar el JSON.
 */
export const declaredAllies = (template: GameTemplate): { ally: Ally; name: string }[] => {
  if (template.allies?.length) {
    return template.allies.map((ally) => ({
      ally,
      name: template.baseProfiles.find((p) => p.id === ally.profileId)?.name ?? ally.profileId,
    }));
  }
  if (!template.allyBuffs?.length) return [];
  return template.baseProfiles.map((p) => ({
    ally: { profileId: p.id, buffs: [...template.allyBuffs!] },
    name: p.name,
  }));
};

/**
 * Limita la eleccion a lo que cabe en el equipo.
 *
 * Se recorta al marcar y no al calcular: si el jugador elige un cuarto aliado
 * en un equipo de tres, lo que espera es que el cuarto no entre, no que el
 * motor silenciosamente lo ignore.
 */
export const clampTeam = (ids: readonly string[], maxSize: number): string[] =>
  [...new Set(ids)].slice(0, Math.max(0, maxSize));

/**
 * Las piezas que un perfil puede llevar.
 *
 * Un arma de arco no la puede empuñar una espadachina, y ofrecerla seria
 * dejar que el jugador guarde una build imposible. El tipo viaja como
 * `requires: { wt_bow: 1 }` en el arma y `wt_bow: 1` en la base del perfil, asi
 * que la comprobacion es la misma que hace el motor: ninguna pieza cuyos
 * requisitos el perfil no cumpla.
 */
export function piecesFor(
  template: GameTemplate,
  profileId: string,
  slotId: string,
  items: readonly Item[],
): Item[] {
  const perfil = template.baseProfiles.find((p) => p.id === profileId);
  if (!perfil) return [];
  return items.filter((item) => {
    const enRanura = item.slot === slotId || (item.slots ?? []).includes(slotId);
    if (!enRanura) return false;
    for (const [key, value] of Object.entries(item.requires ?? {})) {
      if ((baseOf(perfil)[key] ?? 0) < value) return false;
    }
    return true;
  });
}

const MAX_OPCIONES = 80;

/**
 * Etiqueta de una pieza en el selector.
 *
 * El nombre solo no basta: un inventario real tiene ochenta flores del mismo
 * conjunto y todas se llaman igual, asi que el desplegable no deja elegir. Se
 * anade el nivel, el stat principal y las subestadisticas, que es lo que el
 * jugador mira para decidir. Es texto, no un identificador: el valor de la
 * opcion sigue siendo el id.
 */
export function optionLabel(template: GameTemplate, item: Item): string {
  const nombreStat = (key: string) => template.stats.find((s) => s.id === key)?.name ?? key;
  const conSigno = (key: string, value: number) => {
    const unidad = template.stats.find((s) => s.id === key)?.unit;
    const redondeado = Math.round(value * 10) / 10;
    return `${redondeado}${unidad === 'percent' ? '%' : ''} ${nombreStat(key)}`;
  };

  const partes: string[] = [item.name];
  if (item.refinement) partes.push(`R${item.refinement}`);
  if (item.level !== undefined) partes.push(`+${item.level}`);

  /** Si ya hay algun numero ademas del nombre, no hace falta el ATK. */
  let conStats = false;

  const principal = item.mainStatKey ? item.stats[item.mainStatKey] : undefined;
  if (item.mainStatKey && principal !== undefined) {
    partes.push(conSigno(item.mainStatKey, principal));
    conStats = true;
  }

  /**
   * Las subestadisticas salen del GOOD original cuando existe, porque `stats`
   * es plano y mezcla el principal con las demas.
   */
  const subs = (item.sourceSubstats ?? [])
    .filter((s) => s.key !== item.mainStatKey)
    .sort((a, b) => b.value - a.value)
    .slice(0, 3)
    .map((s) => conSigno(s.key, s.value));
  if (subs.length > 0) {
    partes.push(subs.join(' / '));
    conStats = true;
  }

  /**
   * Ultimo recurso para las armas, que no tienen stat principal ni subs: un
   * jugador puede tener cinco copias del mismo filo al mismo nivel, y sin el
   * ATK no hay forma de saber cual esta eligiendo.
   *
   * Se comprueba `conStats` y NO la longitud de `partes`: un arma siempre lleva
   * el nivel, asi que `partes.length` ya es 2 y esta rama no se ejecutaria
   * nunca. Fue el fallo de la primera version.
   */
  if (!conStats) {
    const atk = item.stats.weaponAtk;
    if (atk !== undefined) partes.push(`${Math.round(atk)} ATK`);
  }

  return partes.join(' · ');
}

/**
 * Etiquetas unicas para una lista de piezas.
 *
 * Dos copias del mismo objeto a nivel y stats iguales producen la misma
 * etiqueta, y un desplegable con dos opciones identicas no se puede usar: el
 * jugador elige "la segunda", que puede ser la que no queria. Se resuelve sobre
 * la LISTA y no dentro de cada pieza, porque solo comparando con las demas se
 * sabe si hay colision. A las repetidas se les anade un sufijo, y solo a ellas.
 */
export function uniqueLabels(
  template: GameTemplate,
  items: readonly Item[],
): { item: Item; label: string }[] {
  const base = items.map((item) => ({ item, label: optionLabel(template, item) }));
  const cuenta = new Map<string, number>();
  for (const { label } of base) cuenta.set(label, (cuenta.get(label) ?? 0) + 1);

  const vistos = new Map<string, number>();
  return base.map(({ item, label }) => {
    if ((cuenta.get(label) ?? 0) <= 1) return { item, label };
    const n = (vistos.get(label) ?? 0) + 1;
    vistos.set(label, n);
    return { item, label: `${label} (${n})` };
  });
}

/** Una ranura de un aliado: la pieza puesta o "empty". */
function AllySlot({
  template,
  profileId,
  slotId,
  slotName,
  slots,
  items,
  onPick,
  disabled,
}: {
  template: GameTemplate;
  profileId: string;
  slotId: string;
  slotName: string;
  slots: Equipment;
  items: readonly Item[];
  onPick: (slotId: string, itemId: string) => void;
  disabled?: boolean;
}) {
  const opciones = useMemo(() => {
    /**
     * Se ordenan por rareza y nivel, de mayor a menor: con 449 armas el corte
     * de `MAX_OPCIONES` dejaria fuera justo las que interesan si el orden fuera
     * el del inventario. Lo que el jugador quiere ver primero es lo mejor.
     */
    const lista = piecesFor(template, profileId, slotId, items);
    return [...lista].sort(
      (a, b) => (b.rarity ?? 0) - (a.rarity ?? 0) || (b.level ?? 0) - (a.level ?? 0),
    );
  }, [template, profileId, slotId, items]);
  const actual = items.find((i) => i.id === slots[slotId]);
  /** Etiquetas sin repetir: dos copias iguales no pueden llamarse igual. */
  const etiquetadas = useMemo(() => uniqueLabels(template, opciones), [template, opciones]);

  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
        {slotName}
      </span>
      <select
        aria-label={`${profileId} ${slotName}`}
        className="h-7 min-w-0 max-w-full truncate rounded-[2px] border border-line bg-background px-1.5 text-[11.5px] text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-50"
        value={slots[slotId] ?? ''}
        disabled={disabled || opciones.length === 0}
        onChange={(event) => onPick(slotId, event.target.value)}
      >
        <option value="">—</option>
        {etiquetadas.slice(0, MAX_OPCIONES).map(({ item, label }) => (
          <option key={item.id} value={item.id}>
            {label}
          </option>
        ))}
      </select>
      {actual ? (
        <ItemGlyph
          name={actual.name}
          rarity={actual.rarity}
          sources={itemIconUrls(template.assets, actual)}
          className="mt-0.5 h-5 w-5 text-[8px]"
        />
      ) : null}
    </label>
  );
}

export function TeamPicker({
  template,
  chosen,
  onChange,
  builds,
  onBuild,
  items,
  disabled,
}: TeamPickerProps) {
  const aliados = declaredAllies(template);
  /** Que aliado tiene la build desplegada. Uno a la vez: sonran seis ranuras. */
  const [abierto, setAbierto] = useState<string | null>(null);

  if (aliados.length === 0) return null;

  const max = template.team?.maxSize ?? 3;
  const marcados = new Set(chosen);

  const alternar = (id: string) => {
    const next = new Set(marcados);
    if (next.has(id)) next.delete(id);
    else if (next.size < max) next.add(id);
    onChange(clampTeam([...next], max));
  };

  /**
   * Cambiar una pieza guarda la build entera. Se quita la ranura anterior de
   * cualquier otra ranura donde estuviera la misma pieza: un arma no puede
   * estar en dos sitios, y el equipo es un mapa ranura -> pieza.
   */
  const pick = (profileId: string, slotId: string, itemId: string) => {
    const anterior = builds[profileId] ?? {};
    const next: Equipment = { ...anterior };
    if (!itemId) {
      delete next[slotId];
    } else {
      for (const slot of template.slots) {
        if (slot.id !== slotId && next[slot.id] === itemId) delete next[slot.id];
      }
      next[slotId] = itemId;
    }
    void onBuild(profileId, next);
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 text-sm font-semibold">{gameCopy.cockpit.team.title}</p>
        <p className="m-0 font-mono text-[10.5px] text-muted-foreground">
          {chosen.length}/{max}
        </p>
      </div>

      <p className="m-0 text-[12.5px] text-muted-foreground">{gameCopy.cockpit.team.hint}</p>

      <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
        {aliados.map(({ ally, name }) => {
          const build = builds[ally.profileId] ?? {};
          const equipado = Object.values(build).filter(Boolean).length;
          const lleno = !marcados.has(ally.profileId) && chosen.length >= max;
          const elegido = marcados.has(ally.profileId);
          const desplegado = abierto === ally.profileId;

          return (
            <li key={ally.profileId}>
              <div
                className={`flex items-start gap-2 px-2 py-2 ${lleno ? 'opacity-50' : ''}`}
              >
                <input
                  type="checkbox"
                  className="mt-[3px]"
                  aria-label={`${name}, on the team`}
                  checked={elegido}
                  disabled={disabled || lleno}
                  onChange={() => alternar(ally.profileId)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="truncate text-[12.5px] font-medium">{name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {equipado === 0
                        ? gameCopy.cockpit.team.noBuild
                        : gameCopy.cockpit.team.pieces.replace('{n}', String(equipado))}
                    </span>
                    {/* Vestir solo tiene sentido si esta en el equipo: si no
                        lleva, su build no entra en el calculo. */}
                    <button
                      type="button"
                      className="ms-auto font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                      disabled={disabled || !elegido}
                      aria-expanded={desplegado}
                      onClick={() => setAbierto(desplegado ? null : ally.profileId)}
                    >
                      {desplegado ? gameCopy.cockpit.team.hide : gameCopy.cockpit.team.gear}
                    </button>
                  </div>

                  {ally.buffs?.length ? (
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      {ally.buffs.map((b) => (
                        <span
                          key={b.id}
                          className="font-mono text-[10px] text-muted-foreground"
                        >
                          {b.label} · {b.target}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="mt-0.5 block font-mono text-[10px] text-muted-foreground">
                      {gameCopy.cockpit.team.noBuffs}
                    </span>
                  )}

                  {desplegado ? (
                    <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-2 sm:grid-cols-3">
                      {template.slots.map((slot) => (
                        <AllySlot
                          key={slot.id}
                          template={template}
                          profileId={ally.profileId}
                          slotId={slot.id}
                          slotName={slot.name}
                          slots={build}
                          items={items}
                          disabled={disabled}
                          onPick={(slotId, itemId) => pick(ally.profileId, slotId, itemId)}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
