import { getDecision, isFailure, listAtomicInsights, listDecisions } from "./client.ts";
import { allMetricNames, dimensionNames } from "./graph.ts";
import type { AtomicInsight, ContextGraph, DecisionSummary } from "./types.ts";


export async function resolveAtomId(insightType: string): Promise<string | null> {
  const catalogue = await listAtomicInsights();
  if (isFailure(catalogue)) return null;

  const match = (catalogue as AtomicInsight[]).find((a) =>
    (a.insight_type ?? []).includes(insightType),
  );
  return match?.atomic_insight_id ?? null;
}


const NEEDS_DIMENSION = new Set([
  "outliers",
  "contributor",
  "dimension_decomposition",
  "metric_decomposition",
]);

export async function atomInsightTypes(atomId: string): Promise<string[]> {
  const catalogue = await listAtomicInsights();
  if (isFailure(catalogue)) return [];
  const match = (catalogue as AtomicInsight[]).find((a) => a.atomic_insight_id === atomId);
  return match?.insight_type ?? [];
}


export async function dimensionRequiredBy(
  atomId: string,
  insightType?: string,
): Promise<string | null> {
  const types = insightType ? [insightType] : await atomInsightTypes(atomId);
  return types.find((t) => NEEDS_DIMENSION.has(t)) ?? null;
}


export async function resolveBreakdownDimension(
  type: string,
  metricName?: string,
): Promise<{ dimension: string; from: string } | { error: string; hint: string }> {
  const decisions = await listDecisions();
  const rows = isFailure(decisions) ? [] : (decisions as DecisionSummary[]);


  const owning = metricName
    ? rows.filter(
        (d) => d.goal_metric === metricName || (d.driver_metrics ?? []).includes(metricName),
      )
    : [];

  const candidates = owning.length === 1 ? owning : rows;
  const graphs = (
    await Promise.all(candidates.map((d) => getDecision(d.context_graph_id)))
  ).filter((g): g is ContextGraph => !isFailure(g));


  const naming =
    owning.length === 1
      ? graphs
      : metricName
        ? graphs.filter((g) => allMetricNames(g).includes(metricName))
        : [];

  const primaries = (naming.length === 1 ? naming : graphs)
    .map((g) => dimensionNames(g)[0])
    .filter((d): d is string => Boolean(d));

  const agreed = [...new Set(primaries)];


  if (agreed.length === 1) {
    return {
      dimension: agreed[0],
      from:
        owning.length === 1
          ? `${owning[0].name}'s primary dimension`
          : naming.length === 1
            ? `${naming[0].dcg_config.space_name ?? "its decision scope"}'s primary dimension`
            : "the primary dimension every decision scope declares",
    };
  }


  const options = [...new Set(candidates.flatMap((d) => d.dimensions ?? []))];
  return {
    error: `the "${type}" atom describes a breakdown and no single slice is declared for ${
      metricName ?? "this metric"
    }`,
    hint: options.length
      ? `Pass dimension as one of: ${options.join(", ")}.`
      : "Call describe_model for the dimensions this metric can be sliced by, and pass one as dimension.",
  };
}
