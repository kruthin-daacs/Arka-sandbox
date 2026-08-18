/**
 * The FACTS assembler for the Revenue bridge surface.
 *
 * Produces the object the judgment skill reads (`revenue.facts.schema.json`) from
 * the real context graph and warehouse — no example values, no placeholders. The
 * skill is forbidden from computing a number, so every figure it can ever say has
 * to originate here.
 *
 * TWO FIELDS THE GRAPH CANNOT SUPPLY, both left explicitly null rather than
 * filled with something plausible:
 *
 *   guardrails[].status — the graph authors NO threshold: goal_metric.target and
 *     all three guardrail_metrics.target are null. Status is a threshold verdict,
 *     so without one there is nothing to compare against. Emitting "nominal"
 *     would make the surface report a calm month on no evidence, which is the
 *     single worst thing this pipeline could do. `vs_prior` is supplied beside it
 *     as a DIFFERENT fact — direction of travel, not a breach — because the skill
 *     itself distinguishes off-normal from off-target and must not conflate them.
 *
 *   act_candidates — needs per-entity risk signals (usage_drop, seat_limit,
 *     renewal_soon) and a value_at_risk. The warehouse has entities but no such
 *     signals, and no per-entity exposure. An empty list is the honest answer; the
 *     skill's "never zero" rule then produces a calm flag rather than a fabricated
 *     worklist.
 */
/* Relative, with the extension, like lib/context/compose.ts — these modules are
   also run directly by tools/ under plain node, which does not resolve the `@/`
   alias. */
import { isFailure, runInsight, type MetricQuery } from "../context/client.ts";

/* ---------- the shape the skill reads ---------- */

export interface FactsPeriod {
  current: string;
  prior: string | null;
  grain: string;
}

export interface FactsGuardrail {
  name: string;
  value: number | null;
  unit: string | null;
  threshold: number | null;
  direction: string | null;
  /** Null until a threshold is authored on the graph — see the file header. */
  status: null | "nominal" | "watchful" | "critical";
  /** Why status is null, so the consumer states the gap instead of guessing. */
  status_basis?: string;
  prior: number | null;
  /** Direction of travel against `prior`. NOT a breach verdict. */
  vs_prior: "improving" | "worsening" | "flat" | null;
}

export interface FactsMovement {
  name: string;
  metric: string;
  kind: "add" | "subtract";
  value: number | null;
  prior_value: number | null;
  by_segment: Record<string, number>;
}

export interface FactsConcentration {
  movement: string;
  segment: string;
  share_of_mover: number;
  share_of_base: number;
  over_index: number;
}

export interface RevenueFacts {
  workflow: string;
  shape: string;
  period: FactsPeriod;
  goal: {
    metric: string;
    value: number | null;
    unit: string | null;
    target: number | null;
    prior: number | null;
    variance_flagged: boolean;
  };
  guardrails: FactsGuardrail[];
  movements: FactsMovement[];
  /** Each segment's SHARE of the book — the denominator of over_index. */
  base_by_segment: Record<string, number>;
  /** The same split in currency, for tracing a share back to a figure. */
  base_by_segment_absolute: Record<string, number>;
  concentration: FactsConcentration[];
  trend: Record<string, { period: string; value: number }[]>;
  leading: null;
  act_candidates: never[];
  /** Every field this run could not fill, and why. Read before trusting a slot. */
  gaps: string[];
}

/* ---------- period arithmetic ---------- */

const GRAIN_MONTHS: Record<string, number> = { month: 1, quarter: 3 };

/** `2025-06-01` shifted by n periods of `grain`, as an ISO date. */
function shift(iso: string, grain: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (grain === "week") d.setUTCDate(d.getUTCDate() + n * 7);
  else if (grain === "day") d.setUTCDate(d.getUTCDate() + n);
  else d.setUTCMonth(d.getUTCMonth() + n * (GRAIN_MONTHS[grain] ?? 1));
  return d.toISOString().slice(0, 10);
}

/** `2025-06-01` -> `2025-06` for a monthly period label. */
function label(iso: string, grain: string): string {
  return grain === "month" ? iso.slice(0, 7) : iso;
}

/* ---------- warehouse reads ---------- */

type Row = Record<string, unknown>;

/**
 * One warehouse read, with the failure kept distinguishable from an empty result.
 *
 * Returning `[]` for both would make a ClickHouse outage look identical to a
 * metric that genuinely has no rows — and downstream that becomes "expansion was
 * 0 this month" when the truth is "we could not ask". Every caller must surface
 * `failed` rather than silently emitting an empty series.
 */
async function query(q: MetricQuery): Promise<{ rows: Row[]; failed: string | null }> {
  const result = await runInsight(q);
  if (isFailure(result)) return { rows: [], failed: result.error };
  const data = (result as { data?: unknown }).data;
  return { rows: Array.isArray(data) ? (data as Row[]) : [], failed: null };
}

/** |x|, preserving null. Movements carry direction in `kind`, not in the sign. */
const magnitude = (v: number | null): number | null => (v === null ? null : Math.abs(v));

const numberAt = (row: Row | undefined, key: string): number | null => {
  const v = row?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/**
 * A metric's series over `periods` periods ending at the graph's window.
 *
 * One query yields both the current value and the prior one, which is why the
 * window is widened rather than asking twice — `prior_value` is otherwise a
 * second round trip per movement.
 */
async function series(
  metric: string,
  from: string,
  to: string,
  grain: string,
): Promise<{ points: { period: string; value: number }[]; failed: string | null }> {
  const { rows, failed } = await query({
    insight_type: "trend",
    from_time: from,
    to_time: to,
    timegrain: grain,
    metric,
  });
  const points = rows
    .map((r) => {
      const period = String(r.period ?? r.fromtime ?? "").slice(0, 10);
      const value = numberAt(r, metric);
      return period && value !== null ? { period, value } : null;
    })
    .filter((p): p is { period: string; value: number } => p !== null)
    .sort((a, b) => (a.period < b.period ? -1 : 1));
  return { points, failed };
}

/** A metric split across a dimension, over exactly the declared window. */
async function bySegment(
  metric: string,
  from: string,
  to: string,
  grain: string,
  dimension: string,
): Promise<{ split: Record<string, number>; failed: string | null }> {
  const { rows, failed } = await query({
    insight_type: "contributor",
    from_time: from,
    to_time: to,
    timegrain: grain,
    metric,
    dimensions: [dimension],
  });
  const split: Record<string, number> = {};
  for (const row of rows) {
    const key = row[dimension];
    const value = numberAt(row, metric);
    if (typeof key === "string" && key && value !== null) split[key] = value;
  }
  return { split, failed };
}

/* ---------- the graph's own declarations ---------- */

interface GraphMetric {
  name: string;
  unit?: string | null;
  target?: number | null;
  value?: number | null;
  desired_direction?: string | null;
}

interface Dcg {
  space_name?: string;
  fromtime?: string;
  totime?: string;
  cadences?: string[];
  primary_dimension?: string;
  goal_metric?: GraphMetric | null;
  driver_metrics?: GraphMetric[];
  guardrail_metrics?: GraphMetric[];
}

/**
 * A finalized graph has TWO faces and they are not interchangeable.
 *
 * `dcg_config` is what was DECLARED — names, units, targets, desired directions.
 * `context_data` is what was COMPUTED for the declared window — the same buckets
 * carrying a `value` each.
 *
 * Current figures must come from `context_data`, because that is the number the
 * surfaces already render: reading them from a fresh warehouse query instead would
 * let FACTS and the screen disagree about the same period, and the first thing
 * anyone would do with a judgment about MRR is check it against the MRR above it.
 * The warehouse is used only for what the graph does not store — the prior period
 * and the trend series.
 */
interface Graph {
  dcg_config?: Dcg;
  context_data?: Dcg | null;
}

/**
 * Whether a driver adds to the goal or subtracts from it.
 *
 * Taken from the graph's `desired_direction` rather than the metric's name: a
 * driver you want to go UP is one that adds to the goal, one you want DOWN
 * subtracts from it. Name-matching on "churn"/"contracted" would break the moment
 * a workflow names a subtractor something else.
 */
function kindOf(metric: GraphMetric): "add" | "subtract" {
  return (metric.desired_direction ?? "up").toLowerCase() === "down"
    ? "subtract"
    : "add";
}

/** Shares of a total, so a mover's split can be compared with the base's. */
function shares(values: Record<string, number>): Record<string, number> {
  const total = Object.values(values).reduce((a, b) => a + Math.abs(b), 0);
  if (total === 0) return {};
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, Math.abs(v) / total]),
  );
}

export async function assembleRevenueFacts(graph: Graph): Promise<RevenueFacts> {
  const declared: Dcg = graph.dcg_config ?? {};
  /* Falls back to the declarations when a graph is still testing and has no
     computed face — every value is then null, which reads as "not computed yet"
     rather than as a zero. */
  const computed: Dcg = graph.context_data ?? declared;

  const grain = (declared.cadences?.[0] ?? "monthly").replace(/ly$/, "");
  const from = declared.fromtime ?? "";
  const to = declared.totime ?? "";
  const dimension = declared.primary_dimension ?? "segment";
  const gaps: string[] = [];

  /** The computed value for a declared metric, matched by name. */
  const computedValue = (
    bucket: "goal_metric" | "driver_metrics" | "guardrail_metrics",
    name: string,
  ): number | null => {
    const face = computed[bucket];
    const list = Array.isArray(face) ? face : face ? [face] : [];
    const hit = list.find((m) => m?.name === name);
    const v = hit?.value;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };

  /* Widened three periods back so the forward read has a slope to look at and
     `prior_value` comes free — the skill's `coming` slot needs more than two
     points to call a trend adverse. */
  const trendFrom = shift(from, grain, -3);

  const goalMetric = declared.goal_metric;
  const drivers = declared.driver_metrics ?? [];
  const guardrailDecls = declared.guardrail_metrics ?? [];

  const EMPTY_SERIES = { points: [] as { period: string; value: number }[], failed: null };
  const EMPTY_SPLIT = { split: {} as Record<string, number>, failed: null };

  const [goalS, baseS, driverS, driverSp, guardrailS] = await Promise.all([
    goalMetric ? series(goalMetric.name, trendFrom, to, grain) : Promise.resolve(EMPTY_SERIES),
    goalMetric
      ? bySegment(goalMetric.name, from, to, grain, dimension)
      : Promise.resolve(EMPTY_SPLIT),
    Promise.all(drivers.map((d) => series(d.name, trendFrom, to, grain))),
    Promise.all(drivers.map((d) => bySegment(d.name, from, to, grain, dimension))),
    Promise.all(guardrailDecls.map((g) => series(g.name, trendFrom, to, grain))),
  ]);

  /* Collected so a warehouse outage is reported as one, not silently rendered as
     a month in which nothing moved. */
  const unreadable = new Set<string>();
  const note = (metric: string, failed: string | null) => {
    if (failed) unreadable.add(metric);
  };
  if (goalMetric) note(goalMetric.name, goalS.failed);
  note(`${goalMetric?.name ?? "goal"} by ${dimension}`, baseS.failed);
  drivers.forEach((d, i) => {
    note(d.name, driverS[i].failed);
    note(`${d.name} by ${dimension}`, driverSp[i].failed);
  });
  guardrailDecls.forEach((g, i) => note(g.name, guardrailS[i].failed));

  const goalSeries = goalS.points;
  const baseSplit = baseS.split;
  const driverSeries = driverS.map((r) => r.points);
  const driverSplits = driverSp.map((r) => r.split);
  const guardrailSeries = guardrailS.map((r) => r.points);

  const currentLabel = label(from, grain);
  const priorLabel = label(shift(from, grain, -1), grain);

  const at = (s: { period: string; value: number }[], periodLabel: string) =>
    s.find((p) => label(p.period, grain) === periodLabel)?.value ?? null;

  /* ---------- movements ---------- */

  const movements: FactsMovement[] = drivers.map((d, i) => ({
    name: d.name,
    metric: d.name,
    kind: kindOf(d),
    /* Current from the graph's computed face so it matches the bridge on screen;
       prior only from the warehouse, which is the one thing the graph lacks. */
    /* MAGNITUDE, never a signed value: `kind` already carries the direction, so a
       subtract holding -4539.6 would cancel itself out and read as a positive
       contribution in the waterfall and in "worsened vs prior_value". The
       warehouse returns churn negative; the contract wants |x| plus kind. */
    value: magnitude(computedValue("driver_metrics", d.name)),
    prior_value: magnitude(at(driverSeries[i], priorLabel)),
    by_segment: Object.fromEntries(
      Object.entries(driverSplits[i]).map(([k, v]) => [k, Math.abs(v)]),
    ),
  }));

  /* ---------- concentration ---------- */

  const baseShares = shares(baseSplit);
  const concentration: FactsConcentration[] = [];
  for (const m of movements) {
    const moverShares = shares(m.by_segment);
    /* The segment that leads THIS mover — over_index only means something for the
       dominant one; every other segment's index is noise. */
    const lead = Object.entries(moverShares).sort((a, b) => b[1] - a[1])[0];
    if (!lead) continue;
    const [segment, shareOfMover] = lead;
    const shareOfBase = baseShares[segment];
    if (typeof shareOfBase !== "number" || shareOfBase === 0) continue;
    concentration.push({
      movement: m.name,
      segment,
      share_of_mover: Number(shareOfMover.toFixed(4)),
      share_of_base: Number(shareOfBase.toFixed(4)),
      over_index: Number((shareOfMover / shareOfBase).toFixed(4)),
    });
  }

  /* ---------- guardrails ---------- */

  const guardrails: FactsGuardrail[] = guardrailDecls.map((g, i) => {
    const value = computedValue("guardrail_metrics", g.name);
    const prior = at(guardrailSeries[i], priorLabel);

    /* Only when the graph DECLARES a direction. Guessing "up" would call
       burn_multiple falling from 0.24 to 0 a worsening, when a lower burn
       multiple is better — an inverted verdict is worse than no verdict. */
    let vs: FactsGuardrail["vs_prior"] = null;
    const declaredDirection = g.desired_direction ?? null;
    if (value !== null && prior !== null && declaredDirection) {
      const better = declaredDirection.toLowerCase() === "down" ? -1 : 1;
      const delta = (value - prior) * better;
      vs = delta === 0 ? "flat" : delta > 0 ? "improving" : "worsening";
    }

    return {
      name: g.name,
      value,
      unit: g.unit ?? null,
      threshold: g.target ?? null,
      direction: g.desired_direction ?? null,
      status: null,
      status_basis:
        "no threshold authored on the context graph (guardrail_metrics[].target is null), so no breach verdict exists",
      prior,
      vs_prior: vs,
    };
  });

  if (guardrails.length > 0) {
    gaps.push(
      `guardrails[].status is null for all ${guardrails.length} guardrails: no target/threshold is authored on the graph, so no breach verdict exists and the skill's tone rule has no severity input.`,
    );
  }
  if (goalMetric && (goalMetric.target ?? null) === null) {
    gaps.push(
      "goal.target is null: the graph declares no plan line, so goal-vs-target is unavailable and the tone rule loses that half of its input.",
    );
  }
  if (guardrailDecls.every((g) => !g.desired_direction)) {
    gaps.push(
      "guardrails declare no desired_direction, so vs_prior is null too: without knowing which way is good, a move cannot be called improving or worsening. burn_multiple is the clear case — 0.24 to 0 is better, not worse.",
    );
  }
  if (unreadable.size > 0) {
    gaps.push(
      `WAREHOUSE UNREADABLE for ${unreadable.size} read(s): ${[...unreadable].join(", ")}. ` +
        "Their series and splits are EMPTY BECAUSE THE QUERY FAILED, not because the period had no activity. " +
        "Do not read a zero or a flat trend from any of these.",
    );
  }
  gaps.push(
    "act_candidates is empty: no per-entity risk signal (usage_drop / seat_limit / renewal_soon) or value_at_risk exists in the warehouse. The act slot has nothing to rank.",
  );
  gaps.push("leading is null: Revenue declares no leading indicator, as the skill expects.");

  /* ---------- trend, keyed by the metric the skill will name ---------- */

  const trend: RevenueFacts["trend"] = {};
  if (goalMetric) trend[goalMetric.name] = goalSeries;
  drivers.forEach((d, i) => {
    trend[d.name] = driverSeries[i];
  });
  guardrailDecls.forEach((g, i) => {
    trend[g.name] = guardrailSeries[i];
  });

  return {
    workflow: declared.space_name ?? "revenue_engine",
    shape: "bridge",
    period: { current: currentLabel, prior: priorLabel, grain },
    goal: {
      metric: goalMetric?.name ?? "",
      value: goalMetric ? computedValue("goal_metric", goalMetric.name) : null,
      unit: goalMetric?.unit ?? null,
      target: goalMetric?.target ?? null,
      prior: goalMetric ? at(goalSeries, priorLabel) : null,
      /* The graph carries no variance band for the goal, so the recipe's
         conditional `spread` atom stays untriggered rather than guessed. */
      variance_flagged: false,
    },
    guardrails,
    movements,
    /* Shares, not absolutes: the contract defines this as "each segment's share
       of the book", and it is the denominator of over_index. Absolutes are kept
       beside it so a reader can trace the share back to a figure. */
    base_by_segment: Object.fromEntries(
      Object.entries(baseShares).map(([k, v]) => [k, Number(v.toFixed(4))]),
    ),
    base_by_segment_absolute: baseSplit,
    concentration,
    trend,
    leading: null,
    act_candidates: [],
    gaps,
  };
}
