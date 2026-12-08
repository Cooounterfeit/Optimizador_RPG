export {
  solve,
  solveBruteForceTop,
  explainBuild,
  topoSortDerived,
  findMonotonicViolation,
  SKILL_SLOT,
} from './lib/optimizer.js';
export type { SolveHooks } from './lib/optimizer.js';
export { solveParallel } from './lib/parallel.js';
export type { ParallelOptions, ParallelResult } from './lib/parallel.js';

export { validateTemplate } from './lib/validate.js';
export type { Issue, Severity, SelfTestResult, ValidationReport } from './lib/validate.js';

export { evaluar, scorer, conBase, conDelta } from './lib/evaluar.js';
export type { Evaluacion } from './lib/evaluar.js';
export { prepareRequest, resolveModifiers } from './lib/resolve.js';
export { teamContext, compileSimple } from './lib/team.js';
export type { TeamContext } from './lib/team.js';

export { evaluateCalculator, clampCalculatorValue } from './lib/calculator.js';
export type { CalculatorResult, CalculatorValue } from './lib/calculator.js';

export {
  currentLevel,
  futureLevels,
  growingKeys,
  levelKeyOf,
  projectProfile,
  proyectarEstadisticas,
  isPointsMode,
  pointAttributes,
  pointsBetween,
} from './lib/leveling.js';
export type { Allocation, AllocationResult, Projection } from './lib/leveling.js';

export { planSync } from './lib/syncPlan.js';
export type { LocalMeta, RemoteMeta, SyncAction } from './lib/syncPlan.js';

export {
  SKILL_VAR_PREFIX,
  skillVar,
  allNodes,
  indexSkills,
  costOf,
  maxRankOf,
  pointsSpent,
  withSkillBudget,
  checkSelection,
  canRaise,
  canLower,
  sanitizeSelection,
  skillContribution,
  skillVariables,
  checkSkillTrees,
} from './lib/skills.js';
export type { SkillIndex, SkillProblem } from './lib/skills.js';

export { statReferences, statInUse } from './lib/references.js';
export type { ReferenceKind, StatReference, StatUsage } from './lib/references.js';

export { statIdProblem, IDENT_RE } from './lib/ids.js';
export type { IdProblem } from './lib/ids.js';

export { removeStat, cascadeOf } from './lib/remove-stat.js';

export { parseFormula, formulaVariables, FormulaError } from './lib/formula.js';
export type { FormulaNode, CompiledFormula, IntervalFormula, IntervalOut } from './lib/formula.js';

export { OBJ, buildGraph, evalGraph, varsOf } from './lib/graph.js';
export type { Graph, GraphNode, NodeKind } from './lib/graph.js';

export {
  curveInputExpr,
  cleanPoints,
  curveFormula,
  evalCurve,
  syncCurve,
  checkCurves,
} from './lib/curves.js';
