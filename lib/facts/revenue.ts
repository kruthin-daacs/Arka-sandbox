

import { isFailure, listMetrics, runInsight, type MetricQuery } from "../context/client.ts";


export interface FactsPeriod {
  current: string;
  prior: string | null;
  grain: string;
}


export interface FactsActCandidate {
  entity: string;
  signal: string;
  signal_name: string;
  signal_metric: string;
  signal_value: number;
  signal_threshold: number;
  value_at_risk: number | null;
}

export interface FactsVelocity {
  metric: string;
  // "accelerating" | "decelerating" | "stable" from the B3 atom, or null when
  // the read failed — never inferred from the points here.
  verdict: string | null;
  // Which way this metric is supposed to move, off the graph.
  desired_direction: string | null;
  // Whether the bend runs against the desired direction. Decided here rather
  // than left to the skill: it is a deterministic join of verdict against
  // desired_direction, and asking the model to make it produced a different
  // answer on identical facts run to run. null = undecidable (no verdict, or no
  // declared direction) and must not be read as "not adverse".
  adverse: boolean | null;
  confidence: string | null;
  rate_per_period: number | null;
  early_half_avg_delta: number | null;
  late_half_avg_delta: number | null;
  basis: string;
}

export interface FactsLeading {
  name: string;
  leads: string | null;
  unit: string | null;
  value: number | null;
  prior: number | null;
  series: { period: string; value: number }[];
}

export interface FactsGuardrail {
  name: string;
  value: number | null;
  unit: string | null;
  threshold: number | null;
  direction: string | null;
  status: null | "nominal" | "watchful" | "critical";
  status_basis?: string;
  prior: number | null;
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
  // null = the scan could not run (see gaps), not "checked and found none".
  outlier: boolean | null;
}

export interface FactsSpread {
  dimension: string;
  level: string | null;
  coefficient_of_variation: number | null;
  min: number | null;
  max: number | null;
  avg: number | null;
  basis: string;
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
    spread: FactsSpread | null;
  };
  guardrails: FactsGuardrail[];
  movements: FactsMovement[];
  base_by_segment: Record<string, number>;
  base_by_segment_absolute: Record<string, number>;
  concentration: FactsConcentration[];
  trend: Record<string, { period: string; value: number }[]>;
  velocity: Record<string, FactsVelocity>;
  leading: FactsLeading | null;
  act_candidates: FactsActCandidate[];
  gaps: string[];
}


const GRAIN_MONTHS: Record<string, number> = { month: 1, quarter: 3 };

function shift(iso: string, grain: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (grain === "week") d.setUTCDate(d.getUTCDate() + n * 7);
  else if (grain === "day") d.setUTCDate(d.getUTCDate() + n);
  else d.setUTCMonth(d.getUTCMonth() + n * (GRAIN_MONTHS[grain] ?? 1));
  return d.toISOString().slice(0, 10);
}

function label(iso: string, grain: string): string {
  return grain === "month" ? iso.slice(0, 7) : iso;
}


type Row = Record<string, unknown>;


async function query(q: MetricQuery): Promise<{ rows: Row[]; failed: string | null }> {
  const result = await runInsight(q);
  if (isFailure(result)) return { rows: [], failed: result.error };
  const data = (result as { data?: unknown }).data;
  return { rows: Array.isArray(data) ? (data as Row[]) : [], failed: null };
}

const magnitude = (v: number | null): number | null => (v === null ? null : Math.abs(v));

const numberAt = (row: Row | undefined, key: string): number | null => {
  const v = row?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};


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


// How widely a metric is spread across a slice. `variance_flagged` used to be a
// hardcoded false, which the facts schema warns is NOT the same as a band that
// was checked and found tight — and it left the recipe's conditional `spread`
// atom permanently unreachable.
async function spreadOf(
  metric: string,
  from: string,
  to: string,
  grain: string,
  dimension: string,
): Promise<{ spread: FactsSpread | null; failed: string | null }> {
  const result = await runInsight({
    insight_type: "variance",
    from_time: from,
    to_time: to,
    timegrain: grain,
    metric,
    dimension,
  });
  if (isFailure(result)) return { spread: null, failed: result.error };

  const r = result as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    spread: {
      dimension,
      level: typeof r.variance_level === "string" ? r.variance_level : null,
      coefficient_of_variation: num(r.coefficient_of_variation),
      min: num(r.min),
      max: num(r.max),
      avg: num(r.avg),
      basis: `C3 variance of ${metric} across ${dimension} over ${from}..${to}`,
    },
    failed: null,
  };
}

// Which slice members sit outside the pack. The atom refuses on a small
// population and says so in `note` — that refusal is reported, not silently
// read as "no outliers".
async function outliersOf(
  metric: string,
  from: string,
  to: string,
  grain: string,
  dimension: string,
): Promise<{ present: boolean | null; members: string[]; note: string | null; failed: string | null }> {
  const result = await runInsight({
    insight_type: "outliers",
    from_time: from,
    to_time: to,
    timegrain: grain,
    metric,
    dimension,
  });
  if (isFailure(result)) return { present: null, members: [], note: null, failed: result.error };

  const r = result as Record<string, unknown>;
  const note = typeof r.note === "string" ? r.note : null;
  const rows = Array.isArray(r.outliers) ? (r.outliers as Record<string, unknown>[]) : [];
  const members = rows
    .map((row) => row?.[dimension])
    .filter((v): v is string => typeof v === "string");
  // A note means the scan declined to run, so "no outliers" is unknown, not false.
  const present = note ? null : r.outliers_present === true;
  return { present, members, note, failed: null };
}

// Which way a metric is bending, and how surely. The skill's `coming` rule has
// always had a no-leading-signal path — "read trend for the lead mover: adverse
// slope beyond a small threshold" — but it was being handed raw points and left
// to eyeball the slope. This gives it the engine's verdict instead.
async function velocityOf(
  metric: string,
  from: string,
  to: string,
  grain: string,
  desiredDirection: string | null,
): Promise<{ velocity: FactsVelocity | null; failed: string | null }> {
  const result = await runInsight({
    insight_type: "velocity",
    from_time: from,
    to_time: to,
    timegrain: grain,
    metric,
  });
  if (isFailure(result)) return { velocity: null, failed: result.error };

  const r = result as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const verdict = str(r.velocity);
  const wants = desiredDirection?.toLowerCase() ?? null;

  let adverse: boolean | null;
  if (verdict === null || wants === null) {
    adverse = null; // nothing to judge against
  } else if (verdict === "stable") {
    adverse = false;
  } else if (wants === "down") {
    adverse = verdict === "accelerating";
  } else {
    adverse = verdict === "decelerating";
  }

  return {
    velocity: {
      metric,
      verdict,
      desired_direction: desiredDirection ?? null,
      adverse,
      confidence: str(r.confidence),
      rate_per_period: num(r.rate_value),
      early_half_avg_delta: num(r.early_half_avg_delta),
      late_half_avg_delta: num(r.late_half_avg_delta),
      basis: `B3 velocity of ${metric} over ${from}..${to} at ${grain} grain`,
    },
    failed: null,
  };
}

interface GraphMetric {
  name: string;
  unit?: string | null;
  target?: number | null;
  value?: number | null;
  desired_direction?: string | null;
}


interface Dcg {
  space_name?: string | null;
  fromtime?: string | null;
  totime?: string | null;
  cadences?: string[];
  primary_dimension?: string | null;
  goal_metric?: GraphMetric | null;
  driver_metrics?: GraphMetric[];
  guardrail_metrics?: GraphMetric[];
  leading_metrics?: { name: string; leads?: string | null; unit?: string | null }[];
  act_rules?: {
    entity_dimension: string;
    value_metric: string;
    signals?: {
      name: string;
      metric: string;
      comparator: string;
      threshold: number;
      label?: string | null;
    }[];
  } | null;
}


interface Graph {
  dcg_config?: Dcg;
  context_data?: Dcg | null;
}


function kindOf(metric: GraphMetric): "add" | "subtract" {
  return (metric.desired_direction ?? "up").toLowerCase() === "down"
    ? "subtract"
    : "add";
}

function shares(values: Record<string, number>): Record<string, number> {
  const total = Object.values(values).reduce((a, b) => a + Math.abs(b), 0);
  if (total === 0) return {};
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, Math.abs(v) / total]),
  );
}

export async function assembleRevenueFacts(graph: Graph): Promise<RevenueFacts> {
  const declared: Dcg = graph.dcg_config ?? {};

  const computed: Dcg = graph.context_data ?? declared;

  const grain = (declared.cadences?.[0] ?? "monthly").replace(/ly$/, "");
  const from = declared.fromtime ?? "";
  const to = declared.totime ?? "";
  const dimension = declared.primary_dimension ?? "segment";
  const gaps: string[] = [];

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


  const trendFrom = shift(from, grain, -3);

  const goalMetric = declared.goal_metric;
  const drivers = declared.driver_metrics ?? [];
  const guardrailDecls = declared.guardrail_metrics ?? [];
  const leadingDecls = declared.leading_metrics ?? [];

  const EMPTY_SERIES = { points: [] as { period: string; value: number }[], failed: null };
  const EMPTY_SPLIT = { split: {} as Record<string, number>, failed: null };

  // Two waves, not one: the splits must be scoped to the period the series
  // resolves to, so they cannot be fetched until that period is known.
  const [goalS, driverS, guardrailS, leadingS, goalVel, driverVel] = await Promise.all([
    goalMetric ? series(goalMetric.name, trendFrom, to, grain) : Promise.resolve(EMPTY_SERIES),
    Promise.all(drivers.map((d) => series(d.name, trendFrom, to, grain))),
    Promise.all(guardrailDecls.map((g) => series(g.name, trendFrom, to, grain))),
    Promise.all(leadingDecls.map((l) => series(l.name, trendFrom, to, grain))),
    goalMetric
      // A goal has no declared direction; it is always meant to rise.
      ? velocityOf(goalMetric.name, trendFrom, to, grain, "up")
      : Promise.resolve({ velocity: null, failed: null }),
    Promise.all(
      drivers.map((d) => velocityOf(d.name, trendFrom, to, grain, d.desired_direction ?? null)),
    ),
  ]);

  // Keyed by metric so the skill can look up the lead mover it just chose.
  const velocity: Record<string, FactsVelocity> = {};
  const velocityUnread: string[] = [];
  for (const entry of [
    ...(goalMetric ? [{ name: goalMetric.name, read: goalVel }] : []),
    ...drivers.map((d, i) => ({ name: d.name, read: driverVel[i] })),
  ]) {
    if (entry.read.velocity) velocity[entry.name] = entry.read.velocity;
    else velocityUnread.push(entry.name);
  }


  const unreadable = new Set<string>();
  const note = (metric: string, failed: string | null) => {
    if (failed) unreadable.add(metric);
  };
  if (goalMetric) note(goalMetric.name, goalS.failed);
  drivers.forEach((d, i) => note(d.name, driverS[i].failed));
  guardrailDecls.forEach((g, i) => note(g.name, guardrailS[i].failed));

  const goalSeries = goalS.points;
  const driverSeries = driverS.map((r) => r.points);
  const guardrailSeries = guardrailS.map((r) => r.points);

  const at = (s: { period: string; value: number }[], periodLabel: string) =>
    s.find((p) => label(p.period, grain) === periodLabel)?.value ?? null;

  // The graph's window can span many cadence periods — 2026-01-01 → 2026-06-30
  // at a monthly cadence is six. "This period" is the LATEST one in that window,
  // not its first. Derive it from the series rather than from `to`, so it lands
  // on a real period start at any grain.
  const inWindow = (iso: string) => iso >= from && iso <= to;
  const anySeries =
    [goalSeries, ...driverSeries, ...guardrailSeries].find((serie) =>
      serie.some((point) => inWindow(point.period)),
    ) ?? [];
  const windowPoints = anySeries.filter((point) => inWindow(point.period));
  const currentIso = windowPoints.length ? windowPoints[windowPoints.length - 1].period : from;

  const currentLabel = label(currentIso, grain);
  const priorLabel = label(shift(currentIso, grain, -1), grain);

  // Wave 2 — splits for the CURRENT period only. Querying from..to would return
  // the whole-window aggregate, which would not sum to the period's headline.
  const dayBefore = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  const periodEndRaw = dayBefore(shift(currentIso, grain, 1));
  const periodEnd = periodEndRaw > to ? to : periodEndRaw;

  const [baseS, driverSp, goalSpread, moverOutliers] = await Promise.all([
    goalMetric
      ? bySegment(goalMetric.name, currentIso, periodEnd, grain, dimension)
      : Promise.resolve(EMPTY_SPLIT),
    Promise.all(drivers.map((d) => bySegment(d.name, currentIso, periodEnd, grain, dimension))),
    goalMetric
      ? spreadOf(goalMetric.name, currentIso, periodEnd, grain, dimension)
      : Promise.resolve({ spread: null, failed: null }),
    Promise.all(
      drivers.map((d) => outliersOf(d.name, currentIso, periodEnd, grain, dimension)),
    ),
  ]);

  note(`${goalMetric?.name ?? "goal"} by ${dimension}`, baseS.failed);
  drivers.forEach((d, i) => note(`${d.name} by ${dimension}`, driverSp[i].failed));

  const baseSplit = baseS.split;
  const driverSplits = driverSp.map((r) => r.split);

  // context_data's figures are aggregates over the WHOLE window, so they are not
  // comparable against a single prior period. Read the period value from the
  // series; fall back to the persisted aggregate only when the warehouse is
  // unreadable — and record that, because the two are different units of time.
  const aggregateFallbacks: string[] = [];
  const periodValue = (
    serie: { period: string; value: number }[],
    persisted: number | null,
    what: string,
  ): number | null => {
    const point = at(serie, currentLabel);
    if (point !== null) return point;
    if (persisted !== null) {
      aggregateFallbacks.push(what);
      return persisted;
    }
    return null;
  };


  const movements: FactsMovement[] = drivers.map((d, i) => ({
    name: d.name,
    metric: d.name,
    kind: kindOf(d),


    value: magnitude(
      periodValue(driverSeries[i], computedValue("driver_metrics", d.name), d.name),
    ),
    prior_value: magnitude(at(driverSeries[i], priorLabel)),
    by_segment: Object.fromEntries(
      Object.entries(driverSplits[i]).map(([k, v]) => [k, Math.abs(v)]),
    ),
  }));


  // A share-of-total only means something for a metric you can add up. arpu is
  // `mrr / active_paid_seats` and nrr is a ratio — summing them across segments
  // produces a number with no interpretation, so no share can be taken from it.
  // `simple` metrics are SUM/COUNT aggregates; `derived` ones are formulas.
  const catalogue = await listMetrics();
  const metricType = new Map(
    isFailure(catalogue) ? [] : catalogue.map((m) => [m.name, m.type]),
  );
  const isAdditive = (name: string) => metricType.get(name) === "simple";

  const nonAdditive: string[] = [];

  const outlierByMetric = new Map(
    drivers.map((d, i) => [d.name, moverOutliers[i]]),
  );

  const baseShares = shares(baseSplit);
  const concentration: FactsConcentration[] = [];
  for (const m of movements) {
    if (!isAdditive(m.metric)) {
      if (Object.keys(m.by_segment).length > 0) nonAdditive.push(m.metric);
      continue;
    }
    const moverShares = shares(m.by_segment);

    const lead = Object.entries(moverShares).sort((a, b) => b[1] - a[1])[0];
    if (!lead) continue;
    const [segment, shareOfMover] = lead;
    const shareOfBase = baseShares[segment];
    if (typeof shareOfBase !== "number" || shareOfBase === 0) continue;
    const scan = outlierByMetric.get(m.metric);
    concentration.push({
      movement: m.name,
      segment,
      share_of_mover: Number(shareOfMover.toFixed(4)),
      share_of_base: Number(shareOfBase.toFixed(4)),
      over_index: Number((shareOfMover / shareOfBase).toFixed(4)),
      outlier: scan?.present === null || scan?.present === undefined
        ? null
        : scan.present && scan.members.includes(segment),
    });
  }


  const guardrails: FactsGuardrail[] = guardrailDecls.map((g, i) => {
    const value = periodValue(
      guardrailSeries[i],
      computedValue("guardrail_metrics", g.name),
      g.name,
    );
    const prior = at(guardrailSeries[i], priorLabel);


    let vs: FactsGuardrail["vs_prior"] = null;
    const declaredDirection = g.desired_direction ?? null;
    if (value !== null && prior !== null && declaredDirection) {
      const better = declaredDirection.toLowerCase() === "down" ? -1 : 1;
      const delta = (value - prior) * better;
      vs = delta === 0 ? "flat" : delta > 0 ? "improving" : "worsening";
    }


    let status: FactsGuardrail["status"] = null;
    let basis: string;
    const threshold = g.target ?? null;

    if (threshold === null) {
      basis = "no threshold authored on the context graph (guardrail_metrics[].target is null), so no breach verdict exists";
    } else if (declaredDirection === null) {
      basis = `threshold ${threshold} is authored but desired_direction is not, so which side of it is a breach is undeclared and no verdict can be reached`;
    } else if (value === null) {
      basis = `threshold ${threshold} is authored but the metric did not compute, so there is nothing to compare against it`;
    } else {
      const wantHigher = declaredDirection.toLowerCase() !== "down";
      const met = wantHigher ? value >= threshold : value <= threshold;
      status = met ? "nominal" : "critical";
      basis =
        `${value} vs authored threshold ${threshold} (${wantHigher ? "higher" : "lower"} is better) — ` +
        `${met ? "met" : "breached"}. Only one threshold is authored, so this guardrail can read ` +
        `nominal or critical and never watchful.`;
    }

    return {
      name: g.name,
      value,
      unit: g.unit ?? null,
      threshold,
      direction: declaredDirection,
      status,
      status_basis: basis,
      prior,
      vs_prior: vs,
    };
  });

  const unjudged = guardrails.filter((g) => g.status === null);
  if (unjudged.length > 0) {
    gaps.push(
      `guardrails[].status is null for ${unjudged.length} of ${guardrails.length} guardrails (${unjudged
        .map((g) => g.name)
        .join(", ")}): see each one's status_basis. The skill's tone rule loses severity input for those.`,
    );
  }
  if (guardrails.length > 0 && unjudged.length === 0) {
    gaps.push(
      "guardrails can read nominal or critical only: the graph authors one threshold each and no warn band, so `watchful` is unreachable and the tone rule has two levels rather than three.",
    );
  }
  if (goalMetric && (goalMetric.target ?? null) === null) {
    gaps.push(
      "goal.target is null: the graph declares no plan line, so goal-vs-target is unavailable and the tone rule loses that half of its input.",
    );
  }
  if (guardrailDecls.length > 0 && guardrailDecls.every((g) => !g.desired_direction)) {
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


  const actRules = declared.act_rules ?? null;
  const actCandidates: FactsActCandidate[] = [];

  if (actRules === null) {
    gaps.push(
      "act_candidates is empty because the graph authors no act_rules — the field does not exist " +
        "on the backend's DcgConfig, and the per-entity risk signals that would fill it (usage " +
        "drop, seat limit, renewal date, value at risk) come from the ML signals layer, which is " +
        "out of scope for now. The `act` slot is UNDER DEVELOPMENT and will populate once those " +
        "signals land. Empty here means the input does not exist, not that the period was quiet.",
    );
  } else {
    const signals = actRules.signals ?? [];
    const [exposure, ...signalSplits] = await Promise.all([
      bySegment(actRules.value_metric, from, to, grain, actRules.entity_dimension),
      ...signals.map((sig) =>
        bySegment(sig.metric, from, to, grain, actRules.entity_dimension),
      ),
    ]);

    const failedReads: string[] = [];
    if (exposure.failed) failedReads.push(actRules.value_metric);
    signals.forEach((sig, i) => {
      if (signalSplits[i]?.failed) failedReads.push(sig.metric);
    });


    const claimed = new Set<string>();
    signals.forEach((sig, i) => {
      const split = signalSplits[i]?.split ?? {};
      const below = sig.comparator.toLowerCase() !== "above";
      for (const [entity, value] of Object.entries(split)) {
        if (claimed.has(entity)) continue;
        const tripped = below ? value < sig.threshold : value > sig.threshold;
        if (!tripped) continue;
        claimed.add(entity);
        actCandidates.push({
          entity,
          signal: sig.label ?? sig.name,
          signal_name: sig.name,
          signal_metric: sig.metric,
          signal_value: value,
          signal_threshold: sig.threshold,
          value_at_risk: exposure.split[entity] ?? null,
        });
      }
    });


    actCandidates.sort((a, b) => (b.value_at_risk ?? 0) - (a.value_at_risk ?? 0));

    if (failedReads.length > 0) {
      gaps.push(
        `act_candidates is INCOMPLETE: the read(s) for ${failedReads.join(", ")} failed, so entities that would have tripped those rules are missing. This is not a short list, it is a partial one.`,
      );
    } else if (actCandidates.length === 0) {
      gaps.push(
        `act_candidates is empty and that is a finding: ${signals.length} rule(s) are authored (${signals
          .map((x) => x.name)
          .join(", ")}) and no entity tripped any of them this period.`,
      );
    }
  }


  const leadingDecl = leadingDecls[0] ?? null;
  const leadingSeries = leadingDecl ? (leadingS[0]?.points ?? []) : [];
  const leading: FactsLeading | null = leadingDecl
    ? {
        name: leadingDecl.name,
        leads: leadingDecl.leads ?? null,
        unit: leadingDecl.unit ?? null,
        value: at(leadingSeries, currentLabel),
        prior: at(leadingSeries, priorLabel),
        series: leadingSeries,
      }
    : null;

  if (leadingDecl) note(leadingDecl.name, leadingS[0]?.failed ?? null);

  if (leading === null) {
    gaps.push(
      "leading is null: the graph authors no leading_metrics, so nothing forward-looking is grounded and the skill's `coming` slot must stay descriptive.",
    );
  } else if (leading.series.length < 3) {
    gaps.push(
      `leading (${leading.name}) has only ${leading.series.length} point(s): a slope needs at least three, so it may name the signal but must not read a direction from it.`,
    );
  }
  if (leadingDecls.length > 1) {
    gaps.push(
      `${leadingDecls.length} leading_metrics are authored but the bridge recipe has one leading-signal slot, so only "${leadingDecl?.name}" is carried.`,
    );
  }


  const trend: RevenueFacts["trend"] = {};
  if (goalMetric) trend[goalMetric.name] = goalSeries;
  drivers.forEach((d, i) => {
    trend[d.name] = driverSeries[i];
  });
  guardrailDecls.forEach((g, i) => {
    trend[g.name] = guardrailSeries[i];
  });

  if (leadingDecl) trend[leadingDecl.name] = leadingSeries;

  const goalValueForPeriod = goalMetric
    ? periodValue(goalSeries, computedValue("goal_metric", goalMetric.name), goalMetric.name)
    : null;

  if (nonAdditive.length > 0) {
    gaps.push(
      `no concentration is reported for ${[...new Set(nonAdditive)].join(", ")}: ` +
        `${nonAdditive.length === 1 ? "it is" : "they are"} ratio metric(s), so segment ` +
        `values do not sum to the total and no share-of-movement can be taken from them. ` +
        `This is not a missing read — the figure does not exist.`,
    );
  }

  if (goalMetric && !goalSpread.spread) {
    gaps.push(
      `goal.variance_flagged is false because the spread of ${goalMetric.name} across ` +
        `${dimension} could NOT be measured (${goalSpread.failed ?? "the variance atom returned nothing"}). ` +
        `That is not the same as a spread that was checked and found tight, and the recipe's ` +
        `conditional \`spread\` atom stays dark either way.`,
    );
  }

  const unscanned = drivers
    .map((d, i) => ({ name: d.name, scan: moverOutliers[i] }))
    .filter((x) => x.scan.present === null);
  if (unscanned.length > 0) {
    const why = unscanned[0].scan.note ?? unscanned[0].scan.failed ?? "the scan returned nothing";
    gaps.push(
      `no outlier verdict for ${unscanned.map((x) => x.name).join(", ")} across ${dimension}: ${why}. ` +
        `concentration[].outlier is null for those, which means UNKNOWN — do not read it as "no outlier".`,
    );
  }

  if (velocityUnread.length > 0) {
    gaps.push(
      `no velocity verdict for ${velocityUnread.join(", ")}: the slope could not be read, ` +
        `so \`coming\` has no grounded direction for those and must not infer one from the ` +
        `raw trend points.`,
    );
  }

  const fellBack = [...new Set(aggregateFallbacks)];
  if (fellBack.length > 0) {
    gaps.push(
      `the series could not be read for ${fellBack.length} metric(s) ` +
        `(${fellBack.join(", ")}), so their value falls back to the ` +
        `context graph's figure for the WHOLE window ${from}..${to}, while prior remains a ` +
        `single ${grain}. Those two are different units of time — do not read a change between them.`,
    );
  }

  return {
    workflow: declared.space_name ?? "revenue_engine",
    shape: "bridge",
    period: { current: currentLabel, prior: priorLabel, grain },
    goal: {
      metric: goalMetric?.name ?? "",
      value: goalValueForPeriod,
      unit: goalMetric?.unit ?? null,
      target: goalMetric?.target ?? null,
      prior: goalMetric ? at(goalSeries, priorLabel) : null,

      // Grounded in C3, not assumed. `high` spread across the primary slice is
      // what makes the goal worth breaking apart, and it is the only thing that
      // fires the recipe's conditional `spread` atom.
      variance_flagged: goalSpread.spread?.level === "high",
      spread: goalSpread.spread,
    },
    guardrails,
    movements,

    base_by_segment: Object.fromEntries(
      Object.entries(baseShares).map(([k, v]) => [k, Number(v.toFixed(4))]),
    ),
    base_by_segment_absolute: baseSplit,
    concentration,
    trend,
    velocity,
    leading,
    act_candidates: actCandidates,
    gaps,
  };
}
