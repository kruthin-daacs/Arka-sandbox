import { getDecision, isFailure, listAtomicInsights, listDecisions } from "./client.ts";
import { allMetricNames, dimensionNames } from "./graph.ts";
import type { AtomicInsight, ContextGraph, DecisionSummary } from "./types.ts";

/**
 * Turn an `insight_type` into the atom id the mirror's route needs.
 *
 * Callers know types, not ids: a skill step says `atom: "delta"` and a chart asks
 * for `insight_type: "contributor"`, but /atomic-insights/{id}/query is keyed by
 * catalogue id (`A3`, `C1`). The mapping is DATA, not a constant — the catalogue
 * declares `insight_type` as an array per atom, several atoms share a type, and 8
 * of the 28 declare none at all — so it is resolved live rather than hardcoded
 * somewhere it would silently drift.
 *
 * Shared by /api/atoms/* and the assistant's atom tools so the two cannot
 * disagree about which atom answers a type.
 */
export async function resolveAtomId(insightType: string): Promise<string | null> {
  const catalogue = await listAtomicInsights();
  if (isFailure(catalogue)) return null;

  const match = (catalogue as AtomicInsight[]).find((a) =>
    (a.insight_type ?? []).includes(insightType),
  );
  return match?.atomic_insight_id ?? null;
}

/**
 * The atoms that cannot compute without a slice.
 *
 * `context_intelligence` rejects these with 400 `MISSING_DIMENSION` — "Insight
 * type 'outliers' requires a dimension" — because an outlier or a contributor is
 * a statement ABOUT a breakdown: there is nothing to rank one value against.
 * Cheap to catch here, and worth catching, because the mirror flattens that 400
 * into a 500 whose prose does not survive the trip legibly.
 *
 * Keyed by insight_type rather than atom id: several atoms share a type, and the
 * requirement belongs to the computation, not to the catalogue row.
 */
const NEEDS_DIMENSION = new Set([
  "outliers",
  "contributor",
  "dimension_decomposition",
  "metric_decomposition",
]);

/** The insight types an atom id answers — the reverse of resolveAtomId. */
export async function atomInsightTypes(atomId: string): Promise<string[]> {
  const catalogue = await listAtomicInsights();
  if (isFailure(catalogue)) return [];
  const match = (catalogue as AtomicInsight[]).find((a) => a.atomic_insight_id === atomId);
  return match?.insight_type ?? [];
}

/**
 * Which requested insight type needs a dimension, if any — null when the call is
 * fine to send.
 *
 * Takes the type when the caller gave one and falls back to the catalogue when it
 * gave a bare atom id, so `{atom_id: "C2"}` is caught the same as
 * `{insight_type: "outliers"}`. An atom answering several types needs one if ANY
 * of them does: the service picks the type, so the stricter requirement governs.
 */
export async function dimensionRequiredBy(
  atomId: string,
  insightType?: string,
): Promise<string | null> {
  const types = insightType ? [insightType] : await atomInsightTypes(atomId);
  return types.find((t) => NEEDS_DIMENSION.has(t)) ?? null;
}

/**
 * The slice a breakdown atom should be computed along, read off the graph.
 *
 * REFUSING WAS THE WRONG ANSWER. The first cut of this returned "pass a
 * dimension" with the options listed, which is correct and useless: the caller is
 * an 8B model, and it reported the refusal to the user rather than retrying with
 * one. But the slice was never the caller's to choose — a finalized graph
 * declares `primary_dimension` (`segment` on revenue_engine), which is precisely
 * "the slice this decision is read along". Resolving it is reading the model, the
 * same as every metric name on every screen; asking the caller to supply it is
 * inviting a guess.
 *
 * `/context/decisions` does NOT carry primary_dimension — it flattens
 * `dimensions` to an unordered list — so this reads the full graph, where
 * `dimensionNames()` puts the primary first.
 *
 * Returns the resolved slice, or the options when the graph cannot settle it. Two
 * metadata calls, only ever on this path.
 */
export async function resolveBreakdownDimension(
  type: string,
  metricName?: string,
): Promise<{ dimension: string; from: string } | { error: string; hint: string }> {
  const decisions = await listDecisions();
  const rows = isFailure(decisions) ? [] : (decisions as DecisionSummary[]);

  /* The graph this metric belongs to — as its goal or as one of its drivers,
     since "which segment moved churned_mrr" is a revenue question even though
     churned_mrr is not revenue's goal. */
  const owning = metricName
    ? rows.filter(
        (d) => d.goal_metric === metricName || (d.driver_metrics ?? []).includes(metricName),
      )
    : [];

  const candidates = owning.length === 1 ? owning : rows;
  const graphs = (
    await Promise.all(candidates.map((d) => getDecision(d.context_graph_id)))
  ).filter((g): g is ContextGraph => !isFailure(g));

  /* Second pass at placing the metric, now that the full graphs are in hand: the
     summary lists only the goal and the drivers, so a lever or a guardrail
     (`arpu`, `nrr`) looks unplaceable until the graph itself is read. */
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

  /* One graph owns the metric, or every candidate graph is read along the same
     slice — either way there is nothing to choose. */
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

  /* Genuinely ambiguous: the metric is not placed and the graphs disagree. Say
     so with the real options rather than picking one of them silently. */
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
