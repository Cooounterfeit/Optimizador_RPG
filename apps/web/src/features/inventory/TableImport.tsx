import { useMemo, useState } from 'react';

import { buildItems, guessRoles, parseTable, type ColumnRole } from '@zenith/inventory';
import type { GameTemplate, Item } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { fieldClass, labelClass } from '../../components/ui/form';

import { inventoryCopy } from './copy';

/**
 * Importar piezas pegando una tabla (IMP-05)
 * ===========================================
 * La via de entrada de cualquier juego sin export estandar: se pega la tabla de
 * una wiki o de una planilla y se mapea cada columna.
 *
 * Lo que hace usable esto no es el parser, es la PREVIEW. Pegar una tabla y
 * descubrir despues que la columna "Attack" se perdio cuesta mas que revisar
 * veinte filas antes de confirmar. Por eso se ensena lo mismo que en GOOD: que
 * se reconocio, cuantas filas entran y cuales se descartan.
 *
 * El mapeo es editable. La heuristica acierta casi siempre, pero "casi" con 50
 * filas no basta: si el autor ve que una columna quedo mal, la cambia aqui en
 * vez de reescribir la tabla en la wiki.
 */

const ROLE_LABELS: Record<ColumnRole['kind'], string> = {
  ignore: inventoryCopy.tableImport.roleIgnore,
  name: inventoryCopy.tableImport.roleName,
  slot: inventoryCopy.tableImport.roleSlot,
  set: inventoryCopy.tableImport.roleSet,
  rarity: inventoryCopy.tableImport.roleRarity,
  level: inventoryCopy.tableImport.roleLevel,
  stat: inventoryCopy.tableImport.roleStat,
};

interface TableImportProps {
  template: GameTemplate;
  /** Se llama con las piezas ya construidas; el panel decide como guardarlas. */
  onReady: (items: Item[], problems: string[]) => void;
}

export function TableImport({ template, onReady }: TableImportProps) {
  const [text, setText] = useState('');
  const [overrides, setOverrides] = useState<Record<number, ColumnRole>>({});
  const [touched, setTouched] = useState(false);

  const table = useMemo(() => parseTable(text), [text]);

  const roles = useMemo<ColumnRole[]>(() => {
    if (!table) return [];
    const guessed = guessRoles(table.headers, template);
    return guessed.map((role, index) => overrides[index] ?? role);
  }, [table, template, overrides]);

  const report = useMemo(() => {
    if (!table) return null;
    return buildItems(table, roles, template);
  }, [table, roles, template]);

  /** Las estadisticas que el autor puede asignar a una columna. */
  const statOptions = template.stats.map((stat) => ({ id: stat.id, name: stat.name }));

  const setRole = (index: number, role: ColumnRole) => {
    setOverrides((current) => ({ ...current, [index]: role }));
    setTouched(true);
  };

  if (!table) {
    return (
      <section className="rounded-[6px] border border-line-strong px-6 py-8">
        <p className="label-caps">{inventoryCopy.tableImport.eyebrow}</p>
        <h2 className="mt-2 text-md font-bold">{inventoryCopy.tableImport.title}</h2>
        <p className="mt-2 max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">
          {inventoryCopy.tableImport.body}
        </p>
        <label className={`${labelClass} mt-4`} htmlFor="table-text">
          {inventoryCopy.tableImport.label}
        </label>
        <textarea
          id="table-text"
          className="h-[180px] w-full resize-y rounded-[2px] border border-line bg-surface px-3 py-2 font-mono text-[12px] text-foreground outline-none focus:border-line-strong"
          placeholder={'Name\tSlot\tAttack\nSword\tweapon\t10'}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="mt-2 text-[12px] text-muted-foreground">{inventoryCopy.tableImport.hint}</p>
      </section>
    );
  }

  return (
    <section className="rounded-[6px] border border-line-strong">
      <div className="px-6 py-4">
        <p className="label-caps">{inventoryCopy.tableImport.eyebrow}</p>
        <h2 className="mt-2 text-md font-bold">{inventoryCopy.tableImport.title}</h2>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {inventoryCopy.tableImport.detected
            .replace('{columns}', String(table.headers.length))
            .replace('{rows}', String(table.rows.length))
            .replace('{delimiter}', table.delimiter === '\t' ? 'tab' : table.delimiter)}
        </p>
      </div>

      <div className="border-t border-line px-6 py-4">
        <p className={labelClass}>{inventoryCopy.tableImport.mapping}</p>
        <div className="mt-2 grid gap-2">
          {table.headers.map((header, index) => {
            const role = roles[index] ?? { kind: 'ignore' as const };
            return (
              <div key={`${header}-${index}`} className="flex flex-wrap items-center gap-2">
                <span className="min-w-[140px] font-mono text-[12px]">{header}</span>
                <select
                  aria-label={`${inventoryCopy.tableImport.mapping}: ${header}`}
                  className={`${fieldClass} w-auto min-w-[150px]`}
                  value={role.kind === 'stat' ? `stat:${role.statId}` : role.kind}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value.startsWith('stat:')) {
                      setRole(index, { kind: 'stat', statId: value.slice(5) });
                    } else if (value === 'ignore') {
                      setRole(index, { kind: 'ignore' });
                    } else {
                      setRole(index, { kind: value as Exclude<ColumnRole['kind'], 'stat'> } as ColumnRole);
                    }
                  }}
                >
                  {(['ignore', 'name', 'slot', 'set', 'rarity', 'level'] as const).map((kind) => (
                    <option key={kind} value={kind}>
                      {ROLE_LABELS[kind]}
                    </option>
                  ))}
                  {statOptions.map((stat) => (
                    <option key={stat.id} value={`stat:${stat.id}`}>
                      {inventoryCopy.tableImport.roleStat}: {stat.name}
                    </option>
                  ))}
                </select>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {table.rows[0]?.[index] ?? ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {report ? (
        <div className="border-t border-line px-6 py-4">
          <dl className="grid gap-2 text-[12.5px] sm:grid-cols-3">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{inventoryCopy.tableImport.willImport}</dt>
              <dd className="font-mono tabular-nums">{report.items.length}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{inventoryCopy.tableImport.skipped}</dt>
              <dd className="font-mono tabular-nums">{report.skipped}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{inventoryCopy.tableImport.statColumns}</dt>
              <dd className="font-mono tabular-nums">
                {roles.filter((role) => role.kind === 'stat').length}
              </dd>
            </div>
          </dl>

          {report.problems.length > 0 ? (
            <ul className="mt-3 space-y-1">
              {report.problems.map((problem) => (
                <li
                  key={problem}
                  className="border-l-2 border-l-[oklch(0.80_0.11_72)] pl-3 text-[12.5px] text-muted-foreground"
                >
                  {problem}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={report.items.length === 0}
              onClick={() => onReady(report.items, report.problems)}
            >
              {inventoryCopy.tableImport.import.replace('{n}', String(report.items.length))}
            </Button>
            {touched ? (
              <button
                type="button"
                className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
                onClick={() => {
                  setOverrides({});
                  setTouched(false);
                }}
              >
                {inventoryCopy.tableImport.resetMapping}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
