/**
 * Composing what the screens render, from the intelligence layer.
 *
 * THE ORDER OF PREFERENCE IS THE WHOLE DESIGN, and it was chosen against a real
 * outage rather than in the abstract. On 2026-08-13 the warehouse behind the
 * service was unreachable; every compute route (atoms, skills, MetricPreview)
 * failed, and the finalized context graph still returned activation_rate 0.609
 * and a full five-stage funnel with per-stage conversion. So:
 *
 *   1. The context graph's `context_data` — persisted at finalize time. Real
 *      figures, no warehouse round trip, survives the warehouse being down.
 *   2. Atoms and skills — richer (movement, contribution, the stalled census)
 *      but only answerable while the warehouse is reachable.
 *
 * There is no third source. The sample fixtures were deleted rather than kept
 * as a fallback, because a fallback that renders identically to the real thing
 * is how a demo number ends up in a board deck. A section neither source can
 * answer comes back empty, carrying the reason, and the screen says so.
 */

import type { BridgeStep, FunnelTrack, ModelTag, PlanBeat, Workflow } from "../types.ts";
import { RUNNABLE_WORKFLOWS } from "../types.ts";
import {
  adaptActGuardrails,
  adaptBridge,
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
import {
  isImplemented,
  type AtomicInsight,
  type ContextGraph,
  type DecisionSummary,
  type Metric,
  type Skill,
  type SkillSummary,
} from "./types.ts";
import { isMiss, loadWorkflowGraph, resolveWorkflows, type WorkflowMiss } from "./workflows.ts";

/* ---------- provenance ---------- */

/**
 * Where a section's figures came from.
 *
 * `graph` is the context graph's persisted `context_data`; `compute` is an atom
 * or skill run against the warehouse; `unavailable` means neither answered and
 * the section has nothing to show. There is deliberately no fourth value for
 * sample data — none exists any more.
 */
export type Source = "graph" | "compute" | "unavailable";

export interface Provenance {
  source: Source;
  /** Human-readable, shown in the UI. Always set when `unavailable`. */
  note?: string;
  /** The period the figures describe, when the source states one. */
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

/* ---------- what a workflow's surface needs ---------- */

export interface ComposedGuardrail {
  id: string;
  label: string;
  val: string;
  /** The raw figure, kept so severity can be re-derived without re-parsing a string. */
  raw: number | null;
  unit: string | null;
}

export interface ComposedFunnelStep {
  name: string;
  metric: string;
  value: number | null;
  /** Conversion INTO this step from the previous one. Null on the first stage. */
  rate: number | null;
  expectedRate: number | null;
  /** Bar width as a percent of the track's entry cohort. */
  width: number;
}

export interface ComposedFunnel {
  key: string;
  label: string;
  steps: ComposedFunnelStep[];
  /** Entry cohort to exit cohort, as a fraction. Null if either end is missing. */
  overall: number | null;
}

export interface ComposedGoal {
  /**
   * The metric's own name in the semantic layer (`activation_rate`), as opposed
   * to `label`'s display form. Anything that has to ASK the model about this
   * goal needs the name — a chart's metricKey, an insight query — because the
   * label is a presentation of it and will not resolve.
   */
  name: string;
  label: string;
  value: string;
  raw: number | null;
  target: number | null;
  unit: string | null;
}

export interface WorkflowContext {
  workflow: Workflow;
  /** Null when this workflow has no context graph — see `miss`. */
  spaceName: string | null;
  contextGraphId: string | null;
  cadence: string | null;
  window: { fromtime: string; totime: string } | null;
  goal: ComposedGoal | null;
  drivers: ComposedGuardrail[];
  /**
   * Each driver's declared desired direction, positionally aligned to
   * `drivers`. Kept separate from the chip shape because it is a property of
   * the MODEL rather than of the chip, and it is what tells a bridge whether
   * these drivers are movers of the goal or components of it.
   */
  driverDirections: (string | null)[];
  guardrails: ComposedGuardrail[];
  funnels: ComposedFunnel[];
  /** Dimension names the graph declares, primary first. */
  slices: string[];
  /** Each dimension's members, as finalize persisted them. Keyed by dimension. */
  sliceMembers: Record<string, string[]>;
  /** Metric names the graph draws on — the model scope's `used` set. */
  usedMetrics: string[];
  provenance: Provenance;
  /** Set when the workflow is unmodelled or the service is unreachable. */
  miss?: string;
}

/**
 * Bar width for a funnel stage.
 *
 * Measured against the FIRST stage, not the largest, because a funnel's first
 * stage IS its entry cohort — that is what makes the bars read as a funnel
 * rather than a bar chart. A stage that somehow exceeds it clamps to 100 rather
 * than rescaling everything, so one bad row cannot silently redraw the others.
 */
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
    // Prefer the stage's own expected_rate (context_data carries it per stage);
    // fall back to the graph-level positional list a config-only graph has.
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

/**
 * One workflow's whole context, live.
 *
 * Never throws and never returns null: a workflow with no graph, or a service
 * that cannot be reached, comes back as a WorkflowContext with `miss` set and
 * empty collections, so a screen renders its frame and says what is missing
 * instead of blanking or crashing.
 */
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

  return {
    workflow,
    spaceName: g.dcg_config.space_name ?? null,
    contextGraphId: g.context_graph_id,
    cadence: graphCadence(g),
    window,
    goal: goal
      ? {
          name: goal.name,
          label: metricLabel(goal.name),
          value: formatValue(goal.value, goal.unit),
          raw: goal.value,
          target: goal.target,
          unit: goal.unit,
        }
      : null,
    drivers: driverValues(g).map(composeNamed),
    driverDirections: driverValues(g).map((d) => d.direction),
    guardrails: guardrailValues(g).map(composeNamed),
    funnels: computedFunnels(g).map(composeFunnel),
    slices: dimensionNames(g),
    sliceMembers: Object.fromEntries(
      dimensionNames(g).map((d) => [d, dimensionMembers(g, d)]),
    ),
    usedMetrics: allMetricNames(g),
    provenance: GRAPH(window),
  };
}

/* ---------- the model scope ---------- */

export interface ModelScope {
  /** Every metric in the workspace, grouped by the scope it is declared under. */
  metricsByScope: Record<string, { name: string; label: string; used: boolean }[]>;
  slices: string[];
  provenance: Provenance;
}

/**
 * What the build plan's "model scope" panel offers.
 *
 * The prototype hand-listed these as `modelTags`. They are the workspace's real
 * semantic model, and `used` is decided by whether the workflow's graph actually
 * names the metric — which is the difference between "a metric this business
 * has" and "a metric this decision reads".
 */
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
    /* This workflow's own space, plus metrics the model cannot place. The
       workspace holds every space's metrics — 48 of the 76 belong to activation —
       and "what this works with" must mean what THIS graph can draw on. They were
       being shipped to the browser on every page load and only filtered at the
       point of render, which is one refactor away from being displayed. */
    if (scope !== "unscoped" && ctx.spaceName && scope !== ctx.spaceName) continue;
    (byScope[scope] ??= []).push({
      name: m.name,
      label: metricLabel(m.name),
      used: used.has(m.name),
    });
  }

  return { metricsByScope: byScope, slices: ctx.slices, provenance: { source: "graph" } };
}

/* ---------- skills, as the recipes a thread is built from ---------- */

export interface ComposedSkill {
  skillName: string;
  title: string;
  cadence: string | null;
  persona: string | null;
  /** How the skill reads the model — one of the two is set, never both. */
  reading: string | null;
  stepCount: number;
}

/**
 * The skills the service declares.
 *
 * This is the real counterpart to `library.json`'s hand-written `skills` list
 * and to `threads.json`'s `planBeats`: a skill IS a build recipe — an ordered
 * list of {question, tier, atom, target} — and it lives in the service's
 * app/skills/*.yaml, not here. The prototype's beats were a transcription of
 * that model made before it was reachable.
 */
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

/* ---------- the whole payload one render needs ---------- */

/* ---------- recipes: a skill's steps, as a build plan ---------- */

/** One plan: the skill it came from, and that skill's steps as beats. */
export interface Recipe {
  skill: string;
  beats: PlanBeat[];
}

/**
 * Which skill a thread kind is built from.
 *
 * Arka's two thread kinds are Review and Focus. Only Review is a thread built
 * from a skill — `operate` is the live operating surface, a screen rather than a
 * thing you build and save. Focus has no declared counterpart, so it keeps its
 * written recipe; that is a real gap in the service's skill library, not a
 * mapping this file should paper over by pointing Focus at `review`.
 */
const KIND_TO_SKILL: Partial<Record<string, string>> = { review: "review", surface: "operate" };

/**
 * Which skill answers for a given workflow — resolved against the service's own
 * list rather than written down here.
 *
 * A skill file whose name matches the workflow wins; anything else falls back to
 * the kind's generic skill. That is not a preference, it is the difference
 * between a plan that asks about revenue and one that doesn't: the service's
 * `review` skill is named "Accounting for Activation" and its funnel step asks
 * for `funnels[self_serve]`, which the revenue graph does not declare. Fanning
 * it out to both workflows — which this file used to do — produced a Revenue
 * plan made of Activation questions.
 *
 * Resolving from `/skills` rather than a literal is what makes the skill library
 * editable: drop `revenue.yaml` beside `review.yaml` on the service and this
 * picks it up on the next request, with no change here and no redeploy.
 */
async function resolveSkillFor(
  kind: string,
  wf: Workflow,
  available: Set<string>,
): Promise<string | null> {
  const generic = KIND_TO_SKILL[kind];
  if (!generic) return null;

  /* Most specific first: `operate-revenue` is revenue's operating screen,
     `review-revenue` would be its monthly accounting. Naming the kind matters
     because one workflow has more than one recipe — the bare workflow name
     cannot say which. */
  const specific = `${generic}-${wf}`;
  if (available.has(specific)) return specific;

  /* The bare workflow name, honoured for `review` only. That is what it has
     always meant on this service — `revenue.yaml` IS revenue's review — and
     letting it answer for any kind would hand the operating surface the
     month-end accounting simply because both belong to Revenue. */
  if (kind === "review" && available.has(wf)) return wf;

  /* The generic, for every kind but `surface`. An operating screen's steps read
     a specific space's funnels and slices, so borrowing another space's is not a
     degraded answer, it is the wrong screen: `operate` targets
     funnels[self_serve], which the revenue graph does not declare. Better to
     resolve to nothing and have the surface say so. */
  if (kind === "surface") return null;
  return available.has(generic) ? generic : generic;
}

/**
 * Recipes keyed the way `planBeatsFor` looks them up: `kind:workflow`.
 *
 * A skill is deliberately space-agnostic — "one skill file runs against any
 * space's context graph" — so the same `review` skill answers for both
 * workflows, and each is keyed separately because the plan overlay looks up by
 * workflow and a Review of Revenue may later diverge from a Review of
 * Activation without this file changing.
 */
export async function composeRecipes(): Promise<Composed<Record<string, Recipe>>> {
  const listed = await listSkills();
  if (isFailure(listed)) {
    return { value: {}, provenance: UNAVAILABLE(`skill recipes unavailable — ${listed.error}`) };
  }
  const available = new Set((listed as SkillSummary[]).map((s) => s.skill_name));

  /* One (kind, workflow) pair per plan the overlay can open, each resolved to
     its own skill. Two pairs may resolve to the same skill — that is a fallback,
     not the default it used to be. */
  const pairs: Array<{ kind: string; wf: Workflow; skill: string }> = [];
  for (const kind of Object.keys(KIND_TO_SKILL)) {
    for (const wf of RUNNABLE_WORKFLOWS) {
      const skill = await resolveSkillFor(kind, wf, available);
      if (skill) pairs.push({ kind, wf, skill });
    }
  }

  /* Fetched once per distinct skill, not once per pair: on a service with no
     workflow-specific skill every pair names the same file. */
  const names = [...new Set(pairs.map((p) => p.skill))];
  const loaded = await Promise.all(names.map((name) => getSkill(name)));

  const beatsBySkill = new Map<string, PlanBeat[]>();
  const failures: string[] = [];
  names.forEach((name, i) => {
    const skill = loaded[i];
    if (isFailure(skill)) {
      failures.push(`${name}: ${skill.error}`);
      return;
    }
    const beats = adaptPlanBeats(skill as Skill);
    if (beats.length) beatsBySkill.set(name, beats);
  });

  /* The resolved skill NAME travels with the beats, because two callers need it
     and must not disagree: the plan overlay draws the beats, and opening the
     thread RUNS the skill. Re-deriving the name in lib/data.ts would let the
     screen show revenue's beats while running activation's skill. */
  const recipes: Record<string, Recipe> = {};
  for (const { kind, wf, skill } of pairs) {
    const beats = beatsBySkill.get(skill);
    if (beats) recipes[`${kind}:${wf}`] = { skill, beats };
  }

  return {
    value: recipes,
    provenance: failures.length
      ? UNAVAILABLE(`skill recipes unavailable — ${failures.join("; ")}`)
      : { source: "graph" },
  };
}

/* ---------- atlas: the decision scopes, as the map ---------- */

/**
 * Atlas's shape. The map itself is no longer composed here — it is frozen as
 * lib/context/fixtures/atlas.json (see lib/data.ts) so it does not reshuffle
 * every time a graph's figures or the warehouse's reachability changes. These
 * types stay put because the fixture is typed against them and
 * tools/dump-atlas.mjs re-snapshots through this same shape.
 */
export interface AtlasNodeLive {
  id: string;
  name: string;
  goal: string;
  goalValue: string | null;
  owner: string;
  slices: string[];
  /** Whether this scope is one of Arka's two walkable workflows. */
  openable: boolean;
  workflow: Workflow | null;
  contextGraphId: string;
}

export interface AtlasBandLive {
  cadence: string;
  nodes: AtlasNodeLive[];
}

const CADENCE_ORDER = ["yearly", "annual", "quarterly", "monthly", "weekly", "daily"];

/**
 * Builds the Atlas bands live from the decision scopes that actually exist.
 *
 * Not called from `composeContext` — Atlas reads a frozen snapshot instead
 * (see lib/data.ts). This stays exported purely so tools/dump-atlas.mjs can
 * take a fresh snapshot by hand when the workspace's decision scopes change.
 */
export async function composeAtlas(
  bound: Partial<Record<Workflow, string>>,
): Promise<Composed<AtlasBandLive[]>> {
  const decisions = await listDecisions();
  if (isFailure(decisions)) {
    return { value: [], provenance: UNAVAILABLE(`the decision map is unavailable — ${decisions.error}`) };
  }

  // The listing has no persona and no computed goal value, so each scope is
  // pulled in full. There are a handful of graphs per workspace, and this runs
  // once per request for the whole authed tree — not per screen.
  const full = await Promise.all(
    (decisions as DecisionSummary[]).map((d) => getDecision(d.context_graph_id)),
  );

  const byWorkflow = new Map(Object.entries(bound).map(([wf, id]) => [id, wf as Workflow]));
  const bands = new Map<string, AtlasNodeLive[]>();

  full.forEach((graph, i) => {
    if (isFailure(graph)) return;
    const g = graph as ContextGraph;
    const summary = (decisions as DecisionSummary[])[i];
    const cadence = graphCadence(g);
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

    (bands.get(cadence) ?? bands.set(cadence, []).get(cadence)!).push(node);
  });

  const ordered = [...bands.entries()].sort(
    (a, b) =>
      (CADENCE_ORDER.indexOf(a[0]) + 1 || 99) - (CADENCE_ORDER.indexOf(b[0]) + 1 || 99),
  );

  return {
    value: ordered.map(([cadence, nodes]) => ({ cadence, nodes })),
    provenance: { source: "graph" },
  };
}

/* ---------- deepening questions, from the skills ---------- */

/**
 * The follow-ups the deepen panel offers.
 *
 * A skill already separates `surface` steps from `deepening` ones, and the
 * deepening steps ARE the questions a reader asks after the surface answer.
 * The prototype wrote these out by hand per block; taking them from the skill
 * means the panel offers what the service can actually answer, including the
 * ones it says it cannot — a `not_implemented` step carries its own reason,
 * which is a better empty state than silently omitting the question.
 */
export interface DeepenQuestion {
  q: string;
  /** The atom's name for display — underscores spaced out. */
  atom: string;
  /**
   * The raw insight_type, as the service names it (`metric_decomposition`, not
   * "metric decomposition"). Kept alongside the display form because asking the
   * question needs it: /api/atoms/query resolves an insight_type to the atom id
   * the mirror's route wants, and the spaced-out label matches nothing.
   */
  atomType: string | null;
  /** Set when the service declares this question unanswerable, with its reason. */
  gatedReason: string | null;
}

export async function composeDeepen(): Promise<Composed<DeepenQuestion[]>> {
  /* Every skill the app actually runs, not just the generic one. A revenue skill
     with its own deepening steps has to be able to offer them; reading only
     KIND_TO_SKILL meant the deepen panel described Activation on both screens. */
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

/* ---------- addable beats, from the atomic-insight catalogue ---------- */

/**
 * What a workflow's graph has to declare before an atom can compute against it.
 *
 * Keyed by insight_type, and absent means "nothing needed". Offering a beat the
 * graph cannot feed is the same silent failure `check-skill.mjs` exists to catch
 * in a skill file: it draws as a normal beat and produces no numbers. Revenue
 * declares no funnels, so the three funnel atoms are not its to offer.
 */
const AFFORDANCE: Record<string, (ctx: WorkflowContext) => boolean> = {
  funnel: (ctx) => ctx.funnels.length > 0,
  contributor: (ctx) => ctx.slices.length > 0,
  outliers: (ctx) => ctx.slices.length > 0,
  dimension_decomposition: (ctx) => ctx.slices.length > 0,
  metric_decomposition: (ctx) => ctx.drivers.length > 0,
  correlation: (ctx) => ctx.usedMetrics.length >= 2,
};

/** An atom is offerable when EVERY type it answers is afforded — see AFFORDANCE. */
function afforded(atom: AtomicInsight, ctx: WorkflowContext): boolean {
  return atom.insight_type.every((t) => (AFFORDANCE[t] ?? (() => true))(ctx));
}

/**
 * How many of this workspace's own skill steps reach for an atom.
 *
 * THE RANKING HAS TO COME FROM SOMEWHERE REAL. The picker shows five and hides
 * the rest, so "which five" is a judgement — and the only non-arbitrary answer
 * available is the service's own skills, which are its declaration of what
 * actually answers a decision. An atom six skill steps reach for is a better beat
 * than one nothing uses, and when a skill file changes the order follows without
 * anyone editing a list here.
 *
 * Counted off the recipes already loaded, so this costs no extra request.
 */
function skillUsage(recipes: Record<string, Recipe>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const recipe of Object.values(recipes)) {
    for (const beat of recipe.beats) {
      /* `atom` arrives spaced by adaptPlanBeats and joined by " / " on the
         catalogue side; compare on the underscored type both were made from. */
      for (const type of beat.atom.split(" / ")) {
        const key = type.trim().replace(/ /g, "_");
        if (key && key !== "—") counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/**
 * The beats a plan can add, per workflow, most useful first.
 *
 * `＋ add a beat` offered a hand-written list in the prototype. The real list is
 * the catalogue: every atom carries a `cognitive_question` — literally the
 * question that beat would answer — and an `insight_type` that is empty exactly
 * when the atom is cataloged but not computable. Filtering on that is why this
 * cannot offer a beat the service would refuse to run, which a written list
 * goes stale on the moment an atom ships.
 *
 * Pure, and per workflow: an atom is only a candidate where the graph can feed
 * it, so the two workflows get different lists off one catalogue read. The count
 * shown is a presentation decision and belongs to lib/derive.ts — this returns
 * every afforded beat, in the order they deserve to be offered.
 */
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

  /* Catalogue order breaks ties rather than an arbitrary rule: A→I already runs
     value → trend → spread → compare → decompose, which is the order an operator
     reads a metric in. */
  const catalogueRank = new Map(implemented.map((a, i) => [a.atomic_insight_id, i]));
  const weight = (a: AtomicInsight) =>
    Math.max(...a.insight_type.map((t) => usage.get(t) ?? 0));

  const value = Object.fromEntries(
    (Object.keys(contexts) as Workflow[]).map((wf) => {
      const ctx = contexts[wf];
      /* A workflow with no graph behind it affords nothing. Without this, the
         atoms carrying no affordance rule (summary, delta, trend…) still list,
         so an unmodelled or unoffered workflow offers seven beats against a
         context that is not there. */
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

/**
 * A workflow's sections in the exact shapes the screens render.
 *
 * The adaptation happens here, on the server, rather than in the components:
 * it is the last step that needs the live model's vocabulary, and doing it once
 * per request keeps `lib/derive.ts` reading one shape instead of two.
 */
export interface WorkflowSections {
  guardrails: ChipGuardrail[];
  funnel: FunnelTrack[];
  bridge: BridgeStep[];
  modelTags: { metrics: ModelTag[]; slices: ModelTag[]; things: ModelTag[] };
}

export interface ContextPayload {
  workflows: Record<Workflow, WorkflowContext>;
  model: Record<Workflow, ModelScope>;
  /** The same two workflows, adapted to what the components draw. */
  overlaySections: Record<Workflow, WorkflowSections>;
  skills: Composed<ComposedSkill[]>;
  recipes: Composed<Record<string, Recipe>>;
  deepen: Composed<DeepenQuestion[]>;
  addableBeats: Composed<Record<Workflow, PlanBeat[]>>;
  /** True when at least one section came back live. */
  anyLive: boolean;
  fetchedAt: string;
}

function sectionsFor(ctx: WorkflowContext, model: ModelScope): WorkflowSections {
  return {
    guardrails: adaptActGuardrails(ctx),
    funnel: adaptFunnel(ctx),
    bridge: adaptBridge(ctx),
    modelTags: adaptModelTags(ctx, model.metricsByScope),
  };
}

/**
 * Everything the app reads from the intelligence layer, in one pass.
 *
 * Offered workflows resolve concurrently — they are independent graphs and the
 * mirror handles them in parallel, so serialising them would double the wait for
 * no reason. Model scope depends on its workflow's context, so it chains.
 *
 * A workflow the flow does not offer is not fetched at all. That is not only a
 * saving (a graph read plus a model-scope read per workflow): a payload is the
 * app's whole picture of the business, and quietly carrying figures for a space
 * no screen can reach is how those figures leak back out — the plan overlay and
 * the deepen panel both used to draw Activation's while showing Revenue's name.
 */
const NOT_OFFERED = "this workspace's flow is Revenue only — see RUNNABLE_WORKFLOWS in lib/types.ts";

export async function composeContext(): Promise<ContextPayload> {
  const offers = (wf: Workflow) => RUNNABLE_WORKFLOWS.includes(wf);
  const workflowOrBlank = (wf: Workflow) =>
    offers(wf) ? composeWorkflow(wf) : Promise.resolve(blankWorkflow(wf, NOT_OFFERED));

  const [revenue, activation, skills, recipes, deepen, atoms] = await Promise.all([
    workflowOrBlank("revenue"),
    workflowOrBlank("activation"),
    composeSkills(),
    composeRecipes(),
    composeDeepen(),
    listAtomicInsights(),
  ]);

  /* Composed after the fan-out rather than inside it: the offer depends on what
     each graph declares and on which atoms the skills use, both of which are
     already in hand here. Pure, so it adds nothing to the wait. */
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
    anyLive: [
      ...RUNNABLE_WORKFLOWS.map((wf) => (wf === "revenue" ? revenue : activation).provenance),
      skills.provenance,
      recipes.provenance,
    ].some((p) => p.source !== "unavailable"),
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * A workflow with nothing in it, and the reason why.
 *
 * Two callers, two different reasons: nothing is configured at all, or the
 * workflow exists in the workspace but this product does not offer it. Both
 * render as an empty state carrying its own `miss`, which is the whole point of
 * keeping the reason a string rather than a boolean.
 */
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
    modelTags: { metrics: [], slices: [], things: [] },
  };
}

/** A payload with nothing live in it — what an unconfigured app renders against. */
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
    anyLive: false,
    fetchedAt: new Date().toISOString(),
  };
}
