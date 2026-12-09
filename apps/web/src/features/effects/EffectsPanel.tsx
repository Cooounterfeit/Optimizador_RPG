import type { EffectDef, EffectSelection, GameTemplate } from '@zenith/shared-types';
import { activeEffects, effectPointer } from '@zenith/shared-types';

import { gameCopy } from '../game/copy';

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

const levelInput =
  'h-6 w-12 rounded-[2px] border border-line bg-background px-1.5 text-center font-mono text-[11px] text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-40';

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
  const applied = new Map(selection.map((entry) => [entry.id, entry.level]));
  const effective = new Set(activeEffects(pointer, selection).map((entry) => entry.def.id));

  /** Quien anula este efecto, si hay alguno activo que lo haga. */
  const immunizer = (def: EffectDef): string | undefined =>
    pointer.definitions.find(
      (entry) => effective.has(entry.id) && (entry.immunityFrom ?? []).includes(def.id),
    )?.name;

  return (
    <div className="flex flex-col gap-1.5">
      {pointer.definitions.map((def) => {
        const checked = applied.has(def.id);
        const level = applied.get(def.id) ?? 1;
        const blocker = checked && !effective.has(def.id) ? immunizer(def) : undefined;
        return (
          <div key={def.id} className="flex min-w-0 items-center gap-2.5">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                disabled={disabled}
                checked={checked}
                onChange={(event) => onChange(toggleEffect(pointer, selection, def, event.target.checked))}
              />
              <span
                className={`truncate ${def.kind === 'bad' ? 'text-muted-foreground' : 'text-foreground'}`}
                title={def.name}
              >
                {def.name}
              </span>
            </label>

            {checked && def.maxLevel > 1 ? (
              <label className="flex shrink-0 items-center gap-1">
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                  {levelLabel}
                </span>
                <input
                  type="number"
                  aria-label={`${levelLabel} ${def.name}`}
                  className={levelInput}
                  disabled={disabled}
                  min={1}
                  max={def.maxLevel}
                  value={level}
                  onChange={(event) => onChange(setEffectLevel(def, selection, Number(event.target.value)))}
                />
              </label>
            ) : null}

            {blocker ? (
              <span className="shrink-0 text-[10.5px] text-muted-foreground">
                {gameCopy.effects.ignored(blocker)}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
