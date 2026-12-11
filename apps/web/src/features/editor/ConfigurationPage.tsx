import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  validateTemplate,
  type Issue,
  type ValidationReport,
} from '@zenith/core-engine';

import { Button } from '../../components/ui/Button';
import { useOptimizerWorkspace } from '../optimizer/workspace/OptimizerWorkspaceProvider';

import { BlockSection } from './BlockSection';
import { particionesDe } from '@zenith/shared-types';

import { CONFIG_BLOCKS, missingRequired } from './blocks';
import { editorCopy } from './copy';
import { FormulaGraphSection } from './FormulaGraphSection';

/**
 * Ver y validar la configuracion (CFG-06)
 * =======================================
 * El motor trae `validateTemplate` desde que se porto, con sus codigos, sus
 * severidades y un `where` que apunta a la pieza culpable. Hasta ahora no lo
 * llamaba nadie. Esta pantalla es su primer consumidor.
 *
 * Dos cosas que vale la pena saber sobre lo que se muestra:
 *
 * Un aviso de monotonia NO significa que el resultado deje de ser exacto. El
 * motor analiza la formula y, cuando una estadistica no es monotona, acota por
 * intervalos en vez de usar la cota rapida. El optimo se sigue demostrando; lo
 * que cambia es cuanto tarda. Por eso sale como aviso y no como error.
 *
 * La validacion no es barata: los auto-tests ejecutan busquedas de verdad. Se
 * corre al entrar y con el boton, nunca en cada tecla.
 */

const SEVERITY_ORDER: Issue['severity'][] = ['error', 'warning', 'info'];

const SEVERITY_STYLE: Record<Issue['severity'], string> = {
  error: 'border-l-2 border-l-[oklch(0.68_0.15_25)]',
  warning: 'border-l-2 border-l-[oklch(0.80_0.11_72)]',
  info: 'border-l-2 border-l-border-strong',
};

const nf = new Intl.NumberFormat('en-US');

export function ConfigurationPage() {
  const { template, inventory, editable } = useOptimizerWorkspace();
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [checking, setChecking] = useState(false);

  /**
   * El aviso de "creado" llega en el estado de navegacion desde el formulario
   * de creacion. Se copia a estado local y se limpia el de la ruta en el acto:
   * si se quedara ahi, volver a esta pantalla desde otra seccion del workspace
   * volveria a felicitar al autor por un juego que creo hace media hora.
   */
  const location = useLocation();
  const navigate = useNavigate();
  const [justCreated] = useState(
    () => (location.state as { created?: boolean } | null)?.created === true,
  );

  useEffect(() => {
    if (!justCreated) return;
    void navigate(location.pathname, { replace: true, state: null });
    // Solo al montar: depende de la primera lectura del estado, no de la ruta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Nueve de las 54 comprobaciones del motor solo corren si se le pasa el
   * inventario, y el espacio de busqueda solo se calcula ahi. Pero hay que
   * esperar a que este leido: validar con `[]` mientras carga acusaria de
   * vacia cada ranura obligatoria.
   */
  const items = inventory.items;
  const inventoryReady =
    template !== undefined && inventory.loadedFor === template.gameId;

  const check = useCallback(() => {
    if (!template || !inventoryReady) return;
    setChecking(true);
    // Un respiro antes de bloquear el hilo: sin esto el boton nunca llega a
    // pintarse en su estado de espera.
    setTimeout(() => {
      setReport(validateTemplate(template, items ?? []));
      setChecking(false);
    }, 0);
  }, [template, inventoryReady, items]);

  useEffect(() => {
    check();
  }, [check]);

  if (!template) return null;

  const missing = missingRequired(template);

  return (
    <div className="mx-auto max-w-[920px] px-6 py-12">
      <header className="mb-10 border-b border-border pb-6">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
          {editorCopy.config.eyebrow}
        </p>
        <h1 className="mb-2 text-2xl font-extrabold tracking-[-0.03em]">
          {template.name}
        </h1>
        <p className="max-w-[60ch] text-sm text-muted-foreground">
          {editorCopy.config.lede}
        </p>

        {/*
          El boton de guardar NO esta aqui: vive fijo abajo a la derecha, en
          `SaveButton`, para que acompane en todas las secciones. Esta nota se
          queda porque es la que distingue los dos guardados, y sin ella la
          pantalla no explica por que los cambios ya estan a salvo.
        */}
        {editable ? (
          <p className="m-0 mt-3 max-w-[60ch] text-[12px] text-muted-foreground">
            {editorCopy.config.autosave}
          </p>
        ) : null}
      </header>

      {justCreated ? (
        <p
          className="mb-6 border-l-2 border-l-border-strong bg-card px-4 py-3 text-sm"
          role="status"
        >
          {editorCopy.config.created}
        </p>
      ) : null}

      {/* Lo primero: puede este juego optimizar o no. */}
      <section className="mb-10" aria-labelledby="config-state">
        <h2 id="config-state" className="sr-only">
          {editorCopy.config.stateTitle}
        </h2>
        {missing.length === 0 ? (
          <p className="border border-border bg-card px-4 py-3 text-sm">
            {editorCopy.config.ready}
          </p>
        ) : (
          <div className="border border-border-strong bg-card px-4 py-3">
            <p className="mb-2 text-sm font-semibold">
              {editorCopy.config.notReady}
            </p>
            <ul className="space-y-1">
              {missing.map((block) => (
                <li key={block.id} className="text-sm text-muted-foreground">
                  <span className="text-foreground">{block.label}</span> {'· '}
                  {block.hint}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* El informe del motor. */}
      <section className="mb-10" aria-labelledby="config-report">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-2">
          <h2
            id="config-report"
            className="font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground"
          >
            {editorCopy.config.reportTitle}
          </h2>
          <Button
            type="button"
            variant="outline"
            onClick={check}
            disabled={checking || !inventoryReady}
          >
            {checking ? editorCopy.config.checking : editorCopy.config.recheck}
          </Button>
        </div>

        {report === null ? (
          <p className="text-sm text-muted-foreground">
            {editorCopy.config.checking}
          </p>
        ) : (
          <>
            <p className="mb-4 text-[13px] text-muted-foreground">
              {items && items.length > 0
                ? editorCopy.config.withItems.replace(
                    '{n}',
                    nf.format(items.length),
                  )
                : editorCopy.config.withoutItems}
            </p>

            {/*
              Dos columnas y no cuatro: con dos cifras, `sm:grid-cols-4` dejaba
              cada una en un cuarto del ancho y un numero de once cifras
              ("15.735.668.378") se salia de su celda y se pintaba encima del
              siguiente. `tabular-nums` y `break-words` para que quepa sin
              solaparse.
            */}
            <dl className="mb-6 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
              {[
                [editorCopy.config.searchSpace, report.summary.searchSpace],
                [editorCopy.config.monotonic, report.summary.monotonicOk],
                /**
                 * Coste de particiones EN VIVO, no solo al guardar.
                 *
                 * `game-template.ts` promete que "el numero que ve el Maestro sea
                 * el que va a pagar", pero el editor no lo mostraba: el aviso de
                 * `LIMITE_PARTICIONES` solo aparecia en la validacion, y esta
                 * corre al guardar. Un Maestro podia disenar veinte conjuntos con
                 * contexto y enterarse del coste al final.
                 *
                 * Es lectura de lo que ya calcula `particionesDe`: la misma
                 * funcion que usa el validador, asi que los dos numeros no
                 * pueden divergir.
                 */
                [editorCopy.config.partitions, particionesDe(template)],
              ].map(([label, value]) => (
                <div key={String(label)} className="min-w-0">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="m-0 break-words font-mono text-lg tabular-nums">
                    {typeof value === 'number'
                      ? nf.format(value)
                      : editorCopy.config.unknown}
                  </dd>
                </div>
              ))}
            </dl>

            {report.issues.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {editorCopy.config.noIssues}
              </p>
            ) : (
              <ul className="space-y-2">
                {SEVERITY_ORDER.flatMap((severity) =>
                  report.issues
                    .filter((issue) => issue.severity === severity)
                    .map((issue, index) => (
                      <li
                        key={`${issue.code}-${issue.where ?? ''}-${index}`}
                        className={`bg-card px-4 py-3 ${SEVERITY_STYLE[severity]}`}
                      >
                        <p className="mb-1 flex flex-wrap items-baseline gap-2">
                          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                            {severity}
                          </span>
                          {issue.where ? (
                            <span className="font-mono text-[11px]">
                              {issue.where}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-sm">{issue.message}</p>
                      </li>
                    )),
                )}
              </ul>
            )}

            {report.selfTests.length > 0 ? (
              <div className="mt-6">
                <h3 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">
                  {editorCopy.config.selfTests}
                </h3>
                <ul className="space-y-1">
                  {report.selfTests.map((test) => (
                    <li key={test.name} className="flex gap-3 text-sm">
                      <span className="font-mono text-[11px]">
                        {test.passed
                          ? editorCopy.config.pass
                          : editorCopy.config.fail}
                      </span>
                      <span>{test.name}</span>
                      <span className="text-muted-foreground">
                        {test.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* Las partes, en el orden del registro. */}
      {CONFIG_BLOCKS.map((block) => (
        <BlockSection key={block.id} block={block} template={template} editable={editable} />
      ))}

      <FormulaGraphSection template={template} />
    </div>
  );
}
