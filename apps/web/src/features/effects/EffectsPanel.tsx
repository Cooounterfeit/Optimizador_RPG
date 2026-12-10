import type { EffectDef, EffectSelection, GameTemplate } from '@zenith/shared-types';
import { activeEffects, effectPointer } from '@zenith/shared-types';

import { gameCopy } from '../game/copy';
import { EffectCard } from './EffectCard';
import { EffectPicker } from './EffectPicker';

/**
 * Panel de efectos
 * ================
 * Activa pociones, buffs y auras, y elige su nivel.
 *
 * El contrato es de la plantilla: lo que el juego declara es lo que se dibuja.
 * Sin `extensions.effects` no hay panel, y el resto de la pantalla queda igual.
 *
 * Dos reglas del motor se reflejan aqui para que no sorprendan:
 *
 *  - Un grupo exclusivo deja un solo efecto activo. Al marcar otro del mismo
 *    grupo se desmarca el anterior, en vez de dejar una lista que el motor va a
 *    recortar por su cuenta.
 *  - La inmunidad se avisa en vez de esconderse. Si A anula a B y los dos estan
 *    marcados, B sigue marcado pero se dice que no cuenta: quitarlo por debajo
 *    haria que el jugador viera su eleccion desaparecer sin motivo.
 */

interface EffectsPanelProps {
  template: GameTemplate;
  /** Efectos marcados, en el orden en que se eligieron. */
  selection: readonly EffectSelection[];
  onChange: (next: EffectSelection[]) => void;
  disabled?: boolean;
}

/** Marca o desmarca un efecto, respetando grupos e inmunidades. */
export function toggleEffect(
  pointer: ReturnType<typeof effectPointer>,
  selection: readonly EffectSelection[],
  def: EffectDef,
  active: boolean,
): EffectSelection[] {
  if (!pointer) return [...selection];
  if (!active) return selection.filter((applied) => applied.id !== def.id);

  const byId = new Map(pointer.definitions.map((entry) => [entry.id, entry]));
  const previous = selection.find((applied) => applied.id === def.id);
  // Al activar, sale cualquier otro del mismo grupo exclusivo.
  const kept = selection.filter((applied) => {
    if (applied.id === def.id) return false;
    if (!def.exclusiveGroup) return true;
    return byId.get(applied.id)?.exclusiveGroup !== def.exclusiveGroup;
  });
  return [...kept, { id: def.id, level: previous?.level ?? 1 }];
}

/** Cambia el nivel de un efecto ya marcado, recortado a `[1, maxLevel]`. */
export function setEffectLevel(
  def: EffectDef,
  selection: readonly EffectSelection[],
  raw: number,
): EffectSelection[] {
  const level = Math.min(def.maxLevel, Math.max(1, Math.floor(raw) || 1));
  return selection.map((applied) => (applied.id === def.id ? { ...applied, level } : applied));
}

export function EffectsPanel({ template, selection, onChange, disabled }: EffectsPanelProps) {
  const pointer = effectPointer(template);
  if (!pointer || pointer.definitions.length === 0) return null;

  const levelLabel = pointer.labels?.level ?? gameCopy.effects.level;
  const byId = new Map(pointer.definitions.map((entry) => [entry.id, entry]));
  const modeled = pointer.definitions.filter((def) => def.perLevel.length > 0);
  const effective = new Set(activeEffects(pointer, selection).map((entry) => entry.def.id));

  /** Quien anula este efecto, si hay alguno activo que lo haga. */
  const immunizer = (def: EffectDef): string | undefined =>
    pointer.definitions.find(
      (entry) => effective.has(entry.id) && (entry.immunityFrom ?? []).includes(def.id),
    )?.name;

  const selected = selection
    .map((applied) => ({ applied, def: byId.get(applied.id) }))
    .filter((entry): entry is { applied: EffectSelection; def: EffectDef } => entry.def !== undefined);

  return (
    <div className="flex flex-col gap-2">
      {modeled.length > 0 ? (
        <EffectPicker
          template={template}
          pointer={pointer}
          selection={selection}
          disabled={disabled}
          onSelect={(def) => onChange(toggleEffect(pointer, selection, def, true))}
        />
      ) : null}

      {selected.length === 0 ? (
        <p className="m-0 text-[11.5px] text-muted-foreground">{gameCopy.effects.empty}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {selected.map(({ applied, def }) => {
            const level = Math.min(def.maxLevel, Math.max(1, applied.level));
            return (
              <EffectCard
                key={def.id}
                template={template}
                def={def}
                level={level}
                levelLabel={levelLabel}
                blocker={effective.has(def.id) ? undefined : immunizer(def)}
                disabled={disabled}
                onLevel={(next) => onChange(setEffectLevel(def, selection, next))}
                onRemove={() => onChange(toggleEffect(pointer, selection, def, false))}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
