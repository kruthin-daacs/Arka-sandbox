/**
 * Live model -> the shapes the screens already render.
 *
 * WHY THIS EXISTS RATHER THAN A REWRITE OF derive.ts. `lib/derive.ts` is 967
 * lines of presentation logic that was ported carefully from the prototype and
 * is trusted. Its inputs are the mock/*.json shapes. So the cheapest honest way
 * to put live figures on screen is to produce THOSE shapes from the context
 * graph, rather than to re-point thirty selectors at a new one. A port bug and
 * a rewiring bug would look identical on screen, and only one of them is worth
 * risking at a time.
 *
 * WHAT THIS FILE IS NOT ALLOWED TO DO is invent a judgement the model does not
 * make. The prototype's fixtures carry a `sev` on every guardrail and a `worst`
 * flag on the leakiest funnel step, both hand-authored. The semantic layer has
 * no thresholds for a guardrail — no target, no band — so a severity here would
 * be a number this file made up and the UI would colour it as if the business
 * had said it. Guardrails therefore render `neutral`, which is the flag the
 * design already carries for "a level that is neither good nor bad, only
 * current". Funnel steps are different: the graph DOES carry `expected_rate`
 * per stage, so "worst" is a real comparison against a declared expectation.
 */
import type {
  ActGuardrail,
  BridgeStep,
  FunnelStep,
  FunnelTrack,
  Severity,
} from "../types.ts";
import type { ComposedFunnel, WorkflowContext } from "./compose.ts";
import { formatValue, metricLabel } from "./graph.ts";

/**
 * A guardrail chip that knows which metric it is.
 *
 * The two fixtures disagree — the Revenue surface's `Guardrail` carries an
 * `id`, Activation's `ActGuardrail` does not — and the live path can always
 * supply one, so the union takes the wider shape. `neutral` rides along from
 * ActGuardrail: it is what the design already uses for a level that is neither
 * good nor bad, which is every figure the model states no threshold for.
 */
export type ChipGuardrail = ActGuardrail & { id: string };

/* ---------- guardrails ---------- */

/**
 * The goal, drivers and guardrails a workflow declares, as guardrail chips.
 *
 * Order is the model's own hierarchy — goal first, then drivers, then
 * guardrails — because that is the order the context graph states them in and
 * the order a reader needs them: what we are trying to move, what moves it,
 * what must not break while we do.
 */
export function adaptActGuardrails(ctx: WorkflowContext): ChipGuardrail[] {
  const chips: ChipGuardrail[] = [];

  if (ctx.goal) {
    chips.push({
      // The metric name is the id: it is already unique within a workspace and
      // it is what a click would have to send back to ask a follow-up about
      // this chip. A positional id would break the moment the graph reorders.
      id: ctx.usedMetrics[0] ?? "goal",
      label: ctx.goal.label,
      val: ctx.goal.value,
      // A goal with a declared target is the one figure in the model that CAN
      // be judged, so it is the only one allowed a severity.
      ...goalSeverity(ctx.goal.raw, ctx.goal.target),
    });
  }

  for (const d of ctx.drivers) {
    chips.push({ id: d.id, label: d.label, val: d.val, sev: "nominal", neutral: true });
  }
  for (const g of ctx.guardrails) {
    chips.push({ id: g.id, label: g.label, val: g.val, sev: "nominal", neutral: true });
  }

  return chips;
}

/**
 * A goal against its target.
 *
 * Bands are deliberately coarse — at or above target is nominal, within 10%
 * below is watchful, further is critical — because the model states a target
 * and nothing finer. When no target is declared (the common case today: the
 * live activation graph has `target: null`) the goal renders neutral like
 * everything else rather than being judged against a threshold nobody set.
 */
function goalSeverity(
  value: number | null,
  target: number | null,
): { sev: Severity; neutral?: boolean } {
  if (value === null || target === null || target === 0) {
    return { sev: "nominal", neutral: true };
  }
  const ratio = value / target;
  if (ratio >= 1) return { sev: "nominal" };
  if (ratio >= 0.9) return { sev: "watchful" };
  return { sev: "critical" };
}


/* ---------- funnel tracks ---------- */

/**
 * A composed funnel as a track the funnel component draws.
 *
 * `worst` marks the stage with the largest shortfall against its own declared
 * expected rate — not the lowest conversion. Those differ, and the model's
 * question is the first one: a 64% step that was expected to do 72% is leaking,
 * while a 74% step expected to do 70% is fine even though it converts less than
 * a 94% step. Reading the lowest bar instead would highlight whichever stage is
 * structurally hardest, every period, forever.
 */
export function adaptFunnelTrack(f: ComposedFunnel, ctx: WorkflowContext): FunnelTrack {
  const shortfalls = f.steps.map((s) =>
    s.rate !== null && s.expectedRate !== null ? s.expectedRate - s.rate : null,
  );

  let worstAt = -1;
  let worstBy = 0;
  shortfalls.forEach((short, i) => {
    if (short !== null && short > worstBy) {
      worstBy = short;
      worstAt = i;
    }
  });

  const steps: FunnelStep[] = f.steps.map((s, i) => ({
    name: s.name,
    count: s.value === null ? "—" : Math.round(s.value).toLocaleString("en-US"),
    w: Math.round(s.width),
    // The bar is marked on the stage that leaked; the conversion figure that
    // reads as bad is the one INTO that stage, which is the same index — the
    // rate on a stage is its conversion from the previous one.
    worst: i === worstAt || undefined,
    convAfter: s.rate === null ? undefined : `${(s.rate * 100).toFixed(0)}%`,
    convWorst: i === worstAt || undefined,
  }));

  const overall = f.overall === null ? "—" : `${(f.overall * 100).toFixed(1)}%`;
  const meta =
    worstAt >= 0
      ? `${overall} overall · leaking at ${f.steps[worstAt].name}`
      : `${overall} overall`;

  return {
    key: f.key,
    // A sole unnamed funnel has no name in the model; label it with the space
    // it belongs to rather than printing the placeholder key.
    lab: f.key === "primary" ? metricLabel(ctx.spaceName ?? "funnel") : f.label,
    meta,
    metaTone: worstAt < 0 ? "held" : undefined,
    steps,
  };
}

export function adaptFunnel(ctx: WorkflowContext): FunnelTrack[] {
  return ctx.funnels.map((f) => adaptFunnelTrack(f, ctx));
}

/* ---------- the movement bridge ---------- */

/**
 * A reconciling bridge from the graph's own goal and drivers.
 *
 * This works for a space whose drivers are the MOVERS of its goal — revenue is
 * the archetype: MRR is a balance, and new/expansion/contraction/churn are the
 * four things that changed it. It is real arithmetic on real figures, not a
 * chart of unrelated bars: the opening balance is derived as closing minus the
 * movers, so the bars necessarily add up to the closing balance they end at.
 *
 * It returns nothing for a space whose drivers are not movers. Activation's
 * drivers are `total_activated_users` and `total_new_users` — a numerator and a
 * denominator, not increments — and drawing them as a bridge would assert that
 * activation rate is their sum, which is false. `desired_direction` is the
 * model's own signal here: a mover declares one, and a component of a ratio
 * does not, which is why a space needs every driver to declare a direction
 * before it gets a bridge.
 */
export function adaptBridge(ctx: WorkflowContext): BridgeStep[] {
  if (!ctx.goal || ctx.goal.raw === null || ctx.drivers.length < 2) return [];

  const movers = ctx.drivers.filter((d) => d.raw !== null);
  if (movers.length !== ctx.drivers.length) return [];

  // Every driver must declare which way is good, or these are not movers.
  const directions = ctx.driverDirections ?? [];
  if (directions.length !== ctx.drivers.length || directions.some((d) => !d)) return [];

  const closing = ctx.goal.raw;
  const net = movers.reduce((sum, m) => sum + (m.raw ?? 0), 0);
  const opening = closing - net;

  const money = (v: number) => formatValue(Math.abs(v), ctx.goal?.unit ?? null);
  const signed = (v: number) => `${v >= 0 ? "+" : "−"}${money(v)}`;

  const step = (name: string, kind: BridgeStep["kind"], val: number): BridgeStep => ({
    name,
    kind: val === 0 && kind !== "full" ? "flat" : kind,
    val: Math.round(Math.abs(val) * 100) / 100,
    label: val === 0 && kind !== "full" ? "flat" : kind === "full" ? money(val) : signed(val),
  });

  return [
    step("Opening", "full", opening),
    ...movers.map((m) => step(m.label, (m.raw ?? 0) >= 0 ? "pos" : "neg", m.raw ?? 0)),
    step("Closing", "full", closing),
  ];
}

/* ---------- model scope ---------- */

/**
 * The metrics/slices/things tag groups the plan overlay offers.
 *
 * `used` comes from whether the workflow's graph actually names the metric, so
 * the panel distinguishes "a metric this business has" from "a metric this
 * decision reads" — which is the distinction the panel was drawn to make and
 * the one a hand-written list cannot keep true.
 */
export function adaptModelTags(
  ctx: WorkflowContext,
  metricsByScope: Record<string, { name: string; label: string; used: boolean }[]>,
): { metrics: { t: string; used: boolean }[]; slices: { t: string; used: boolean }[]; things: { t: string; used: boolean }[] } {
  // Only the scope this workflow's space belongs to. The workspace holds every
  // space's metrics, and offering an activation plan the acquisition metrics
  // would be offering it joins the graph does not declare.
  const scoped = ctx.spaceName ? (metricsByScope[ctx.spaceName] ?? []) : [];
  const pool = scoped.length ? scoped : Object.values(metricsByScope).flat();

  return {
    metrics: pool.map((m) => ({ t: m.label, used: m.used })),
    slices: ctx.slices.map((s) => ({ t: metricLabel(s), used: true })),
    // "Things" are the entities behind the metrics. The graph names dimensions
    // and metrics but not entities, and the mirror exposes no entity route, so
    // this stays empty rather than guessing — an empty group renders as absent.
    things: [],
  };
}

/* ---------- the plan, from a skill ---------- */

import type { PlanBeat } from "../types.ts";
import type { Skill, SkillStepDecl } from "./types.ts";

/**
 * A skill's declared steps as build-plan beats.
 *
 * This is the substitution that matters most in the whole port. The prototype's
 * `planBeats` were a hand-written transcription of the OPERATE/REVIEW model —
 * question, what it reads, what it builds, which atom renders it. That model is
 * real and served: it is app/skills/*.yaml on the service. Reading it means the
 * plan a user reorders is the plan the service will actually run, rather than a
 * copy that was true when someone typed it.
 *
 * `reads` and `builds` are derived from the step's own target and atom rather
 * than invented: the target IS what it reads, the atom IS what it builds.
 */
export function adaptPlanBeats(skill: Skill): PlanBeat[] {
  return (skill.steps ?? []).map((step: SkillStepDecl) => ({
    q: step.question,
    reads: describeTarget(step),
    builds: describeAtom(step),
    atom: step.atom === "not_implemented" ? "—" : step.atom.replace(/_/g, " "),
  }));
}

/** `funnels[self_serve]` -> "the self serve funnel"; `driver_metrics[0]` -> "driver metric 1". */
function describeTarget(step: SkillStepDecl): string {
  const target = step.target ?? step.targets?.join(" and ") ?? "";
  if (!target) return step.reason ? "nothing — see note" : "the context graph";

  const funnel = /^funnels?\[(.+)\]$/.exec(target);
  if (funnel) return `the ${funnel[1].replace(/_/g, " ")} funnel`;
  if (target === "funnel") return "the funnel";
  if (target === "goal_metric") return "the goal metric";
  if (target === "primary_dimension") return "the primary slice";

  const indexed = /^(\w+?)_metrics\[(\d+)\]$/.exec(target);
  if (indexed) return `${indexed[1].replace(/_/g, " ")} metric ${Number(indexed[2]) + 1}`;

  return target.replace(/_/g, " ");
}

function describeAtom(step: SkillStepDecl): string {
  if (step.atom === "not_implemented") return step.reason ?? "not answerable yet";
  const reading = step.reading ? ` (${step.reading.replace(/_/g, " ")})` : "";
  const tier = step.tier === "deepening" ? "a deepening read" : "a surface read";
  return `${tier}${reading}`;
}
