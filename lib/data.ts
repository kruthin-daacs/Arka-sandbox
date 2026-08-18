/**
 * What the screens read.
 *
 * This module used to be the single access point for `mock/*.json`. There is no
 * mock data any more: every figure, every metric name, every stage and every
 * question now comes from the Context Intelligence stack, and a section with no
 * live source renders an explicit empty state rather than a plausible
 * stand-in. The fixtures were removed rather than kept as a fallback because a
 * fallback that looks identical to the real thing is how a demo number ends up
 * in a board deck.
 *
 * WHAT IS STILL WRITTEN DOWN HERE is product copy, not data: the words on a
 * severity chip, the three options in the defer menu. Those are not claims
 * about the business, so they are not something the warehouse could answer.
 * The test applied throughout: if it asserts something about the company, it
 * has to come from the model.
 *
 * WHY MODULE STATE IS SAFE HERE. The payload is set in `AppProvider`'s render
 * body, on both the server and the client, so both renders read the same values
 * and hydration matches. On the server that value is WORKSPACE-GLOBAL — Arka is
 * single-tenant and the payload carries no per-user content — so two concurrent
 * requests write the same object and interleaving cannot produce a wrong read.
 * If this ever becomes multi-tenant, this must become a context; that is the
 * trigger to watch for.
 */
import type {
  AtlasBandLive,
  ComposedGoal,
  ComposedGuardrail,
  ContextPayload,
  DeepenQuestion,
  ModelScope,
  Provenance,
} from "./context/compose";
import type { ChipGuardrail } from "./context/adapt";
/* The import attribute is required by Node's ESM loader and understood by the
   bundler. Together with the `.ts` specifier below it lets tools/*.mjs import
   this module and exercise the real derivation instead of a copy of it. */
import ATLAS_FIXTURE from "./context/fixtures/atlas.json" with { type: "json" };
import type {
  BridgeStep,
  DeferOption,
  FunnelTrack,
  ModelCell,
  ModelTag,
  MoveKeyEntry,
  PlanBeat,
  Severity,
  PlanKind,
  ThreadKind,
  View,
  Workflow,
} from "./types";
import { RUNNABLE_WORKFLOWS } from "./types.ts";

/** A model-tag group, keyed the way the plan overlay reads it. */
export type ModelTagGroups = Record<"metrics" | "slices" | "things", ModelTag[]>;

/* ---------- product copy ---------- */

/**
 * Severity wording. Labels only — the colour lives in lib/tokens.ts.
 *
 * Kept as copy because a severity is a way of SAYING something, not a fact
 * about the business. What is severe is decided by the model (a goal against
 * its declared target); these are just the three words used to say it.
 */
export const SEV_LABEL: Record<Severity, { label: string }> = {
  nominal: { label: "Nominal" },
  watchful: { label: "Watchful" },
  critical: { label: "Critical" },
};

/** The legend under Atlas, explaining what a node's dot means. */
export const MOVE_KEY: MoveKeyEntry[] = [
  { label: "Nominal", color: "var(--pos)" },
  { label: "Watchful", color: "var(--caution)" },
  { label: "Critical", color: "var(--neg)" },
  { label: "Not modelled", color: "var(--border-3)" },
];

/** What the defer menu on a worklist row offers. A UI affordance, not data. */
export const DEFER: DeferOption[] = [
  { kind: "snooze", label: "Snooze 3 days" },
  { kind: "reassign", label: "Reassign" },
  { kind: "dismiss", label: "Dismiss" },
];

/* ---------- the live payload ---------- */

let live: ContextPayload | null = null;

export function setLive(next: ContextPayload | null): void {
  live = next;
}

export function livePayload(): ContextPayload | null {
  return live;
}

/** Whether anything at all answered — drives the app-wide empty state. */
export function isLive(): boolean {
  return Boolean(live?.anyLive);
}

const workflowCtx = (wf: Workflow) => live?.workflows?.[wf];

/**
 * Where a workflow's figures came from. Null when nothing was even attempted,
 * which reads differently from "we asked and it could not answer".
 */
export function provenanceFor(wf: Workflow): Provenance | null {
  return workflowCtx(wf)?.provenance ?? null;
}

/** The period a workflow's figures describe — the graph's own window. */
export function windowFor(wf: Workflow): { fromtime: string; totime: string } | null {
  return workflowCtx(wf)?.window ?? null;
}

/** The cadence a workflow is read at, as the graph declares it. */
export function cadenceFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.cadence ?? null;
}

/** The space a workflow reads, as the graph names it. */
export function spaceNameFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.spaceName ?? null;
}

/**
 * The finalized context graph a workflow's figures come from.
 *
 * Needed to RUN anything: every skill and atom is executed against one graph, so
 * a thread with no graph id cannot be built at all.
 */
export function graphIdFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.contextGraphId ?? null;
}

/**
 * The ordered stage metrics of a workflow's first funnel.
 *
 * A funnel atom is the one atom that will not take a single `metric_name` — it
 * needs the whole ordered stage list, and answers 400 without it. The mirror's
 * AtomicInsightQueryRequest has no `funnel_name` field, so the backend's "point at
 * a named funnel on a finalized graph" shortcut is unreachable through this
 * transport; reading the stages off the graph here is the same resolution the
 * backend would have done.
 */
export function funnelMetricsFor(wf: Workflow): string[] {
  const funnels = workflowCtx(wf)?.funnels ?? [];
  const first = funnels[0];
  return first ? first.steps.map((s) => s.metric).filter(Boolean) : [];
}

/**
 * Which declared skill a thread runs, or null if the service has none for it.
 *
 * Read off the composed recipe rather than decided here, so the skill that RUNS
 * is by construction the same one whose steps the plan overlay DREW. It used to
 * return the literal "review" for every workflow, which is how a Revenue thread
 * came to run "Accounting for Activation" — six activation questions under a
 * revenue heading. Focus still has no counterpart in the service's library; that
 * is a real gap, and null says so.
 */
export function skillForKind(kind: PlanKind, wf: Workflow): string | null {
  return live?.recipes.value?.[`${kind}:${wf}`]?.skill ?? null;
}

/** Why a workflow has nothing to show, in the model's own words. */
export function missFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.miss ?? null;
}

/**
 * The goal the workflow is read against — the one figure a surface leads with.
 *
 * Null when the workflow is unmodelled, which the screens render as an empty
 * state. The prototype's screens printed this figure as a literal; it is the
 * model's to state, including whether a target exists at all.
 */
export function goalFor(wf: Workflow): ComposedGoal | null {
  return workflowCtx(wf)?.goal ?? null;
}

/** Every driver of the goal, as the graph declares them. */
export function driversFor(wf: Workflow): ComposedGuardrail[] {
  return workflowCtx(wf)?.drivers ?? [];
}

/**
 * Which way each driver is supposed to move, by metric name.
 *
 * `driverDirections` is positional alongside `drivers`, which is fine inside the
 * compose layer and useless to a caller holding only a metric name — so it is
 * paired up here once. Without it a card colours by raw sign, and a metric whose
 * good direction is DOWN (churned_mrr, contracted_mrr) reads red when it improves.
 */
export function desiredDirections(wf: Workflow): Record<string, string | null> {
  const ctx = workflowCtx(wf);
  if (!ctx) return {};
  const out: Record<string, string | null> = {};
  ctx.drivers.forEach((d, i) => {
    out[d.id] = ctx.driverDirections[i] ?? null;
  });
  return out;
}

/**
 * The guardrail metrics as the graph declares them — with their units.
 *
 * Distinct from `guardrailsFor`, which returns the adapted CHIPS the surface
 * draws. A chip carries a formatted string and a severity; anything that has to
 * format a raw figure needs the unit, and the chip has already spent it.
 */
export function guardrailMetricsFor(wf: Workflow): ComposedGuardrail[] {
  return workflowCtx(wf)?.guardrails ?? [];
}

/* ---------- atlas ---------- */

/**
 * The decision scopes that exist, banded by the cadence they are read at.
 *
 * Frozen, on purpose: unlike every other section here, Atlas does not read
 * `live` at all. It is a snapshot in lib/context/fixtures/atlas.json, taken by
 * tools/dump-atlas.mjs, so the map does not reshuffle every time the
 * warehouse's reachability (or a graph's figures) changes underneath it —
 * only a deliberate re-snapshot moves it. Re-run that script by hand when the
 * workspace's decision scopes actually change.
 */
export function bandsLive(): AtlasBandLive[] {
  /* Filtered to the workflows the flow offers, and a band left with no nodes
     goes too. A node drawn on the map with no way in is worse than a shorter
     map: the Open button is what the whole screen is for, and a cadence band
     holding one unopenable node reads as a broken row rather than a decision
     you don't make here. */
  return (ATLAS_FIXTURE as AtlasBandLive[])
    .map((band) => ({
      ...band,
      nodes: band.nodes.filter(
        (n) => !n.workflow || (RUNNABLE_WORKFLOWS as string[]).includes(n.workflow),
      ),
    }))
    .filter((band) => band.nodes.length > 0);
}

export function atlasProvenance(): Provenance | null {
  return { source: "graph", window: null };
}

/** Cadences present on the map, in the order the level menu offers them. */
export function levelsLive(): string[] {
  return bandsLive().map((b) => b.cadence);
}

/* ---------- surface ---------- */

/** Goal, drivers and guardrails for a workflow. Empty when it is unmodelled. */
export function guardrailsFor(wf: Workflow): ChipGuardrail[] {
  return live?.overlaySections?.[wf]?.guardrails ?? [];
}

/** Funnel tracks. Only a space that declares a funnel has any. */
export function funnelFor(wf: Workflow): FunnelTrack[] {
  return live?.overlaySections?.[wf]?.funnel ?? [];
}

/**
 * The reconciling bridge for a workflow — opening, movers, closing.
 *
 * Empty for a space whose drivers are not movers of its goal; see
 * `adaptBridge` for why that distinction is the model's to make, not ours.
 */
export function bridgeFor(wf: Workflow): BridgeStep[] {
  return live?.overlaySections?.[wf]?.bridge ?? [];
}

/** The model scope a build plan draws on. */
export function modelTagsForLive(wf: Workflow): ModelTagGroups {
  return (
    live?.overlaySections?.[wf]?.modelTags ?? { metrics: [], slices: [], things: [] }
  );
}

export function modelScopeFor(wf: Workflow): ModelScope | null {
  return live?.model?.[wf] ?? null;
}

/**
 * The Model view: the decision as the graph states it.
 *
 * The prototype wrote these cells out by hand. Every one of them is a fact the
 * context graph already carries, so they are read off it — which is also why
 * the Model view no longer needs to be hidden for Activation.
 */
export function modelCellsFor(wf: Workflow): ModelCell[] {
  const ctx = workflowCtx(wf);
  if (!ctx || ctx.miss) return [];

  const cells: ModelCell[] = [];
  const join = (xs: { label: string; val: string }[]) =>
    xs.map((x) => `${x.label} ${x.val}`).join(" · ");

  if (ctx.spaceName) cells.push({ k: "Space", v: ctx.spaceName });
  if (ctx.cadence) cells.push({ k: "Cadence", v: ctx.cadence });
  if (ctx.window) cells.push({ k: "Window", v: `${ctx.window.fromtime} → ${ctx.window.totime}` });
  if (ctx.goal) {
    cells.push({
      k: "Goal",
      v: `${ctx.goal.label} = ${ctx.goal.value}${
        ctx.goal.target !== null ? ` (target ${ctx.goal.target})` : " (no target declared)"
      }`,
      span: "2",
    });
  }
  if (ctx.drivers.length) cells.push({ k: "Drivers", v: join(ctx.drivers), span: "2" });
  if (ctx.guardrails.length) cells.push({ k: "Guardrails", v: join(ctx.guardrails), span: "2" });
  if (ctx.slices.length) cells.push({ k: "Slices", v: ctx.slices.join(", "), span: "2" });
  for (const f of ctx.funnels) {
    cells.push({ k: `Funnel · ${f.label}`, v: f.steps.map((s) => s.name).join(" → "), span: "2" });
  }
  return cells;
}

/* ---------- the deepen panel ---------- */

/**
 * The follow-ups a reader can ask, from the skills' `deepening` steps.
 *
 * A question the service declares unanswerable is still offered, carrying its
 * reason. That is deliberate: "we cannot answer this yet, and here is why" is
 * information, and hiding it makes the gap invisible instead of known.
 */
export function deepenLive(): DeepenQuestion[] {
  return live?.deepen.value ?? [];
}

/* ---------- threads and plans ---------- */

/** Beats for a recipe, in build order — the service's own skill steps. */
export function planBeatsLive(kind: PlanKind, wf: Workflow): PlanBeat[] {
  const recipe = live?.recipes.value?.[`${kind}:${wf}`];
  return recipe ? recipe.beats.map((b) => ({ ...b })) : [];
}

/**
 * What `＋ add a beat` offers, most useful first.
 *
 * Per workflow, because an atom is only offerable where the graph can feed it —
 * the funnel atoms are Activation's and not Revenue's. Ranked in compose.ts by
 * how many skill steps reach for the atom; the count the picker shows before
 * "more" is decided in lib/derive.ts, where the rest of the presentation lives.
 */
export function addableBeatsLive(wf: Workflow): PlanBeat[] {
  return live?.addableBeats.value?.[wf] ?? [];
}

/**
 * What a screen narrates while it assembles itself, one line per step.
 *
 * Taken from the recipe's own beats, so the narration and the build order
 * cannot disagree — in the prototype they were two separate lists and did.
 */
export function buildBeatsFor(view: View, wf: Workflow): string[] {
  const kind: ThreadKind = view === "focus" ? "focus" : "review";
  const beats = planBeatsLive(kind, wf);
  if (beats.length) return beats.map((b) => b.q);

  // A surface is not built from a recipe; it is read from the graph. Narrate
  // the sections it actually has rather than inventing steps for it.
  const ctx = workflowCtx(wf);
  if (!ctx || ctx.miss) return [];
  const steps: string[] = [];
  if (ctx.goal) steps.push(`Reading ${ctx.goal.label}`);
  if (ctx.drivers.length) steps.push("Reading the drivers");
  if (ctx.guardrails.length) steps.push("Checking the guardrails");
  for (const f of ctx.funnels) steps.push(`Walking the ${f.label} funnel`);
  return steps;
}

/** The periods a plan can be re-pointed at — the cadences the map declares. */
export function periodsFor(wf: Workflow): string[] {
  const ctx = workflowCtx(wf);
  const cadences = new Set<string>();
  if (ctx?.cadence) cadences.add(ctx.cadence);
  for (const c of levelsLive()) cadences.add(c);
  return [...cadences];
}

/**
 * The members of a workflow's primary slice — what a composition bar splits by.
 *
 * Read off the finalized graph, which persists each dimension's members, so
 * this answers without the warehouse.
 */
export function sliceMembersFor(wf: Workflow): string[] {
  const ctx = workflowCtx(wf);
  const primary = ctx?.slices?.[0];
  if (!primary) return [];
  return ctx?.sliceMembers?.[primary] ?? [];
}

/** Who a plan can be aimed at — the slices the graph declares, plus its persona. */
export function forWhomFor(wf: Workflow): string[] {
  return workflowCtx(wf)?.slices ?? [];
}

/**
 * The dimensions this workflow can legally be broken down by, primary first.
 *
 * Same values `forWhomFor` returns, under the name that says what they are: a
 * chart asking "who contributed?" needs a dimension, not an audience.
 */
export function slicesFor(wf: Workflow): string[] {
  return workflowCtx(wf)?.slices ?? [];
}

/* ---------- library ---------- */

/**
 * The skills the service declares, as the new-thread picker's options.
 *
 * `runnable` is set only for a skill Arka can actually open as a thread. Today
 * that is `review`; `operate` is the live operating surface, which is a screen
 * rather than something you build and save.
 */
export function skillsLive(): { name: string; axis: string; runnable?: ThreadKind }[] {
  const declared = live?.skills.value ?? [];
  const recipes = live?.recipes.value ?? {};

  /* Which skill each offered thread resolves to — the same map the plan overlay
     draws from, so the picker cannot offer a thread the overlay would build
     differently. `runnable` used to be `skillName === "review"`, a literal that
     survived the service growing a second review skill: it marked "Accounting for
     Activation" openable and "Accounting for Revenue" parked, exactly backwards. */
  const runnableAs = new Map<string, ThreadKind>();
  for (const [key, recipe] of Object.entries(recipes)) {
    const kind = key.split(":")[0] as ThreadKind;
    runnableAs.set(recipe.skill, kind);
  }

  const reachable = declared.filter((s) => runnableAs.has(s.skillName));

  /* With no recipes at all — the service unreachable, or every skill failing to
     load — say what the service declares rather than showing an empty picker,
     but mark it all parked, because nothing can be opened without a recipe. */
  const pool = reachable.length ? reachable : declared;

  return pool.map((s) => ({
    name: s.title,
    axis: s.cadence ?? "",
    runnable: runnableAs.get(s.skillName),
  }));
}

export function skillsProvenance(): Provenance | null {
  return live?.skills.provenance ?? null;
}
