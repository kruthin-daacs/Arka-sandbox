import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure, runInsight } from "@/lib/context/client.ts";
import { contextFailure, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "Run one insight query against the semantic model — a metric over a time window, optionally sliced by dimensions. Use list_decisions / get_decision first to find real metric and dimension names for the workspace; this does not invent them.",
  inputSchema: z.object({

    insight_type: z
      .enum([
        "summary",
        "trend",
        "delta",
        "contributor",
        "ranking",
        "comparison",
        "pivot",
        "table",
        "funnel",
        "xmr",
        "outliers",
        "variance",
        "correlation",
        "metric_decomposition",
        "dimension_decomposition",
      ])
      .describe(
        "The SHAPE of the question, never a metric name. 'summary' one figure; 'trend' over time; 'delta' change vs prior; 'contributor' split by a dimension; 'funnel' ordered stages.",
      ),
    from_time: z.string().describe("ISO date, start of the window."),
    to_time: z.string().describe("ISO date, end of the window."),
    metric: z.string().optional().describe("The metric NAME, e.g. 'activation_rate'. Get real names from describe_model."),
    metrics: z.array(z.string()).optional(),
    expected_rates: z.array(z.number().nullable()).optional().describe("For funnel insights: expected conversion rates, one per stage, first usually null."),
    context_graph_id: z.string().optional().describe("For saved funnels: the finalized context graph id that owns the named funnel."),
    funnel_name: z.string().optional().describe("For saved funnels: the funnel key from get_decision_context."),
    timegrain: z.string().optional().describe("e.g. 'day', 'week', 'month'. Defaults to month."),
    dimensions: z.array(z.string()).optional(),
  }),
  async execute(input) {
    const result = await runInsight(input);
    if (isFailure(result)) return contextFailure(result, "run_insight");
    return ok(result, "run_insight");
  },
});
