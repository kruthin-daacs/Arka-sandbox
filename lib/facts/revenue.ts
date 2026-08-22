

import { isFailure, runInsight, type MetricQuery } from "../context/client.ts";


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
  base_by_segment: Record<string, number>;
  base_by_segment_absolute: Record<string, number>;
  concentration: FactsConcentration[];
  trend: Record<string, { period: string; value: number }[]>;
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

  const [goalS, baseS, driverS, driverSp, guardrailS, leadingS] = await Promise.all([
    goalMetric ? series(goalMetric.name, trendFrom, to, grain) : Promise.resolve(EMPTY_SERIES),
    goalMetric
      ? bySegment(goalMetric.name, from, to, grain, dimension)
      : Promise.resolve(EMPTY_SPLIT),
    Promise.all(drivers.map((d) => series(d.name, trendFrom, to, grain))),
    Promise.all(drivers.map((d) => bySegment(d.name, from, to, grain, dimension))),
    Promise.all(guardrailDecls.map((g) => series(g.name, trendFrom, to, grain))),

    Promise.all(leadingDecls.map((l) => series(l.name, trendFrom, to, grain))),
  ]);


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


  const movements: FactsMovement[] = drivers.map((d, i) => ({
    name: d.name,
    metric: d.name,
    kind: kindOf(d),


    value: magnitude(computedValue("driver_metrics", d.name)),
    prior_value: magnitude(at(driverSeries[i], priorLabel)),
    by_segment: Object.fromEntries(
      Object.entries(driverSplits[i]).map(([k, v]) => [k, Math.abs(v)]),
    ),
  }));


  const baseShares = shares(baseSplit);
  const concentration: FactsConcentration[] = [];
  for (const m of movements) {
    const moverShares = shares(m.by_segment);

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


  const guardrails: FactsGuardrail[] = guardrailDecls.map((g, i) => {
    const value = computedValue("guardrail_metrics", g.name);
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
      "act_candidates is empty because the graph authors no act_rules: this space models no per-entity risk, which is different from a quiet period.",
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

      variance_flagged: false,
    },
    guardrails,
    movements,

    base_by_segment: Object.fromEntries(
      Object.entries(baseShares).map(([k, v]) => [k, Number(v.toFixed(4))]),
    ),
    base_by_segment_absolute: baseSplit,
    concentration,
    trend,
    leading,
    act_candidates: actCandidates,
    gaps,
  };
}
