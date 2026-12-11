import { useEffect, useMemo, useState } from 'react';

import { baseOf, type BaseProfile, type GameTemplate } from '@zenith/shared-types';

import { characterIconUrls, characterRarityOf } from '../../lib/images';
import { gameCopy } from '../game/copy';
import { ItemGlyph } from '../inventory/ItemGlyph';
import { formatStat } from './stat-format';
import { useSetLevel } from './useSetLevel';

interface CharacterPanelProps {
  template: GameTemplate;
  profile: BaseProfile;
  onSaveBase?: (base: Record<string, number>) => Promise<void> | void;
  /** Abre el selector de personaje. Sin esto la tarjeta no muestra el boton. */
  onChangeCharacter?: () => void;
}

/**
 * Bloque de personaje: retrato, nombre, nivel y base en el mismo sitio. El nivel
 * es un input porque la escala puede ser larga y elegir de una lista es lento;
 * se confirma al salir del campo o con Enter, nunca en cada tecla (guardaria un
 * nivel intermedio por cada digito).
 *
 * No dibuja tarjeta propia: vive dentro de la hoja de setup, que pone los
 * titulos (`Character` / `Base stats`) y el marco.
 */
export function CharacterPanel({
  template,
  profile,
  onSaveBase,
  onChangeCharacter,
}: CharacterPanelProps) {
  const { current: level, levels, canSet, pointsMode, saving, error, setLevel } = useSetLevel({
    template,
    profile,
    onSave: onSaveBase ?? (() => undefined),
  });
  const [saved, setSaved] = useState<number | null>(null);

  const min = levels[0];
  const max = levels[levels.length - 1];
  const levelText = level === null ? '' : String(level);
  const [draft, setDraft] = useState(levelText);

  useEffect(() => {
    setDraft(levelText);
  }, [levelText]);

  const commitLevel = () => {
    if (!canSet || min === undefined || max === undefined) return;
    const parsed = Number.parseInt(draft, 10);
    if (!Number.isFinite(parsed)) {
      setDraft(levelText);
      return;
    }
    const next = Math.min(Math.max(parsed, min), max);
    setDraft(String(next));
    if (next === level) return;
    void setLevel(next).then((ok) => {
      if (ok) setSaved(next);
      else setDraft(levelText);
    });
  };

  /**
   * Los stats base del perfil, ya como objeto.
   *
   * `base` es opcional: la plantilla publicada no lo lleva y lo pone la
   * hidratacion. Sin esto, cada `profile.base[...]` de abajo necesitaria su
   * propio `?? {}` y bastaria olvidar uno para tener un `undefined` en pantalla.
   */
  const base = useMemo(() => baseOf(profile), [profile]);

  const rows = useMemo(
    () =>
      template.stats
        .filter((stat) => typeof base[stat.id] === 'number')
        .map((stat) => ({ stat, value: base[stat.id] ?? 0 })),
    [base, template.stats],
  );

  /**
   * Constelacion / nivel de talento, si el juego los declara como claves base.
   *
   * Se editan aqui y no en una pantalla aparte porque son numeros del personaje,
   * igual que su nivel: el motor ya los expone como `base_<clave>` y las
   * formulas los usan. Antes solo se podian importar del GOOD, asi que un
   * personaje sin archivo no podia tener constelacion.
   */
  const ajustes = useMemo(() => {
    const out: { key: string; label: string; max: number; value: number }[] = [];
    const declara = (key: string) => typeof base[key] === 'number';
    if (declara('constellation')) {
      out.push({
        key: 'constellation',
        label: gameCopy.cockpit.constellation,
        max: 6,
        value: base.constellation,
      });
    }
    for (const [key, label] of [
      ['talent_auto', gameCopy.cockpit.talentAuto],
      ['talent_skill', gameCopy.cockpit.talentSkill],
      ['talent_burst', gameCopy.cockpit.talentBurst],
    ] as const) {
      if (declara(key)) out.push({ key, label, max: 15, value: base[key] });
    }
    return out;
  }, [profile.base]);

  const levelMessage = pointsMode
    ? gameCopy.cockpit.levelPointsMode
    : !canSet
      ? gameCopy.cockpit.levelsUnavailable
      : null;

  return (
    <div>
      <div
        role="group"
        aria-label={profile.name}
        className="flex items-center gap-3.5 rounded-[2px] border border-line bg-background p-3"
      >
        <ItemGlyph
          name={profile.name}
          rarity={template.assets ? characterRarityOf(template.assets, profile) : undefined}
          sources={template.assets ? characterIconUrls(template.assets, profile) : []}
          className="h-16 w-16 text-[13px]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="m-0 min-w-0 truncate text-[17px] font-semibold leading-tight">
              {profile.name}
            </p>
            {/*
              El selector de personaje es un BOTON, no un enlace de texto.

              Antes media 18 px de alto y pesaba lo mismo que la etiqueta "Lv.":
              el jugador no lo encontraba y creia que no se podia cambiar de
              personaje. Va arriba, junto al nombre, que es donde se busca.
            */}
            {onChangeCharacter ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onChangeCharacter}
                className="h-7 shrink-0 rounded-[2px] border border-line bg-surface px-2.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-line-strong hover:bg-raised"
              >
                {gameCopy.cockpit.changeCharacter}
              </button>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <label htmlFor="character-level" className="sr-only">
              {gameCopy.cockpit.characterLevel}
            </label>
            <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
              Lv.
              <input
                id="character-level"
                type="text"
                inputMode="numeric"
                className="h-6 w-14 rounded-[2px] border border-line bg-surface px-1.5 text-end font-mono text-[12px] text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-50"
                value={draft}
                disabled={!canSet || saving || !onSaveBase}
                onChange={(event) => {
                  const next = event.target.value;
                  if (/^\d*$/.test(next)) setDraft(next);
                }}
                onBlur={commitLevel}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                  if (event.key === 'Escape') {
                    setDraft(levelText);
                    event.currentTarget.blur();
                  }
                }}
              />
              {canSet && max !== undefined ? <span className="text-[12px]">/ {max}</span> : null}
            </span>
          </div>
        </div>
      </div>

      {ajustes.length > 0 && onSaveBase ? (
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
          {ajustes.map((ajuste) => (
            <label key={ajuste.key} className="grid grid-cols-[1fr_auto] items-center gap-2">
              <span className="truncate text-[11.5px] text-muted-foreground">{ajuste.label}</span>
              <select
                aria-label={ajuste.label}
                className="h-6 rounded-[2px] border border-line bg-surface px-1 text-end font-mono text-[11.5px] text-foreground outline-none focus:border-line-strong disabled:opacity-50"
                value={ajuste.value}
                disabled={saving}
                onChange={(event) =>
                  void onSaveBase({
                    ...profile.base,
                    [ajuste.key]: Number(event.target.value),
                  })
                }
              >
                {Array.from({ length: ajuste.max + 1 }, (_, i) => i).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      ) : null}

      {levelMessage ? (
        <p role="status" className="mt-2 text-[11px] text-muted-foreground">
          {levelMessage}
        </p>
      ) : null}
      {saved !== null && !levelMessage ? (
        <p role="status" className="mt-2 text-[11px] text-[oklch(0.72_0.14_150)]">
          {gameCopy.cockpit.levelSet(saved)}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-[11px] text-[oklch(0.78_0.16_25)]">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-3 rounded-[2px] border border-dashed border-line-strong px-3 py-2 text-[12px] text-muted-foreground">
          {gameCopy.cockpit.noStats}
        </p>
      ) : (
        <dl className="mt-3.5 grid grid-cols-2 gap-x-6 gap-y-2">
          {rows.map(({ stat, value }) => (
            <div key={stat.id} className="grid grid-cols-[1fr_auto] items-baseline gap-2">
              <dt className="m-0 truncate text-[11.5px] text-muted-foreground">{stat.name}</dt>
              <dd className="m-0 font-mono text-[12px] tabular-nums">
                {formatStat(value, stat)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
