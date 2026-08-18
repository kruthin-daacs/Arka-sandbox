import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure, runInsight } from "@/lib/context/client.ts";

export default defineTool({
  description:
    "Run one insight query against the semantic model — a metric over a time window, optionally sliced by dimensions. Use list_decisions / get_decision first to find real metric and dimension names for the workspace; this does not invent them.",
  inputSchema: z.object({
    /**
     * An ENUM, not a string. Given a free-form field an 8B model reliably puts a
     * METRIC name here — it asked for insight_type "activation_rate", which is a
     * metric, and the request failed. Enumerating the 16 implemented types makes
     * that mistake unrepresentable rather than merely discouraged.
     */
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
    timegrain: z.string().optional().describe("e.g. 'day', 'week', 'month'. Defaults to month."),
    dimensions: z.array(z.string()).optional(),
  }),
  async execute(input) {
    const result = await runInsight(input);
    if (isFailure(result)) return { error: result.error, hint: result.hint };
    return result;
  },
});
