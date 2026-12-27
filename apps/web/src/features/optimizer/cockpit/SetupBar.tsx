import { useEffect, useRef } from 'react';
import type { BaseProfile, Constraint, GameTemplate } from '@zenith/shared-types';
import { baseOf } from '@zenith/shared-types';
import type { TalentVar } from '@zenith/datasets';
import { Link } from 'react-router-dom';

import { IconSkills } from '../../../components/icons';
import { Button } from '../../../components/ui/Button';
import { gameCopy } from '../../game/copy';
import { characterIconUrls } from '../../../lib/images';
import { ItemGlyph } from '../../inventory/ItemGlyph';
import { overBudget } from '../skill-points';
import type { SkillPoints } from '../skill-points';
import { agruparObjetivos } from '../objective-groups';
import { ConstraintEditor } from '../ConstraintEditor';
import { objectivesFor, resolveObjective } from '../objective-list';
import { surfaceToggle } from './click-surface';

interface SetupBarProps {
  id: string;
  template: GameTemplate;
  profile: BaseProfile | undefined;
  objectiveId: string;
  onObjective: (id: string) => void;
  constraints: Constraint[];
  onConstraints: (next: Constraint[]) => void;
  skills: SkillPoints | undefined;
  resultsCount: string;
  onResultsCount: (value: string) => void;
  deadlineSeconds: string;
  onDeadlineSeconds: (value: string) => void;
  /** Hilos de busqueda. `''` = todos los del equipo. */
  threads: string;
  onThreads: (value: string) => void;
  /** Nucleos logicos disponibles, para el desplegable. */
  maxThreads: number;
  /** Armas marcadas. Vacio = todas. */
  chosenWeapons: readonly string[];
  /** Sin esto no hay juego con ranura de arma, y el indicador no se pinta. */
  onOpenWeapons?: () => void;
  running: boolean;
  canRun: boolean;
  onRun: () => void;
  onStop: () => void;
  sheetOpen: boolean;
  onToggleSheet: () => void;
  /** Abre el selector de personaje. Sin esto la barra no ofrece cambiarlo. */
  onChangeCharacter?: () => void;
  /**
   * Variables de talento del personaje, si la plantilla las declara.
   *
   * Dan la HABILIDAD de cada golpe (`TalentVar.ability`), que es por lo que se
   * agrupa el selector de objetivos. Sin ellas se agrupa con las habilidades que
   * declara la plantilla.
   */
  talentVars?: readonly TalentVar[] | null;
}

const numberInput =
  'h-7 rounded-[2px] border border-line bg-background text-end font-mono text-[11.5px] text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-60';

const select =
  'h-7 max-w-[190px] rounded-[2px] border border-line bg-background px-2 text-[12.5px] font-semibold text-foreground outline-none transition-colors focus:border-line-strong disabled:opacity-60';

/**
 * Barra de setup: personaje, objetivo, condiciones, habilidades, cantidad de
 * resultados, limite de tiempo y la accion. Es lo que reemplaza a las cinco
 * tarjetas de decision, y queda pegada arriba para que el boton nunca exija
 * scrollear.
 */
export function SetupBar({
  id,
  template,
  profile,
  objectiveId,
  onObjective,
  constraints,
  onConstraints,
  skills,
  resultsCount,
  onResultsCount,
  deadlineSeconds,
  onDeadlineSeconds,
  threads,
  onThreads,
  maxThreads,
  chosenWeapons,
  onOpenWeapons,
  running,
  canRun,
  onRun,
  onStop,
  sheetOpen,
  onToggleSheet,
  onChangeCharacter,
  talentVars,
}: SetupBarProps) {
  /**
   * La barra es sticky arriba; su altura cambia con el ancho. Se publica en una
   * variable CSS para que la fila de chips de los resultados pueda pegarse justo
   * debajo sin taparse ni dejar hueco.
   */
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--setup-bar-height', `${el.offsetHeight}px`);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  /**
   * Solo los objetivos de este personaje, mas los globales.
   *
   * Si el elegido dejo de estar disponible al cambiar de personaje, se cae al
   * primero de la lista filtrada: calcular con uno que la pantalla no muestra
   * es justo el desajuste que hay que evitar.
   */
  const objetivos = objectivesFor(template, profile?.id);
  const objective = resolveObjective(template, profile?.id, objectiveId);
  const levelKey = template.leveling?.levelKey;
  const level = levelKey && profile ? baseOf(profile)[levelKey] : undefined;
  const maxLevel = template.leveling?.max;
  const over = overBudget(skills);

  return (
    <div ref={barRef} className="sticky top-16 z-30 -mx-4 bg-background px-4 pt-1">
      {/* Atajo de raton: el teclado pliega la hoja con el boton de la barra (aria-expanded). */}
      <div
        role="presentation"
        onClick={(event) => surfaceToggle(event.target, onToggleSheet)}
        className={`flex min-h-[60px] cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 border border-line bg-surface px-3.5 py-2 transition-colors hover:bg-raised ${
          sheetOpen ? 'rounded-t-[4px] border-b-transparent' : 'rounded-[4px]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="sr-only">{gameCopy.cockpit.character}</span>
          {profile ? (
            <>
              <ItemGlyph
                name={profile.name}
                sources={template.assets ? characterIconUrls(template.assets, profile) : []}
                className="h-8 w-8 text-[10px]"
              />
              <span className="min-w-0">
                <span className="block max-w-[14ch] truncate text-[13px] font-semibold leading-tight">
                  {profile.name}
                </span>
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.06em] text-muted-foreground">
                  {level === undefined
                    ? gameCopy.cockpit.noLevel
                    : `${gameCopy.cockpit.level} ${level}${maxLevel === undefined ? '' : ` / ${maxLevel}`}`}
                </span>
              </span>
              {/*
                Cambiar de personaje desde la barra, sin tener que abrir la hoja.
                Es donde el jugador lo busca: el nombre esta aqui, el boton al
                lado.

                `stopPropagation` es obligatorio: la barra entera tiene un
                `onClick` que pliega la hoja, y sin esto el clic abriria el
                selector Y plegaria la hoja a la vez.
              */}
              {onChangeCharacter ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    event.stopPropagation();
                    onChangeCharacter();
                  }}
                  className="h-6 shrink-0 rounded-[2px] border border-line px-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
                >
                  {gameCopy.cockpit.changeCharacter}
                </button>
              ) : null}
            </>
          ) : (
            <span className="text-[12.5px] text-muted-foreground">
              {gameCopy.cockpit.noCharacter}
            </span>
          )}
        </div>

        <span className="hidden w-px self-stretch bg-line min-[861px]:block" aria-hidden="true" />

        <div className="flex flex-col gap-1">
          <span className="label-caps">{gameCopy.cockpit.target}</span>
          {objetivos.length > 1 ? (
            <select
              aria-label={gameCopy.cockpit.target}
              className={select}
              value={objective?.id ?? ''}
              disabled={running}
              onChange={(event) => onObjective(event.target.value)}
            >
              {/**
               * Agrupados por habilidad. Con los objetivos por golpe hay ~14
               * entradas por personaje, y un desplegable plano de 20 opciones no
               * se lee: hay que recorrerlo entero cada vez. Las habilidades y
               * sus nombres los declara la plantilla, no esta barra.
               */}
              {agruparObjetivos(objetivos, {
                abilities: template.talentVars?.abilities,
                talentVars,
              }).map(({ grupo, etiqueta, objetivos: delGrupo }) => (
                <optgroup key={grupo} label={etiqueta}>
                  {delGrupo.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          ) : (
            <span className="flex h-7 items-center text-[12.5px] font-semibold">
              {objective?.name ?? '—'}
            </span>
          )}
        </div>

        <div className="flex min-w-0 grow basis-[240px] flex-col gap-1">
          <span className="label-caps">{gameCopy.cockpit.constraints}</span>
          <ConstraintEditor
            template={template}
            constraints={constraints}
            onChange={onConstraints}
            addLabel={gameCopy.cockpit.addCondition}
          />
        </div>

        {skills ? (
          <div className="flex flex-col gap-1">
            <span className="label-caps">{gameCopy.cockpit.skills}</span>
            <Link
              to={`/optimizer/${id}/habilidades`}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[2px] border bg-background px-2 font-mono text-[11px] transition-colors hover:border-line-strong ${
                over ? 'border-[oklch(0.6_0.19_25)]' : 'border-line'
              }`}
              title={
                over
                  ? gameCopy.cockpit.pointsOverBudget(over.spent, over.budget)
                  : gameCopy.cockpit.skillsPoints
              }
            >
              <IconSkills className="h-3 w-3 text-muted-foreground" />
              <span className="text-[9.5px] uppercase tracking-[0.05em] text-muted-foreground">
                {gameCopy.cockpit.skillsPoints}
              </span>
              <span
                className={`tabular-nums ${over ? 'text-[oklch(0.78_0.16_25)]' : ''}`}
              >
                <b className="font-semibold">{skills.spent}</b>
                {skills.budget === undefined ? null : (
                  <span className={over ? undefined : 'text-muted-foreground'}>
                    /{skills.budget}
                  </span>
                )}
              </span>
            </Link>
          </div>
        ) : null}

        <span className="hidden w-px self-stretch bg-line min-[861px]:block" aria-hidden="true" />

        {/*
          Indicador de armas, no un control: el selector vive en la hoja, donde
          caben las cuarenta. Aqui solo se ve si la busqueda esta limitada y
          cuantas armas entran, que es lo que hay que saber antes de lanzarla.
        */}
        {onOpenWeapons ? (
          <div className="flex flex-col gap-1">
            <span className="label-caps">{gameCopy.cockpit.weapons.title}</span>
            <button
              type="button"
              onClick={onOpenWeapons}
              disabled={running}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[2px] border bg-background px-2 font-mono text-[11px] transition-colors hover:border-line-strong disabled:opacity-60 ${
                chosenWeapons.length > 0 ? 'border-line-strong' : 'border-line'
              }`}
            >
              <span className="tabular-nums">
                {chosenWeapons.length === 0
                  ? gameCopy.cockpit.weapons.allShort
                  : gameCopy.cockpit.weapons.chosenShort.replace('{n}', String(chosenWeapons.length))}
              </span>
            </button>
          </div>
        ) : null}

        <div className="flex flex-col gap-1">
          <span className="label-caps">{gameCopy.cockpit.resultsCount}</span>
          <span
              data-no-toggle
              className="flex h-7 items-center gap-1 rounded-[2px] border border-line bg-background px-1.5"
            >
            <input
              type="text"
              inputMode="numeric"
              aria-label={gameCopy.cockpit.resultsCount}
              className={`${numberInput} w-7 border-0 bg-transparent`}
              value={resultsCount}
              disabled={running}
              onChange={(event) => {
                const next = event.target.value;
                if (/^\d*$/.test(next)) onResultsCount(next);
              }}
            />
            <span className="font-mono text-[10.5px] text-muted-foreground">
              {gameCopy.cockpit.resultsUnit}
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="label-caps">{gameCopy.cockpit.timeLimit}</span>
          <span className="flex items-center gap-1.5">
            <span
              data-no-toggle
              className="flex h-7 items-center gap-1 rounded-[2px] border border-line bg-background px-1.5"
            >
              <input
                type="text"
                inputMode="numeric"
                aria-label={gameCopy.cockpit.timeLimit}
                className={`${numberInput} w-6 border-0 bg-transparent`}
                value={deadlineSeconds}
                disabled={running}
                onChange={(event) => {
                  const next = event.target.value;
                  if (/^\d*$/.test(next)) onDeadlineSeconds(next);
                }}
              />
              <span className="font-mono text-[10.5px] text-muted-foreground">
                {gameCopy.cockpit.timeUnit === 'seconds' ? 's' : gameCopy.cockpit.timeUnit}
              </span>
            </span>
            <span className="hidden text-[9.5px] text-muted-foreground min-[1301px]:inline">
              {gameCopy.cockpit.noLimit}
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="label-caps">{gameCopy.cockpit.threads}</span>
          <select
            aria-label={gameCopy.cockpit.threads}
            className={select}
            value={threads}
            disabled={running}
            onChange={(event) => onThreads(event.target.value)}
          >
            {/* Todos por defecto: el cuello es el usuario esperando. */}
            <option value="">{gameCopy.cockpit.threadsAll.replace('{n}', String(maxThreads))}</option>
            {Array.from({ length: maxThreads }, (_, i) => i + 1).map((n) => (
              <option key={n} value={String(n)}>
                {String(n)}
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Link
            to={`/optimizer/${id}`}
            aria-label={gameCopy.cockpit.howItWorks}
            title={gameCopy.cockpit.howItWorks}
            className="grid h-8 w-8 place-items-center rounded-[2px] border border-line font-mono text-[12px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
          >
            ?
          </Link>

          {running ? (
            <Button variant="outline" size="sm" onClick={onStop}>
              {gameCopy.cockpit.stop}
            </Button>
          ) : (
            <Button size="sm" onClick={onRun} disabled={!canRun}>
              {gameCopy.cockpit.run}
            </Button>
          )}

          <button
            type="button"
            onClick={onToggleSheet}
            aria-expanded={sheetOpen}
            aria-controls="setup-sheet"
            aria-label={sheetOpen ? gameCopy.cockpit.hideSetup : gameCopy.cockpit.showSetup}
            className="grid h-8 w-8 place-items-center rounded-[2px] border border-line text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
              className={`transition-transform duration-200 ${sheetOpen ? 'rotate-180' : ''}`}
            >
              <path d="M5 8l5 5 5-5" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
