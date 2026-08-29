

import type { BridgeStep, FunnelTrack, ModelTag, PlanBeat, Workflow } from "../types.ts";
import { RUNNABLE_WORKFLOWS } from "../types.ts";
import {
  adaptActGuardrails,
  bridgeOrReason,
  adaptFunnel,
  adaptModelTags,
  adaptPlanBeats,
  type ChipGuardrail,
} from "./adapt.ts";
import {
  getDecision,
  getSkill,
  isFailure,
  listAtomicInsights,
  listAltitudeWorkflows,
  listAltitudes,
  listDecisions,
  listMetrics,
  listSkills,
  type ApiFailure,
} from "./client.ts";
import {
  computedFunnels,
  dimensionMembers,
  dimensionNames,
  driverValues,
  formatValue,
  goalValue,
  graphCadence,
  graphWindow,
  guardrailValues,
  metricLabel,
  allMetricNames,
  type NamedFunnel,
} from "./graph.ts";
import type { RevenueFacts } from "../facts/revenue.ts";
import { cachedAssembleRevenueFacts } from "../facts/revenue-cache.ts";
import {
  isImplemented,
  type AtomicInsight,
  type Altitude,
  type AltitudeWorkflow,
  type ContextGraph,
  type DecisionSummary,
  type Metric,
  type Skill,
  type SkillSummary,
} from "./types.ts";
import { isMiss, loadWorkflowGraph, resolveWorkflows, type WorkflowMiss } from "./workflows.ts";


export type Source = "graph" | "compute" | "unavailable";

export interface Provenance {
  source: Source;
  note?: string;
  window?: { fromtime: string; totime: string } | null;
}

export const GRAPH: (window?: { fromtime: string; totime: string } | null) => Provenance = (
  window = null,
) => ({ source: "graph", window });

export const UNAVAILABLE = (note: string): Provenance => ({ source: "unavailable", note });

export interface Composed<T> {
  value: T;
  provenance: Provenance;
}


export interface ComposedGuardrail {
  id: string;
  label: string;
  val: string;
  raw: number | null;
  unit: string | null;
}

export interface ComposedFunnelStep {
  name: string;
  metric: string;
  value: number | null;
  rate: number | null;
  expectedRate: number | null;
  width: number;
}

export interface ComposedFunnel {
  key: string;
  label: string;
  steps: ComposedFunnelStep[];
  overall: number | null;
}

export interface ComposedGoal {

  name: string;
  label: string;
  value: string;
  raw: number | null;
  target: number | null;
  targetValue: string | null;
  unit: string | null;
  // The prior period's level. For a stock metric this IS the bridge's opening
  // balance, and carrying it is what lets adaptBridge stop deriving an opening
  // as `closing - net` — an arithmetic identity that always "closes" and
  // therefore proves nothing about whether the movers explain the move.
  prior: number | null;
}

export interface WorkflowContext {
  workflow: Workflow;
  spaceName: string | null;
  contextGraphId: string | null;
  cadence: string | null;
  window: { fromtime: string; totime: string } | null;
  goal: ComposedGoal | null;
  drivers: ComposedGuardrail[];

  driverDirections: (string | null)[];
  guardrails: ComposedGuardrail[];
  funnels: ComposedFunnel[];
  slices: string[];
  sliceMembers: Record<string, string[]>;
  usedMetrics: string[];
  provenance: Provenance;
  miss?: string;
}


function widths(stages: { value?: number | null }[]): number[] {
  const entry = stages[0]?.value ?? null;
  if (!entry || entry <= 0) return stages.map(() => 0);
  return stages.map((s) =>
    typeof s.value === "number" ? Math.max(0, Math.min(100, (s.value / entry) * 100)) : 0,
  );
}

function composeFunnel(f: NamedFunnel): ComposedFunnel {
  const w = widths(f.stages);
  const steps: ComposedFunnelStep[] = f.stages.map((s, i) => ({
    name: s.name,
    metric: s.metric,
    value: typeof s.value === "number" ? s.value : null,
    rate: typeof s.rate === "number" ? s.rate : null,
    expectedRate:
      typeof s.expected_rate === "number"
        ? s.expected_rate
        : (f.expectedRates?.[i] ?? null),
    width: w[i],
  }));

  const first = steps[0]?.value ?? null;
  const last = steps[steps.length - 1]?.value ?? null;
  const overall = first && last && first > 0 ? last / first : null;

  return { key: f.key, label: metricLabel(f.key), steps, overall };
}

const composeNamed = (
  m: { name: string; value: number | null; unit: string | null },
): ComposedGuardrail => ({
  id: m.name,
  label: metricLabel(m.name),
  val: formatValue(m.value, m.unit),
  raw: m.value,
  unit: m.unit,
});

const composeFactsGoal = (facts: RevenueFacts, unit: string | null): ComposedGoal | null => {
  if (!facts.goal.metric) return null;
  const displayUnit = facts.goal.unit ?? unit;
  return {
    name: facts.goal.metric,
    label: metricLabel(facts.goal.metric),
    value: formatValue(facts.goal.value, displayUnit),
    raw: facts.goal.value,
    target: facts.goal.target,
    targetValue: facts.goal.target === null ? null : formatValue(facts.goal.target, displayUnit),
    unit: displayUnit,
    prior: facts.goal.prior,
  };
};

const composeFactsMovement = (
  m: RevenueFacts["movements"][number],
  unit: string | null,
): ComposedGuardrail => ({
  id: m.metric,
  label: metricLabel(m.metric),
  val: formatValue(m.value, unit),
  raw: m.value,
  unit,
});

const composeFactsGuardrail = (g: RevenueFacts["guardrails"][number]): ComposedGuardrail => ({
  id: g.name,
  label: metricLabel(g.name),
  val: formatValue(g.value, g.unit),
  raw: g.value,
  unit: g.unit,
});

async function factsForOverlay(
  workflow: Workflow,
  graph: ContextGraph,
): Promise<RevenueFacts | null> {
  if (workflow !== "revenue") return null;
  try {
    return await cachedAssembleRevenueFacts(graph);
  } catch {
    return null;
  }
}


export async function composeWorkflow(workflow: Workflow): Promise<WorkflowContext> {
  const empty = (miss: string, note: string): WorkflowContext => ({
    workflow,
    spaceName: null,
    contextGraphId: null,
    cadence: null,
    window: null,
    goal: null,
    drivers: [],
    driverDirections: [],
    guardrails: [],
    funnels: [],
    slices: [],
    sliceMembers: {},
    usedMetrics: [],
    provenance: UNAVAILABLE(note),
    miss,
  });

  const graph = await loadWorkflowGraph(workflow);

  if (isMiss(graph as WorkflowMiss)) {
    const m = graph as WorkflowMiss;
    return empty(m.reason, `${workflow} is not modelled on this workspace — ${m.reason}`);
  }
  if (isFailure(graph)) {
    return empty(graph.error, `the intelligence layer is unavailable — ${graph.error}`);
  }

  const g = graph as ContextGraph;
  const window = graphWindow(g);
  const goal = goalValue(g);
  const facts = await factsForOverlay(workflow, g);
  const composedGoal = facts ? composeFactsGoal(facts, goal?.unit ?? null) : goal
    ? {
        name: goal.name,
        label: metricLabel(goal.name),
        value: formatValue(goal.value, goal.unit),
        raw: goal.value,
        target: goal.target,
        targetValue: goal.target === null ? null : formatValue(goal.target, goal.unit),
        unit: goal.unit,
        // The graph publishes one figure per metric, not a prior. Null here
        // means "unknown", which adaptBridge treats as "no bridge" rather than
        // inventing an opening.
        prior: null,
      }
    : null;
  const composedDrivers = facts
    ? facts.movements.map((m) => {
        const declared = g.dcg_config.driver_metrics?.find((d) => d.name === m.metric);
        return composeFactsMovement(m, declared?.unit ?? null);
      })
    : driverValues(g).map(composeNamed);
  const composedGuardrails = facts
    ? facts.guardrails.map(composeFactsGuardrail)
    : guardrailValues(g).map(composeNamed);

  return {
    workflow,
    spaceName: g.dcg_config.space_name ?? null,
    contextGraphId: g.context_graph_id,
    cadence: graphCadence(g),
    window,
    goal: composedGoal,
    drivers: composedDrivers,
    driverDirections: driverValues(g).map((d) => d.direction),
    guardrails: composedGuardrails,
    funnels: computedFunnels(g).map(composeFunnel),
    slices: dimensionNames(g),
    sliceMembers: Object.fromEntries(
      dimensionNames(g).map((d) => [d, dimensionMembers(g, d)]),
    ),
    usedMetrics: allMetricNames(g),
    provenance: GRAPH(window),
  };
}


export interface ModelScope {
  metricsByScope: Record<string, { name: string; label: string; used: boolean }[]>;
  slices: string[];
  provenance: Provenance;
}


export async function composeModelScope(ctx: WorkflowContext): Promise<ModelScope> {
  const metrics = await listMetrics();

  if (isFailure(metrics)) {
    return {
      metricsByScope: {},
      slices: ctx.slices,
      provenance: UNAVAILABLE(`the semantic model is unavailable — ${metrics.error}`),
    };
  }

  const used = new Set(ctx.usedMetrics);
  const byScope: ModelScope["metricsByScope"] = {};
  for (const m of metrics as Metric[]) {
    const scope = m.scope ?? "unscoped";

    if (scope !== "unscoped" && ctx.spaceName && scope !== ctx.spaceName) continue;
    (byScope[scope] ??= []).push({
      name: m.name,
      label: metricLabel(m.name),
      used: used.has(m.name),
    });
  }

  return { metricsByScope: byScope, slices: ctx.slices, provenance: { source: "graph" } };
}


export interface ComposedSkill {
  skillName: string;
  title: string;
  cadence: string | null;
  persona: string | null;
  reading: string | null;
  stepCount: number;
}


export async function composeSkills(): Promise<Composed<ComposedSkill[]>> {
  const skills = await listSkills();

  if (isFailure(skills)) {
    return {
      value: [],
      provenance: UNAVAILABLE(`skills are unavailable — ${skills.error}`),
    };
  }

  return {
    value: (skills as SkillSummary[]).map((s) => ({
      skillName: s.skill_name,
      title: s.name ?? s.skill_name,
      cadence: s.cadence,
      persona: s.persona,
      reading: s.reads_the_map ?? s.reads_the_funnel,
      stepCount: s.step_count,
    })),
    provenance: { source: "graph" },
  };
}


export interface Recipe {
  skill: string;
  beats: PlanBeat[];
}


// Our kind names on the left, the service's on the right.
const KIND_TO_SKILL: Partial<Record<string, string>> = { review: "review", surface: "operate" };

// The service names a skill after the SHAPE of the model it reads, not after the
// workflow: revenue is a bridge (movements decomposed against a goal) and
// activation is a funnel (stage-to-stage conversion), so the catalogue is
// bridge_operate / bridge_review / funnel_operate / funnel_review. Two
// workflows of the same shape would share a skill, which is the point.
const WORKFLOW_SHAPE: Record<Workflow, string> = { revenue: "bridge", activation: "funnel" };

/**
 * Most specific name first. Returns null when the catalogue has nothing —
 * never a name that is merely plausible, because a name the service does not
 * serve reads downstream as "the skill failed to load" rather than "no skill is
 * declared for this workflow", and those want different messages.
 */
async function resolveSkillFor(
  kind: string,
  wf: Workflow,
  available: Set<string>,
): Promise<string | null> {
  const generic = KIND_TO_SKILL[kind];
  if (!generic) return null;

  const candidates = [
    `${generic}-${wf}`,              // operate-revenue — a per-workflow override
    `${WORKFLOW_SHAPE[wf]}_${generic}`, // bridge_operate — how the service names them
    wf,                              // revenue — earlier convention
    generic,                         // operate — earlier convention
  ];

  return candidates.find((name) => available.has(name)) ?? null;
}


export async function composeRecipes(): Promise<Composed<Record<string, Recipe>>> {
  const listed = await listSkills();
  if (isFailure(listed)) {
    return { value: {}, provenance: UNAVAILABLE(`skill recipes unavailable — ${listed.error}`) };
  }
  const available = new Set((listed as SkillSummary[]).map((s) => s.skill_name));


  const pairs: Array<{ kind: string; wf: Workflow; skill: string }> = [];
  for (const kind of Object.keys(KIND_TO_SKILL)) {
    for (const wf of RUNNABLE_WORKFLOWS) {
      const skill = await resolveSkillFor(kind, wf, available);
      if (skill) pairs.push({ kind, wf, skill });
    }
  }


  const names = [...new Set(pairs.map((p) => p.skill))];
  const loaded = await Promise.all(names.map((name) => getSkill(name)));

  const skillByName = new Map<string, Skill>();
  const failures: string[] = [];
  names.forEach((name, i) => {
    const skill = loaded[i];
    if (isFailure(skill)) {
      failures.push(`${name}: ${skill.error}`);
      return;
    }
    skillByName.set(name, skill as Skill);
  });


  const recipes: Record<string, Recipe> = {};
  for (const { kind, wf, skill } of pairs) {
    const loadedSkill = skillByName.get(skill);
    const steps =
      kind === "surface"
        ? (loadedSkill?.steps ?? []).filter((step) => step.tier === "surface")
        : (loadedSkill?.steps ?? []);
    const beats = loadedSkill ? adaptPlanBeats({ ...loadedSkill, steps }) : [];
    if (beats) recipes[`${kind}:${wf}`] = { skill, beats };
  }

  return {
    value: recipes,
    provenance: failures.length
      ? UNAVAILABLE(`skill recipes unavailable — ${failures.join("; ")}`)
      : { source: "graph" },
  };
}


export interface AtlasNodeLive {
  id: string;
  name: string;
  goal: string;
  goalValue: string | null;
  owner: string;
  slices: string[];
  openable: boolean;
  workflow: Workflow | null;
  contextGraphId: string;
}

export interface AtlasBandLive {
  cadence: string;
  nodes: AtlasNodeLive[];
}

const CADENCE_ORDER = ["yearly", "annual", "quarterly", "monthly", "weekly", "daily"];


export async function composeAtlas(
  bound: Partial<Record<Workflow, string>>,
): Promise<Composed<AtlasBandLive[]>> {
  const [decisions, altitudes] = await Promise.all([listDecisions(), listAltitudes()]);
  if (isFailure(decisions)) {
    return { value: [], provenance: UNAVAILABLE(`the decision map is unavailable — ${decisions.error}`) };
  }

  const full = await Promise.all(
    (decisions as DecisionSummary[]).map((d) => getDecision(d.context_graph_id)),
  );

  const byWorkflow = new Map(Object.entries(bound).map(([wf, id]) => [id, wf as Workflow]));
  const nodesByGraph = new Map<string, AtlasNodeLive>();

  full.forEach((graph, i) => {
    if (isFailure(graph)) return;
    const g = graph as ContextGraph;
    const summary = (decisions as DecisionSummary[])[i];
    const goal = goalValue(g);
    const workflow = byWorkflow.get(g.context_graph_id) ?? null;

    const node: AtlasNodeLive = {
      id: g.dcg_config.space_name ?? summary.context_graph_id,
      name: metricLabel(g.dcg_config.space_name ?? "scope"),
      goal: goal ? metricLabel(goal.name) : "—",
      goalValue: goal ? formatValue(goal.value, goal.unit) : null,
      owner: g.dcg_config.persona ?? "unassigned",
      slices: dimensionNames(g),
      openable: workflow !== null,
      workflow,
      contextGraphId: g.context_graph_id,
    };

    nodesByGraph.set(g.context_graph_id, node);
  });

  if (!isFailure(altitudes)) {
    const rows = altitudes as Altitude[];
    const workflowLists = await Promise.all(
      rows.map((altitude) => listAltitudeWorkflows(altitude.altitude_id)),
    );

    const failures: string[] = [];
    const value = rows
      .slice()
      .sort((a, b) => a.level_order - b.level_order)
      .map((altitude, i) => {
        const workflows = workflowLists[i];
        if (isFailure(workflows)) {
          failures.push(`${altitude.name}: ${workflows.error}`);
          return { cadence: altitude.name, nodes: [] };
        }
        return {
          cadence: altitude.name,
          nodes: (workflows as AltitudeWorkflow[])
            .map((w) => nodesByGraph.get(w.context_graph_id))
            .filter((n): n is AtlasNodeLive => Boolean(n)),
        };
      });

    return {
      value,
      provenance: failures.length
        ? UNAVAILABLE(`the altitude map is partially unavailable — ${failures.join("; ")}`)
        : { source: "graph" },
    };
  }

  const bands = new Map<string, AtlasNodeLive[]>();
  for (const [id, node] of nodesByGraph) {
    const graph = full.find((g) => !isFailure(g) && (g as ContextGraph).context_graph_id === id);
    if (isFailure(graph) || !graph) continue;
    const cadence = graphCadence(graph as ContextGraph);
    (bands.get(cadence) ?? bands.set(cadence, []).get(cadence)!).push(node);
  }

  const ordered = [...bands.entries()].sort(
    (a, b) =>
      (CADENCE_ORDER.indexOf(a[0]) + 1 || 99) - (CADENCE_ORDER.indexOf(b[0]) + 1 || 99),
  );

  return {
    value: ordered.map(([cadence, nodes]) => ({ cadence, nodes })),
    provenance: { source: "graph" },
  };
}


export interface DeepenQuestion {
  q: string;
  atom: string;

  atomType: string | null;
  gatedReason: string | null;
}

export async function composeDeepen(): Promise<Composed<DeepenQuestion[]>> {

  const listed = await listSkills();
  if (isFailure(listed)) {
    return { value: [], provenance: UNAVAILABLE(`deepening questions unavailable — ${listed.error}`) };
  }
  const available = new Set((listed as SkillSummary[]).map((s) => s.skill_name));
  const resolved = new Set<string>();
  for (const kind of Object.keys(KIND_TO_SKILL)) {
    for (const wf of RUNNABLE_WORKFLOWS) {
      const skill = await resolveSkillFor(kind, wf, available);
      if (skill) resolved.add(skill);
    }
  }
  const names = [...resolved];
  const loaded = await Promise.all(names.map((n) => getSkill(n)));

  const questions: DeepenQuestion[] = [];
  const failures: string[] = [];

  loaded.forEach((skill, i) => {
    if (isFailure(skill)) {
      failures.push(`${names[i]}: ${skill.error}`);
      return;
    }
    for (const step of (skill as Skill).steps ?? []) {
      if (step.tier !== "deepening") continue;
      questions.push({
        q: step.question,
        atom: step.atom === "not_implemented" ? "—" : step.atom.replace(/_/g, " "),
        atomType: step.atom === "not_implemented" ? null : step.atom,
        gatedReason: step.atom === "not_implemented" ? (step.reason ?? "not answerable yet") : null,
      });
    }
  });

  return {
    value: questions,
    provenance: failures.length
      ? UNAVAILABLE(`deepening questions unavailable — ${failures.join("; ")}`)
      : { source: "graph" },
  };
}


const AFFORDANCE: Record<string, (ctx: WorkflowContext) => boolean> = {
  funnel: (ctx) => ctx.funnels.length > 0,
  contributor: (ctx) => ctx.slices.length > 0,
  outliers: (ctx) => ctx.slices.length > 0,
  dimension_decomposition: (ctx) => ctx.slices.length > 0,
  metric_decomposition: (ctx) => ctx.drivers.length > 0,
  correlation: (ctx) => ctx.usedMetrics.length >= 2,
};

function afforded(atom: AtomicInsight, ctx: WorkflowContext): boolean {
  return atom.insight_type.every((t) => (AFFORDANCE[t] ?? (() => true))(ctx));
}


function skillUsage(recipes: Record<string, Recipe>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const recipe of Object.values(recipes)) {
    for (const beat of recipe.beats) {

      for (const type of beat.atom.split(" / ")) {
        const key = type.trim().replace(/ /g, "_");
        if (key && key !== "—") counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return counts;
}


export function composeAddableBeats(
  atoms: AtomicInsight[] | ApiFailure,
  contexts: Record<Workflow, WorkflowContext>,
  recipes: Composed<Record<string, Recipe>>,
): Composed<Record<Workflow, PlanBeat[]>> {
  const empty = { revenue: [], activation: [] } as Record<Workflow, PlanBeat[]>;
  if (isFailure(atoms)) {
    return { value: empty, provenance: UNAVAILABLE(`the insight catalogue is unavailable — ${atoms.error}`) };
  }

  const implemented = (atoms as AtomicInsight[]).filter(isImplemented);
  const usage = skillUsage(recipes.value);


  const catalogueRank = new Map(implemented.map((a, i) => [a.atomic_insight_id, i]));
  const weight = (a: AtomicInsight) =>
    Math.max(...a.insight_type.map((t) => usage.get(t) ?? 0));

  const value = Object.fromEntries(
    (Object.keys(contexts) as Workflow[]).map((wf) => {
      const ctx = contexts[wf];

      if (ctx.miss) return [wf, []];

      const beats = implemented
        .filter((a) => afforded(a, ctx))
        .sort(
          (a, b) =>
            weight(b) - weight(a) ||
            (catalogueRank.get(a.atomic_insight_id) ?? 0) -
              (catalogueRank.get(b.atomic_insight_id) ?? 0),
        )
        .map((a) => ({
          q: a.cognitive_question || a.name,
          reads: a.when_to_use || "the context graph",
          builds: a.description || a.name,
          atom: a.insight_type.join(" / ").replace(/_/g, " "),
        }));
      return [wf, beats];
    }),
  ) as Record<Workflow, PlanBeat[]>;

  return { value, provenance: { source: "graph" } };
}


export interface WorkflowSections {
  guardrails: ChipGuardrail[];
  funnel: FunnelTrack[];
  bridge: BridgeStep[];
  // Why the bridge is empty, when it is. An empty chart with no reason reads as
  // "nothing happened"; this says which claim could not be made.
  bridgeGap: string | null;
  modelTags: { metrics: ModelTag[]; slices: ModelTag[]; things: ModelTag[] };
}

export interface ContextPayload {
  workflows: Record<Workflow, WorkflowContext>;
  model: Record<Workflow, ModelScope>;
  overlaySections: Record<Workflow, WorkflowSections>;
  skills: Composed<ComposedSkill[]>;
  recipes: Composed<Record<string, Recipe>>;
  deepen: Composed<DeepenQuestion[]>;
  addableBeats: Composed<Record<Workflow, PlanBeat[]>>;
  atlas: Composed<AtlasBandLive[]>;
  anyLive: boolean;
  fetchedAt: string;
}

function sectionsFor(ctx: WorkflowContext, model: ModelScope): WorkflowSections {
  const bridgeRead = bridgeOrReason(ctx);
  return {
    guardrails: adaptActGuardrails(ctx),
    funnel: adaptFunnel(ctx),
    bridge: bridgeRead.steps,
    bridgeGap: bridgeRead.reason,
    modelTags: adaptModelTags(ctx, model.metricsByScope),
  };
}


const NOT_OFFERED = "this workspace has no finalized context graph for this flow";

export async function composeContext(): Promise<ContextPayload> {
  const offers = (wf: Workflow) => RUNNABLE_WORKFLOWS.includes(wf);
  const workflowOrBlank = (wf: Workflow) =>
    offers(wf) ? composeWorkflow(wf) : Promise.resolve(blankWorkflow(wf, NOT_OFFERED));

  const resolved = await resolveWorkflows();
  const bound: Partial<Record<Workflow, string>> = {};
  if (!isFailure(resolved)) {
    for (const wf of RUNNABLE_WORKFLOWS) {
      const binding = resolved.bindings[wf];
      if (!isMiss(binding)) bound[wf] = binding.contextGraphId;
    }
  }

  const [revenue, activation, skills, recipes, deepen, atoms, atlas] = await Promise.all([
    workflowOrBlank("revenue"),
    workflowOrBlank("activation"),
    composeSkills(),
    composeRecipes(),
    composeDeepen(),
    listAtomicInsights(),
    composeAtlas(bound),
  ]);


  const addableBeats = composeAddableBeats(atoms, { revenue, activation }, recipes);

  const modelOrBlank = (wf: Workflow, ctx: WorkflowContext) =>
    offers(wf) ? composeModelScope(ctx) : Promise.resolve(blankModelScope(NOT_OFFERED));

  const [revenueModel, activationModel] = await Promise.all([
    modelOrBlank("revenue", revenue),
    modelOrBlank("activation", activation),
  ]);

  return {
    workflows: { revenue, activation },
    model: { revenue: revenueModel, activation: activationModel },
    overlaySections: {
      revenue: sectionsFor(revenue, revenueModel),
      activation: sectionsFor(activation, activationModel),
    },
    skills,
    recipes,
    deepen,
    addableBeats,
    atlas,
    anyLive: [
      ...RUNNABLE_WORKFLOWS.map((wf) => (wf === "revenue" ? revenue : activation).provenance),
      skills.provenance,
      recipes.provenance,
    ].some((p) => p.source !== "unavailable"),
    fetchedAt: new Date().toISOString(),
  };
}


function blankWorkflow(workflow: Workflow, note: string): WorkflowContext {
  return {
    workflow,
    spaceName: null,
    contextGraphId: null,
    cadence: null,
    window: null,
    goal: null,
    drivers: [],
    driverDirections: [],
    guardrails: [],
    funnels: [],
    slices: [],
    sliceMembers: {},
    usedMetrics: [],
    provenance: UNAVAILABLE(note),
    miss: note,
  };
}

function blankModelScope(note: string): ModelScope {
  return { metricsByScope: {}, slices: [], provenance: UNAVAILABLE(note) };
}

function blankSectionsFor(): WorkflowSections {
  return {
    guardrails: [],
    funnel: [],
    bridge: [],
    bridgeGap: null,
    modelTags: { metrics: [], slices: [], things: [] },
  };
}

export function offlinePayload(note: string): ContextPayload {
  const blank = (workflow: Workflow) => blankWorkflow(workflow, note);
  const blankModel = blankModelScope(note);
  const blankSections = blankSectionsFor();
  return {
    workflows: { revenue: blank("revenue"), activation: blank("activation") },
    model: { revenue: blankModel, activation: blankModel },
    overlaySections: { revenue: blankSections, activation: blankSections },
    skills: { value: [], provenance: UNAVAILABLE(note) },
    recipes: { value: {}, provenance: UNAVAILABLE(note) },
    deepen: { value: [], provenance: UNAVAILABLE(note) },
    addableBeats: { value: { revenue: [], activation: [] }, provenance: UNAVAILABLE(note) },
    atlas: { value: [], provenance: UNAVAILABLE(note) },
    anyLive: false,
    fetchedAt: new Date().toISOString(),
  };
}
