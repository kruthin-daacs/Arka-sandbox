/**
 * Reading a context graph, without hardcoding anything about a workspace.
 *
 * This is the rule the whole sandbox hangs on: THE MODEL IS READ OFF THE GRAPH,
 * NEVER TYPED IN HERE. The two workspaces in play name the same ideas
 * differently — the deployed one calls a funnel stage
 * `step_dashboard_viewed_users`, the context_intelligence working tree calls it
 * `users_entered_step_dashboard_viewed` — and the deployed one models a single
 * `funnel` where the working tree models named `funnels`. An app that spelled
 * either of those out in TypeScript would be a second copy of a model that
 * already exists, and it could only ever be as right as whoever transcribed it.
 *
 * So: every metric name, stage, dimension and period Arka draws comes from
 * `dcg_config` / `context_data`. Swapping the backend to a rebuilt workspace is
 * then a .env change, not a port.
 */
import type {
  ContextGraph,
  DcgConfig,
  DriverMetric,
  FunnelStage,
  GuardrailMetric,
} from "./types.ts";

/** A funnel, always named, whichever shape the backend sent. */
export interface NamedFunnel {
  key: string;
  stages: FunnelStage[];
  expectedRates: (number | null)[] | null;
}

/**
 * The name a single, unnamed funnel is given.
 *
 * The deployed backend's graph has one funnel and no name for it. Arka's funnel
 * track needs a key, and inventing "default" would put a word on screen that
 * exists nowhere in the model. `primary` says what it is — the one funnel this
 * space runs — and reads correctly next to a real named funnel if a rebuilt
 * backend later adds `sales_led` beside it.
 */
export const SOLE_FUNNEL_KEY = "primary";

/**
 * Normalise both funnel shapes to one.
 *
 * Order matters: `funnels` (the named, newer shape) wins when both are present,
 * because a backend that has migrated will send the named form and may leave
 * the legacy key as an empty vestige.
 */
export function namedFunnels(source: DcgConfig | null | undefined): NamedFunnel[] {
  if (!source) return [];

  const rates = source.expected_rates;

  if (source.funnels && Object.keys(source.funnels).length) {
    const byName = (rates && !Array.isArray(rates) ? rates : {}) as Record<
      string,
      (number | null)[]
    >;
    return Object.entries(source.funnels).map(([key, stages]) => ({
      key,
      stages: stages ?? [],
      expectedRates: byName[key] ?? null,
    }));
  }

  if (source.funnel && source.funnel.length) {
    return [
      {
        key: SOLE_FUNNEL_KEY,
        stages: source.funnel,
        expectedRates: Array.isArray(rates) ? rates : null,
      },
    ];
  }

  return [];
}

/**
 * The computed side of a graph, falling back to the declared side.
 *
 * `context_data` is what finalizing persisted — it carries the figures. It is
 * absent on a `testing` graph, and reading straight through to `dcg_config`
 * there gives the structure with null values, which every caller below already
 * handles, rather than an empty screen.
 */
export function computed(graph: ContextGraph): DcgConfig {
  return graph.context_data ?? graph.dcg_config;
}

/** Ordered stage metrics for one funnel — what an H1/H2/H3 query needs. */
export function funnelMetrics(graph: ContextGraph, key?: string): string[] {
  const funnels = namedFunnels(graph.dcg_config);
  const chosen = key ? funnels.find((f) => f.key === key) : funnels[0];
  return (chosen?.stages ?? []).map((s) => s.metric);
}

/** Expected per-stage conversion for one funnel, positionally aligned to its stages. */
export function funnelExpectedRates(
  graph: ContextGraph,
  key?: string,
): (number | null)[] | null {
  const funnels = namedFunnels(graph.dcg_config);
  const chosen = key ? funnels.find((f) => f.key === key) : funnels[0];
  return chosen?.expectedRates ?? null;
}

/**
 * Every metric the graph names, in the order a build plan would read them:
 * goal, drivers, levers, guardrails, then funnel stages. Used to decide which
 * of the workspace's metrics the model scope marks as `used`.
 */
export function allMetricNames(graph: ContextGraph): string[] {
  const cfg = graph.dcg_config;
  const names: string[] = [];
  if (cfg.goal_metric?.name) names.push(cfg.goal_metric.name);
  for (const bucket of [
    cfg.driver_metrics,
    cfg.input_lever_metrics,
    cfg.guardrail_metrics,
  ]) {
    for (const m of bucket ?? []) if (m?.name) names.push(m.name);
  }
  for (const f of namedFunnels(cfg)) {
    for (const s of f.stages) if (s.metric) names.push(s.metric);
  }
  return [...new Set(names)];
}

/** Dimension names the graph declares, primary first — the slices a plan can re-point at. */
export function dimensionNames(graph: ContextGraph): string[] {
  const cfg = graph.dcg_config;
  const all = Object.keys(cfg.dimensions ?? {});
  const primary = cfg.primary_dimension;
  if (!primary || !all.includes(primary)) return all;
  return [primary, ...all.filter((d) => d !== primary)];
}

/** The members of one dimension, as persisted on the finalized graph. */
export function dimensionMembers(graph: ContextGraph, dimension: string): string[] {
  return computed(graph).dimensions?.[dimension] ?? [];
}

/**
 * The graph's own window. Every figure on `context_data` was computed for this
 * period, so a screen labelled with any other period would be lying about
 * numbers it is reading straight off the graph.
 */
export function graphWindow(graph: ContextGraph): { fromtime: string; totime: string } | null {
  const cfg = graph.dcg_config;
  if (!cfg.fromtime || !cfg.totime) return null;
  return { fromtime: cfg.fromtime, totime: cfg.totime };
}

const CADENCE_TO_GRAIN: Record<string, string> = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  yearly: "year",
  annual: "year",
};

/** The graph's cadence as a timegrain — the same mapping run_skill applies. */
export function graphGrain(graph: ContextGraph): string {
  const cadence = (graph.dcg_config.cadences ?? ["monthly"])[0];
  return CADENCE_TO_GRAIN[cadence] ?? "month";
}

/** The first cadence, as declared — the word the period chip prints. */
export function graphCadence(graph: ContextGraph): string {
  return (graph.dcg_config.cadences ?? ["monthly"])[0];
}

/* ---------- value lookups ---------- */

export interface NamedValue {
  name: string;
  value: number | null;
  unit: string | null;
}

const toNamedValue = (m: {
  name: string;
  unit?: string | null;
  value?: number | null;
}): NamedValue => ({
  name: m.name,
  value: typeof m.value === "number" ? m.value : null,
  unit: m.unit ?? null,
});

export function goalValue(graph: ContextGraph): (NamedValue & { target: number | null }) | null {
  const goal = computed(graph).goal_metric;
  if (!goal?.name) return null;
  return { ...toNamedValue(goal), target: typeof goal.target === "number" ? goal.target : null };
}

export function driverValues(graph: ContextGraph): (NamedValue & { direction: string | null })[] {
  return (computed(graph).driver_metrics ?? []).map((m: DriverMetric) => ({
    ...toNamedValue(m),
    direction: m.desired_direction ?? null,
  }));
}

export function guardrailValues(graph: ContextGraph): NamedValue[] {
  return (computed(graph).guardrail_metrics ?? []).map((m: GuardrailMetric) => toNamedValue(m));
}

export function leverValues(graph: ContextGraph): NamedValue[] {
  return (computed(graph).input_lever_metrics ?? []).map((m) => toNamedValue(m));
}

/**
 * The funnels with their computed levels and rates — the shape Arka's funnel
 * tracks draw. Reads `context_data`, so this keeps answering while the
 * warehouse is unreachable.
 */
export function computedFunnels(graph: ContextGraph): NamedFunnel[] {
  const live = namedFunnels(computed(graph));
  if (live.length) return live;
  // A testing graph has no context_data; give the declared structure so the
  // stages still render, valueless, instead of the track vanishing.
  return namedFunnels(graph.dcg_config);
}

/* ---------- presentation helpers ---------- */

/**
 * A metric name as a label.
 *
 * The semantic layer has no display-name field — `activation_rate` is all there
 * is — so the alternative to this is a hand-maintained lookup table, which is
 * the transcription problem this whole module exists to avoid. Underscores to
 * spaces, and the handful of initialisms the model actually uses are upper-cased
 * so `nrr` does not render as "Nrr".
 */
const INITIALISMS = new Set([
  "mrr",
  "arr",
  "nrr",
  "grr",
  "arpu",
  "cac",
  "ctr",
  "cpc",
  "ttv",
  "id",
  "iq",
]);

export function metricLabel(name: string): string {
  const words = name.split("_").filter(Boolean);
  if (!words.length) return name;
  return words
    .map((w) => (INITIALISMS.has(w) ? w.toUpperCase() : w))
    .map((w, i) => (i === 0 && !INITIALISMS.has(w.toLowerCase()) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/**
 * Format a figure the way its declared unit says to read it.
 *
 * The unit comes off the graph (`pct`, `count`, `days`, `usd`), so this is the
 * model's own statement about the number rather than a guess from magnitude.
 * A `pct` value is stored as a fraction (0.609), which is why it multiplies.
 */
export function formatValue(value: number | null, unit: string | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  switch ((unit ?? "").toLowerCase()) {
    case "pct":
    case "percent":
    case "rate":
      return `${(value * 100).toFixed(1)}%`;
    case "usd":
    case "currency": {
      /* Sign outside the symbol, and the magnitude threshold on the ABSOLUTE
         value. Testing `value >= 1000` put both wrong for negatives: churned_mrr
         and contracted_mrr are always negative, so every churn figure in the app
         rendered as `$-4539.60` — cents where a thousands figure was wanted, and
         a minus inside the currency symbol. */
      const magnitude = Math.abs(value);
      const sign = value < 0 ? "-" : "";
      return magnitude >= 1000
        ? `${sign}$${Math.round(magnitude).toLocaleString("en-US")}`
        : `${sign}$${magnitude.toFixed(2)}`;
    }
    case "days":
      return `${Math.round(value)}d`;
    case "count":
      return Math.round(value).toLocaleString("en-US");
    default:
      return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(2);
  }
}
