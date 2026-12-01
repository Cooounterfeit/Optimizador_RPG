import { useMemo } from 'react';

import type { GameTemplate } from '@zenith/shared-types';

import { gameCopy } from '../../game/copy';

/**
 * Contexto de la busqueda: enemigo, valores sueltos e interruptores (CTX-01)
 * ========================================================================
 * El editor ya permite declarar contexto y enemigos con nombre, pero hasta
 * ahora NINGUN consumidor podia elegirlos: `buildSolveRequest` no recibia el
 * mapa, asi que el motor usaba siempre los valores por defecto y el bloque
 * entero era inalcanzable desde la pantalla de optimizar.
 *
 * Dos formas de rellenarlo, y las dos conviven:
 *
 *  - Un preset de enemigo: un atajo. Elige los numeros y los vuelca.
 *  - Los campos sueltos: el ajuste fino. Editar despues de elegir preset es
 *    legitimo y por eso el preset no bloquea nada.
 *
 * Los condicionales son casillas aparte porque no son un numero que se elige
 * entre muchos: son si o no, y pintarlos como un campo numerico invitaria a
 * escribir 0.7, que el motor redondea pero el autor no quiso decir.
 */

const control =
  'h-7 w-full rounded-[2px] border border-line bg-background px-2 font-mono text-[11.5px] text-foreground outline-none transition-colors focus:border-line-strong';

interface ContextPanelProps {
  template: GameTemplate;
  /** Valores elegidos, por id SIN prefijo. */
  value: Record<string, number>;
  onChange: (next: Record<string, number>) => void;
  disabled?: boolean;
}

export function ContextPanel({ template, value, onChange, disabled }: ContextPanelProps) {
  const values = template.context?.values ?? {};
  const conditionals = template.context?.conditionals ?? {};
  const presets = template.enemies?.presets ?? [];

  const valueIds = useMemo(() => Object.keys(values), [values]);
  const conditionalIds = useMemo(() => Object.keys(conditionals), [conditionals]);

  if (valueIds.length === 0 && conditionalIds.length === 0) return null;

  const pick = (id: string, raw: number) => {
    const def = values[id];
    const min = def?.min ?? Number.NEGATIVE_INFINITY;
    const max = def?.max ?? Number.POSITIVE_INFINITY;
    onChange({ ...value, [id]: Math.min(Math.max(raw, min), max) });
  };

  /**
   * Un preset escribe SOLO las claves que declara, y deja el resto como estaba.
   * Volcar el contexto entero desde un preset viejos borraria los valores que
   * el jugador ya habia ajustado a mano.
   */
  const applyPreset = (id: string) => {
    const preset = presets.find((entry) => entry.id === id);
    if (!preset) return;
    const next: Record<string, number> = { ...value };
    for (const [key, raw] of Object.entries(preset.stats ?? {})) {
      if (!(key in values)) continue;
      const def = values[key];
      const min = def.min ?? Number.NEGATIVE_INFINITY;
      const max = def.max ?? Number.POSITIVE_INFINITY;
      next[key] = Math.min(Math.max(raw, min), max);
    }
    onChange(next);
  };

  /** El preset que coincide exactamente con los valores actuales, si hay uno. */
  const activePreset = presets.find((preset) => {
    const entries = Object.entries(preset.stats ?? {}).filter(([key]) => key in values);
    return entries.length > 0 && entries.every(([key, raw]) => Math.abs((value[key] ?? 0) - raw) < 1e-9);
  });

  return (
    <div className="flex flex-col gap-2">
      {presets.length > 0 ? (
        <label className="flex flex-col gap-1">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
            {gameCopy.context.opponent}
          </span>
          <select
            className={control}
            disabled={disabled}
            value={activePreset?.id ?? ''}
            onChange={(event) => applyPreset(event.target.value)}
          >
            <option value="">{gameCopy.context.custom}</option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {valueIds.map((id) => {
        const def = values[id];
        return (
          <label key={id} className="flex flex-col gap-1">
            <span className="truncate font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              {def.label}
            </span>
            {def.options?.length ? (
              <select
                className={control}
                disabled={disabled}
                value={String(value[id] ?? def.default)}
                onChange={(event) => pick(id, Number(event.target.value))}
              >
                {def.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                aria-label={def.label}
                className={control}
                disabled={disabled}
                min={def.min}
                max={def.max}
                value={value[id] ?? def.default}
                onChange={(event) => pick(id, Number(event.target.value))}
              />
            )}
          </label>
        );
      })}

      {conditionalIds.map((id) => {
        const cond = conditionals[id];
        return (
          <label key={id} className="flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              disabled={disabled}
              checked={(value[id] ?? cond.default) >= 0.5}
              onChange={(event) => onChange({ ...value, [id]: event.target.checked ? 1 : 0 })}
            />
            <span className="truncate text-muted-foreground">{cond.label}</span>
          </label>
        );
      })}
    </div>
  );
}
