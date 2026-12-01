export const formulaGraphCopy = {
  graphAria: (name: string, nodes: number, layers: number) =>
    `Graph of the formula ${name}: ${nodes} nodes in ${layers} levels.`,
  kinds: {
    stat: 'stat',
    base: 'character',
    derived: 'intermediate',
    objective: 'objective',
    unknown: 'undeclared',
  },
  bundle: 'expandable group',
  bundleCount: (n: number) => `${n} inputs`,
  bundleExpand: 'expand',
  bundleCollapse: 'group again',
  bundleAria: (n: number, open: boolean, label: string) =>
    `Group of ${n} simple inputs. ${open ? 'Expanded' : 'Collapsed'}. ` +
    `Press to ${open ? 'collapse' : 'expand'} them. They are: ${label}.`,
  nodeAria: (kind: string, label: string) => `${kind}: ${label}.`,
  nodeValue: (v: string, unit: string) => ` Value ${v}${unit}.`,
  nodeDeps: (n: number) => ` Depends on ${n} input(s).`,
  nodeLeaf: ' Nothing feeds it: it is an input value.',
  nodeFormula: (f: string) => ` Formula: ${f}`,
  clearFocus: (label: string) => `clear the focus on “${label}”`,
  hint: 'Press a node to follow its whole trail, from the piece to the result.',
  worthInBest: 'worth',
  inBestBuild: 'in the best build',
  depsFrom: 'Fed by:',
  leafHint: 'It is an input value: it comes from the pieces or the character.',
  feeds: 'Feeds:',
  empty: 'This formula has no nodes to draw yet.',
} as const;
