import { defineTool } from "eve/tools";
import { z } from "zod";

import {
  dimensionValues,
  isFailure,
  listMetrics,
  metricDimensions,
  metricGrains,
} from "@/lib/context/client.ts";

export default defineTool({
  description:
    "Look up what this workspace can actually be asked: every metric name, and for one metric the dimensions it can be sliced by and the grains it supports. Also lists a dimension's members. Call this BEFORE run_insight or query_atom so metric, dimension and grain names are real ones rather than guesses.",
  inputSchema: z.object({
    metric: z.string().optional().describe("A metric name, for its dimensions and grains."),
    dimension: z.string().optional().describe("A dimension name, for its members."),
  }),
  async execute({ metric, dimension }) {
    /* One tool rather than four, because the model almost always needs the answer
       to "what can I ask" in one turn, and an 8B model given four near-identical
       metadata tools picks between them badly. */
    if (dimension) {
      const values = await dimensionValues(dimension);
      if (isFailure(values)) return { error: values.error, hint: values.hint };
      return { dimension, members: values };
    }

    if (metric) {
      const [dims, grains] = await Promise.all([
        metricDimensions(metric),
        metricGrains(metric),
      ]);
      return {
        metric,
        dimensions: isFailure(dims) ? { error: dims.error } : dims,
        grains: isFailure(grains) ? { error: grains.error } : grains,
      };
    }

    const metrics = await listMetrics();
    if (isFailure(metrics)) return { error: metrics.error, hint: metrics.hint };
    return { metrics };
  },
});
