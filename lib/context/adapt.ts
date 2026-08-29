
import type {
  ActGuardrail,
  BridgeStep,
  FunnelStep,
  FunnelTrack,
  Severity,
} from "../types.ts";
import type { ComposedFunnel, WorkflowContext } from "./compose.ts";
import { formatValue, metricLabel } from "./graph.ts";


// `id` is the metric name, which is NOT unique across this list: a metric can be
// declared as both a driver and a guardrail on the same graph (revenue does
// exactly that with nrr), and the two chips mean different things. `key` carries
// the role so React can tell them apart.
export type ChipGuardrail = ActGuardrail & {
  id: string;
  role: "goal" | "driver" | "guardrail";
  key: string;
};


export function adaptActGuardrails(ctx: WorkflowContext): ChipGuardrail[] {
  const chips: ChipGuardrail[] = [];

  if (ctx.goal) {
    const id = ctx.usedMetrics[0] ?? "goal";
    chips.push({
      id,
      role: "goal",
      key: `goal:${id}`,
      label: ctx.goal.label,
      val: ctx.goal.value,
      ...goalSeverity(ctx.goal.raw, ctx.goal.target),
    });
  }

  for (const d of ctx.drivers) {
    chips.push({
      id: d.id,
      role: "driver",
      key: `driver:${d.id}`,
      label: d.label,
      val: d.val,
      sev: "nominal",
      neutral: true,
    });
  }
  for (const g of ctx.guardrails) {
    chips.push({
      id: g.id,
      role: "guardrail",
      key: `guardrail:${g.id}`,
      label: g.label,
      val: g.val,
      sev: "nominal",
      neutral: true,
    });
  }

  return chips;
}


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
    lab: f.key === "primary" ? metricLabel(ctx.spaceName ?? "funnel") : f.label,
    meta,
    metaTone: worstAt < 0 ? "held" : undefined,
    steps,
  };
}

export function adaptFunnel(ctx: WorkflowContext): FunnelTrack[] {
  return ctx.funnels.map((f) => adaptFunnelTrack(f, ctx));
}


// A movement bridge is a claim: this opening, plus these movers, gives that
// closing. It is only honest if the arithmetic actually holds.
//
// This used to derive the opening as `closing - net`. That is an identity — it
// closes for ANY set of movers, so the chart always drew and never checked
// anything. It was drawing an opening ARR of 607,220.51 built by summing a seat
// count and three ratios into a currency total, and nothing objected.
//
// Now the opening is the prior period's actual level and the movers have to
// explain the gap between the two. When they do not, there is no bridge to
// draw and the reason is returned instead of a picture.
export function adaptBridge(ctx: WorkflowContext): BridgeStep[] {
  return bridgeOrReason(ctx).steps;
}

export interface BridgeRead {
  steps: BridgeStep[];
  reason: string | null;
}

// How far the movers may miss the move before the bridge is a fiction. Half a
// percent of the move absorbs rounding without absorbing a missing driver.
const BRIDGE_TOLERANCE = 0.005;

export function bridgeOrReason(ctx: WorkflowContext): BridgeRead {
  const none = (reason: string): BridgeRead => ({ steps: [], reason });

  if (!ctx.goal || ctx.goal.raw === null) {
    return none("no goal figure for this period, so there is nothing to bridge to.");
  }
  if (ctx.goal.prior === null) {
    return none(
      `no opening balance: the prior period's ${ctx.goal.label} is unknown, and an opening ` +
        "derived from the closing would close by construction and prove nothing.",
    );
  }
  if (ctx.drivers.length < 2) {
    return none("fewer than two movers, which is a change rather than a bridge.");
  }

  const movers = ctx.drivers.filter((d) => d.raw !== null);
  if (movers.length !== ctx.drivers.length) {
    const missing = ctx.drivers.filter((d) => d.raw === null).map((d) => d.label);
    return none(`${missing.join(", ")} could not be read this period, so the movers are incomplete.`);
  }

  // Every mover must declare which way is good, or these are not movers.
  const directions = ctx.driverDirections ?? [];
  if (directions.length !== ctx.drivers.length || directions.some((d) => !d)) {
    return none("not every mover declares a desired direction, so their signs are unknown.");
  }

  const opening = ctx.goal.prior;
  const closing = ctx.goal.raw;
  const move = closing - opening;
  const net = movers.reduce((sum, m) => sum + (m.raw ?? 0), 0);
  const gap = net - move;
  const slack = Math.max(1, Math.abs(move) * BRIDGE_TOLERANCE);

  // The check that the old identity made impossible: do the movers explain the
  // move? Mixed units fail here too — summing seats and ratios into a currency
  // total lands nowhere near the currency move, which is the correct verdict.
  if (Math.abs(gap) > slack) {
    return none(
      `the movers do not explain the move: ${ctx.goal.label} went ${formatValue(opening, ctx.goal.unit)} → ` +
        `${formatValue(closing, ctx.goal.unit)} (${formatValue(move, ctx.goal.unit)}), but ` +
        `${movers.map((m) => m.label).join(" + ")} sum to ${formatValue(net, ctx.goal.unit)} — ` +
        `a gap of ${formatValue(gap, ctx.goal.unit)}. Drawing it would invent an opening.`,
    );
  }

  const money = (v: number) => formatValue(Math.abs(v), ctx.goal?.unit ?? null);
  const signed = (v: number) => `${v >= 0 ? "+" : "−"}${money(v)}`;

  const step = (name: string, kind: BridgeStep["kind"], val: number): BridgeStep => ({
    name,
    kind: val === 0 && kind !== "full" ? "flat" : kind,
    val: Math.round(Math.abs(val) * 100) / 100,
    label: val === 0 && kind !== "full" ? "flat" : kind === "full" ? money(val) : signed(val),
  });

  return {
    reason: null,
    steps: [
      step("Opening", "full", opening),
      ...movers.map((m) => step(m.label, (m.raw ?? 0) >= 0 ? "pos" : "neg", m.raw ?? 0)),
      step("Closing", "full", closing),
    ],
  };
}


export function adaptModelTags(
  ctx: WorkflowContext,
  metricsByScope: Record<string, { name: string; label: string; used: boolean }[]>,
): { metrics: { t: string; used: boolean }[]; slices: { t: string; used: boolean }[]; things: { t: string; used: boolean }[] } {
  const scoped = ctx.spaceName ? (metricsByScope[ctx.spaceName] ?? []) : [];
  const pool = scoped.length ? scoped : Object.values(metricsByScope).flat();

  return {
    metrics: pool.map((m) => ({ t: m.label, used: m.used })),
    slices: ctx.slices.map((s) => ({ t: metricLabel(s), used: true })),
    things: [],
  };
}


import type { PlanBeat } from "../types.ts";
import type { Skill, SkillStepDecl } from "./types.ts";


export function adaptPlanBeats(skill: Skill): PlanBeat[] {
  return (skill.steps ?? []).map((step: SkillStepDecl) => ({
    q: step.question,
    reads: describeTarget(step),
    builds: describeAtom(step),
    atom: step.atom === "not_implemented" ? "—" : step.atom.replace(/_/g, " "),
  }));
}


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
