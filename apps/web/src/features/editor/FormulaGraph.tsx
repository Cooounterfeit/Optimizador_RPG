import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  Background,
  BaseEdge,
  Controls,
  Handle,
  Position,
  ReactFlow,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { OBJ, buildGraph, evalGraph } from '@zenith/core-engine';
import type { GraphNode, NodeKind } from '@zenith/core-engine';
import type { GameTemplate, ObjectiveDef, SkillSelection } from '@zenith/shared-types';

import { formulaGraphCopy as copy } from './formula-graph-copy';

/**
 * Grafo de dependencias de una formula (CFG-04)
 * =============================================
 * Un bloque de quince formulas encadenadas es correcto y es ilegible. Para
 * entender de donde sale el dano hay que leer `dps`, encontrar `totalAtk`,
 * subir a buscarlo... La informacion esta toda ahi, pero la RELACION entre las
 * piezas —que es lo que se viene a entender— hay que reconstruirla en la cabeza.
 *
 * El grafo lo dibuja `buildGraph` de `@zenith/core-engine`, que reutiliza el
 * mismo analizador y el mismo `explainBuild` que el motor. Si el dibujo dijera
 * algo distinto de lo que calcula el optimizador seria un grafo que miente, y
 * eso es peor que no tenerlo. Este componente NO evalua nada por su cuenta: los
 * valores salen de `evalGraph`, que delega en el motor.
 *
 * Accesibilidad: un lienzo de nodos es, por defecto, invisible para un lector de
 * pantalla y para quien no usa raton. Aqui no se acepta esa perdida. Cada nodo
 * es enfocable con Tab, con `aria-label` que dice su tipo, su nombre, su valor y
 * de que depende. Enter o Espacio lo seleccionan igual que el clic. El color
 * nunca es el unico portador del significado: cada tipo lleva ademas su etiqueta
 * escrita.
 */

const NODE_W = 210;
const NODE_H = 66;
const GAP_X = 82;
const GAP_Y = 16;

/**
 * A partir de cuantas entradas simples se agrupa un nodo.
 *
 * Un bono de dano generico de un juego con muchos elementos suma veintiuna
 * variables. Dibujadas una a una aplastan el resto del grafo: veintiun nodos en
 * una columna obligan a alejar tanto el lienzo que ya no se lee nada, y lo que
 * se pierde es justamente la estructura que se venia a ver. Agrupar no es
 * esconder: el paquete dice cuantas son, y se abre de un clic.
 */
const BUNDLE_THRESHOLD = 6;

const KIND_LABEL: Record<NodeKind, string> = {
  objective: copy.kinds.objective,
  derived: copy.kinds.derived,
  stat: copy.kinds.stat,
  base: copy.kinds.base,
  unknown: copy.kinds.unknown,
};

/** Borde izquierdo por tipo. El color acompaña, no informa por si solo. */
const KIND_BORDER: Record<NodeKind, string> = {
  stat: 'border-l-foreground',
  base: 'border-l-amber-400',
  derived: 'border-l-sky-400',
  objective: 'border-l-emerald-400',
  unknown: 'border-l-red-500',
};

const fmt = (v: number, decimals = 2): string => {
  if (!Number.isFinite(v)) return '—';
  const rounded = Number(v.toFixed(decimals));
  return rounded.toLocaleString('en-US', { maximumFractionDigits: decimals });
};

interface Bundle {
  id: string;
  dest: string;
  members: GraphNode[];
}

interface NodeData extends Record<string, unknown> {
  n: GraphNode;
  value?: number;
  dimmed: boolean;
  highlighted: boolean;
  bundle?: { count: number; open: boolean };
  onPick: (id: string) => void;
}

function FormulaNode({ data }: NodeProps) {
  const { n, value, dimmed, highlighted, bundle, onPick } = data as unknown as NodeData;
  /**
   * Un nodo hoja sin valor que uno cuyo valor es `NaN` se ven igual, y ninguna
   * de las dos cosas se puede mostrar. `shown` deja el valor en `undefined` en
   * ambos casos, y estrecha el tipo para no tener que afirmar nada al formatear.
   */
  const shown = value !== undefined && Number.isFinite(value) ? value : undefined;

  const aria = bundle
    ? copy.bundleAria(bundle.count, bundle.open, n.label)
    : copy.nodeAria(KIND_LABEL[n.kind], n.label) +
      (shown !== undefined ? copy.nodeValue(fmt(shown), n.unit ?? '') : '') +
      (n.deps.length ? copy.nodeDeps(n.deps.length) : copy.nodeLeaf) +
      (n.formula ? copy.nodeFormula(n.formula) : '');

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={aria}
      aria-expanded={bundle ? bundle.open : undefined}
      title={bundle ? n.label : (n.formula ?? n.label)}
      onClick={() => onPick(n.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPick(n.id);
        }
      }}
      className={[
        'box-border h-[66px] w-[210px] cursor-pointer overflow-hidden rounded-[9px]',
        'border border-line-strong border-l-[3px] bg-raised px-[11px] py-[7px]',
        'transition hover:-translate-y-px hover:border-l-foreground',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
        bundle ? 'border-dashed border-l-muted-foreground' : KIND_BORDER[n.kind],
        dimmed ? 'opacity-20' : '',
        highlighted ? 'border-l-foreground ring-2 ring-foreground/25' : '',
      ].join(' ')}
    >
      {(n.deps.length > 0 || bundle) && <Handle type="target" position={Position.Left} />}
      <div className="text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">
        {bundle ? copy.bundleCount(bundle.count) : KIND_LABEL[n.kind]}
      </div>
      <div className="truncate text-[13px] font-semibold text-foreground">
        {bundle ? (bundle.open ? copy.bundleCollapse : copy.bundleExpand) : n.label}
      </div>
      {bundle ? (
        <div className="line-clamp-1 text-[10.5px] leading-tight text-muted-foreground">{n.label}</div>
      ) : (
        shown !== undefined && (
          <div className="font-mono text-xs text-sky-300">
            {fmt(shown)}
            {n.unit ?? ''}
          </div>
        )
      )}
      {(n.users.length > 0 || bundle) && <Handle type="source" position={Position.Right} />}
    </div>
  );
}

/** Arista propia: la de serie no permite atenuar las que no vienen al caso. */
function FormulaEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 10,
  });
  const active = (data as { active?: boolean } | undefined)?.active;
  return (
    <BaseEdge
      path={path}
      style={{
        stroke: active ? 'var(--color-foreground)' : 'var(--color-line-strong)',
        strokeWidth: active ? 1.9 : 1.2,
        opacity: active === false ? 0.2 : 1,
      }}
    />
  );
}

const NODE_TYPES = { f: FormulaNode };
const EDGE_TYPES = { f: FormulaEdge };

export interface FormulaGraphProps {
  template: GameTemplate;
  objective: ObjectiveDef;
  /** Final stats of the best build, when a search has already run. */
  finalStats?: Record<string, number>;
  profileId: string;
  /** Skills the build was calculated with, for the `skill_*` nodes. */
  skills?: SkillSelection;
  /**
   * Context the build was resolved with. Omitted, the graph would explain the
   * number using the DEFAULT values while the search used others — the exact
   * kind of diagram that contradicts the engine.
   */
  context?: Record<string, number>;
}

export function FormulaGraph({
  template,
  objective,
  finalStats,
  profileId,
  skills,
  context,
}: FormulaGraphProps) {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => setSelected(null), [objective.id, finalStats]);

  const graph = useMemo(() => buildGraph(template, objective), [template, objective]);

  const values = useMemo(
    () => (finalStats ? evalGraph(template, objective, finalStats, profileId, skills, context) : null),
    [template, objective, finalStats, profileId, skills, context],
  );

  /**
   * Selecting a node marks its WHOLE LINEAGE: everything that feeds it and
   * everything it ends up affecting. Marking only the immediate neighbours
   * would answer "who touches it", when the question that brings someone to a
   * graph like this is "where does this come from" and "what does it affect if
   * I change it".
   */
  const lineage = useMemo(() => {
    if (!selected) return null;
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const marked = new Set<string>([selected]);
    const up = (id: string) => {
      for (const d of byId.get(id)?.deps ?? [])
        if (!marked.has(d)) {
          marked.add(d);
          up(d);
        }
    };
    const down = (id: string) => {
      for (const u of byId.get(id)?.users ?? [])
        if (!marked.has(u)) {
          marked.add(u);
          down(u);
        }
    };
    up(selected);
    down(selected);
    return marked;
  }, [selected, graph]);

  const [open, setOpen] = useState<Set<string>>(new Set());
  useEffect(() => setOpen(new Set()), [objective.id]);

  /**
   * Which bundles exist and which are open.
   *
   * Only SIMPLE inputs (the ones nothing feeds) are grouped: an intermediate is
   * never hidden, because it is precisely the structure the diagram exists to
   * show.
   */
  const bundles = useMemo<Bundle[]>(() => {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const out: Bundle[] = [];
    for (const n of graph.nodes) {
      const leaves = n.deps
        .map((d) => byId.get(d))
        .filter((d): d is GraphNode => !!d && d.deps.length === 0 && d.users.length === 1);
      if (leaves.length >= BUNDLE_THRESHOLD) out.push({ id: `pkg:${n.id}`, dest: n.id, members: leaves });
    }
    return out;
  }, [graph]);

  const onPick = useCallback((id: string) => {
    if (id.startsWith('pkg:')) {
      setOpen((s) => {
        const next = new Set(s);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    setSelected((s) => (s === id ? null : id));
  }, []);

  const { nodes, edges, height } = useMemo(() => {
    const hidden = new Map<string, Bundle>();
    for (const b of bundles) {
      if (open.has(b.id)) continue;
      for (const m of b.members) hidden.set(m.id, b);
    }
    const visible = graph.nodes.filter((n) => !hidden.has(n.id));

    // Layered layout: within each column, stable order by label so two renders
    // of the same graph draw identically.
    const byLayer = new Map<
      number,
      { id: string; label: string; layer: number; n: GraphNode; bundle?: Bundle }[]
    >();
    const push = (
      layer: number,
      x: { id: string; label: string; layer: number; n: GraphNode; bundle?: Bundle },
    ) => byLayer.set(layer, [...(byLayer.get(layer) ?? []), x]);

    for (const n of visible) push(n.layer, { id: n.id, label: n.label, layer: n.layer, n });
    for (const b of bundles) {
      if (open.has(b.id)) continue;
      const layer = Math.max(0, (graph.nodes.find((n) => n.id === b.dest)?.layer ?? 1) - 1);
      const summary: GraphNode = {
        id: b.id,
        kind: 'stat',
        layer,
        label:
          b.members.slice(0, 4).map((m) => m.label).join(', ') +
          (b.members.length > 4 ? ` +${b.members.length - 4}` : ''),
        deps: [],
        users: [b.dest],
      };
      push(layer, { id: b.id, label: 'zzz', layer, n: summary, bundle: b });
    }
    for (const arr of byLayer.values()) arr.sort((a, b) => a.label.localeCompare(b.label));

    const maxHeight = Math.max(1, ...[...byLayer.values()].map((a) => a.length)) * (NODE_H + GAP_Y);

    const outNodes: Node[] = [];
    for (const [layer, arr] of byLayer) {
      const h = arr.length * (NODE_H + GAP_Y);
      arr.forEach((x, i) => {
        outNodes.push({
          id: x.id,
          type: 'f',
          position: { x: layer * (NODE_W + GAP_X), y: (maxHeight - h) / 2 + i * (NODE_H + GAP_Y) },
          data: {
            n: x.n,
            value: x.bundle ? undefined : values?.get(x.id === OBJ(objective.id) ? objective.id : x.id),
            dimmed: !!lineage && !x.bundle && !lineage.has(x.id),
            highlighted: x.id === selected,
            bundle: x.bundle ? { count: x.bundle.members.length, open: false } : undefined,
            onPick,
          } satisfies NodeData,
          draggable: true,
          selectable: false,
          width: NODE_W,
          height: NODE_H,
        });
      });
    }

    const visibleIds = new Set(outNodes.map((n) => n.id));
    const outEdges: Edge[] = [];
    for (const e of graph.edges) {
      const b = hidden.get(e.from);
      const from = b ? b.id : e.from;
      if (!visibleIds.has(from) || !visibleIds.has(e.to)) continue;
      const id = `${from}->${e.to}`;
      if (outEdges.some((x) => x.id === id)) continue;
      outEdges.push({
        id,
        source: from,
        target: e.to,
        type: 'f',
        data: { active: lineage ? lineage.has(e.from) && lineage.has(e.to) : undefined },
      });
    }
    return { nodes: outNodes, edges: outEdges, height: maxHeight };
  }, [graph, values, lineage, selected, onPick, bundles, open]);

  const focused = selected ? graph.nodes.find((n) => n.id === selected) : null;
  const labelOf = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;

  if (graph.nodes.length <= 1) {
    return <p className="text-[13px] text-muted-foreground">{copy.empty}</p>;
  }

  return (
    <div>
      <div
        className="mb-2.5 overflow-hidden rounded-[10px] border border-line bg-background"
        style={{ height: Math.min(700, Math.max(320, height + 40)) }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          minZoom={0.25}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
          onPaneClick={() => setSelected(null)}
          aria-label={copy.graphAria(objective.name, graph.nodes.length, graph.layers)}
        >
          <Background gap={22} size={1} color="var(--color-line)" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      <div className="mb-1 flex flex-wrap items-center gap-1.5">
        {(['stat', 'base', 'derived', 'objective'] as NodeKind[]).map((k) => (
          <span
            key={k}
            className={`rounded-md border border-line-strong border-l-[3px] px-2 py-0.5 text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground ${KIND_BORDER[k]}`}
          >
            {KIND_LABEL[k]}
          </span>
        ))}
        {bundles.length > 0 && (
          <span className="rounded-md border border-dashed border-line-strong border-l-[3px] border-l-muted-foreground px-2 py-0.5 text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground">
            {copy.bundle}
          </span>
        )}
        <div className="flex-1" />
        {focused ? (
          <button
            type="button"
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => setSelected(null)}
          >
            {copy.clearFocus(focused.label)}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">{copy.hint}</span>
        )}
      </div>

      {focused && (
        <div className="mt-2.5 rounded-[9px] border border-line bg-raised px-3.5 py-3 text-[13px]">
          <b className="text-foreground">{focused.label}</b>{' '}
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground">
            {KIND_LABEL[focused.kind]}
          </span>
          {(() => {
            const v = values?.get(focused.id === OBJ(objective.id) ? objective.id : focused.id);
            return (
              v !== undefined && (
                <>
                  {' '}
                  · {copy.worthInBest}{' '}
                  <b className="font-mono text-sky-300">
                    {fmt(v)}
                    {focused.unit ?? ''}
                  </b>{' '}
                  {copy.inBestBuild}
                </>
              )
            );
          })()}
          {focused.formula && (
            <pre className="mt-2 overflow-x-auto rounded border border-line bg-background px-3 py-2 font-mono text-xs text-foreground">
              {focused.id} = {focused.formula}
            </pre>
          )}
          <div className="mt-2 text-xs text-muted-foreground">
            {focused.deps.length > 0 ? (
              <>
                {copy.depsFrom} {focused.deps.map(labelOf).join(', ')}.
              </>
            ) : (
              <>{copy.leafHint}</>
            )}
            {focused.users.length > 0 && (
              <>
                {' '}
                {copy.feeds} {focused.users.map(labelOf).join(', ')}.
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
