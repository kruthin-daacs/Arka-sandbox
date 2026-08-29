
import type {
  ContextGraph,
  DcgConfig,
  DriverMetric,
  FunnelStage,
  GuardrailMetric,
} from "./types.ts";

export interface NamedFunnel {
  key: string;
  stages: FunnelStage[];
  expectedRates: (number | null)[] | null;
}


export const SOLE_FUNNEL_KEY = "primary";


// Space names arrive from the backend as prose ("Revenue Engine") while every
// caller matches on slugs ("revenue_engine"). One form, used by everything that
// binds a workflow to a graph.
export const spaceSlug = (s: string): string =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");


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


export function computed(graph: ContextGraph): DcgConfig {
  return graph.context_data ?? graph.dcg_config;
}

export function funnelMetrics(graph: ContextGraph, key?: string): string[] {
  const funnels = namedFunnels(graph.dcg_config);
  const chosen = key ? funnels.find((f) => f.key === key) : funnels[0];
  return (chosen?.stages ?? []).map((s) => s.metric);
}


export function funnelExpectedRates(
  graph: ContextGraph,
  key?: string,
): (number | null)[] | null {
  const funnels = namedFunnels(graph.dcg_config);
  const chosen = key ? funnels.find((f) => f.key === key) : funnels[0];
  return chosen?.expectedRates ?? null;
}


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


export function dimensionNames(graph: ContextGraph): string[] {
  const cfg = graph.dcg_config;
  const all = Object.keys(cfg.dimensions ?? {});
  const primary = cfg.primary_dimension;
  if (!primary || !all.includes(primary)) return all;
  return [primary, ...all.filter((d) => d !== primary)];
}

export function dimensionMembers(graph: ContextGraph, dimension: string): string[] {
  return computed(graph).dimensions?.[dimension] ?? [];
}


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

export function graphGrain(graph: ContextGraph): string {
  const cadence = (graph.dcg_config.cadences ?? ["monthly"])[0];
  return CADENCE_TO_GRAIN[cadence] ?? "month";
}

export function graphCadence(graph: ContextGraph): string {
  return (graph.dcg_config.cadences ?? ["monthly"])[0];
}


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


export function computedFunnels(graph: ContextGraph): NamedFunnel[] {
  const live = namedFunnels(computed(graph));
  if (live.length) return live;
  return namedFunnels(graph.dcg_config);
}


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


export function formatValue(value: number | null, unit: string | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  switch ((unit ?? "").toLowerCase()) {
    case "%":
    case "pct":
    case "percent":
    case "rate":
      return `${(value * 100).toFixed(1)}%`;
    case "$":
    case "usd":
    case "currency": {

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
