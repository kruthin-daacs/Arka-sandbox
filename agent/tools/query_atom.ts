import { defineTool } from "eve/tools";
import { z } from "zod";

import {
  dimensionRequiredBy,
  resolveAtomId,
  resolveBreakdownDimension,
} from "@/lib/context/atoms.ts";
import { isFailure, queryAtom } from "@/lib/context/client.ts";
import { isInProgress } from "@/lib/context/types.ts";
import { contextFailure, fail, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "Compute ONE atomic insight — a single question about one metric, e.g. a delta, a contributor breakdown, an outlier scan. Prefer this over run_insight when the question is 'why' or 'which part' rather than 'what was the number'. Give either insight_type (resolved against the catalogue) or an exact atom_id from list_atoms. Does not persist; use materialize_atom for that.",
  inputSchema: z.object({
    insight_type: z
      .string()
      .optional()
      .describe("e.g. 'delta', 'contributor', 'outliers', 'variance', 'funnel'."),
    atom_id: z.string().optional().describe("Exact catalogue id, e.g. 'A3'. Overrides insight_type."),
    fromtime: z.string().describe("ISO date, start of the window."),
    totime: z.string().describe("ISO date, end of the window."),
    metric_name: z.string().optional(),
    metrics: z.array(z.string()).optional().describe("For funnel atoms: the ordered stage metrics."),
    expected_rates: z.array(z.number().nullable()).optional().describe("For funnel atoms: expected conversion rates, one per stage, first usually null."),
    context_graph_id: z.string().optional().describe("For saved funnel atoms: the finalized context graph id that owns the named funnel."),
    funnel_name: z.string().optional().describe("For saved funnel atoms: the funnel key from get_decision_context."),
    dimension: z
      .string()
      .optional()
      .describe(
        "REQUIRED for 'outliers', 'contributor' and the decomposition atoms — they describe a breakdown. Use a dimension name from describe_model, never a guess.",
      ),
    timegrain: z.string().optional().describe("'day' | 'week' | 'month'. Defaults to month."),
  }),
  async execute({ insight_type, atom_id, ...q }) {
    const id = atom_id ?? (insight_type ? await resolveAtomId(insight_type) : null);
    if (!id) {
      return fail(
        "UNSUPPORTED_INTENT",
        insight_type
          ? `no atom in the catalogue answers "${insight_type}"`
          : "give either insight_type or atom_id",
        {
          hint: "Call list_atoms to see the catalogue and which types each atom answers.",
          source: "query_atom",
        },
      );
    }


    const needsDimension = q.dimension ? null : await dimensionRequiredBy(id, insight_type);
    let sliceNote: string | undefined;
    if (needsDimension) {
      const resolved = await resolveBreakdownDimension(needsDimension, q.metric_name);
      if ("error" in resolved) {
        return fail("MISSING_CONTEXT", resolved.error, {
          hint: resolved.hint,
          details: { atom_id: id, ...resolved },
          source: "query_atom",
        });
      }
      q.dimension = resolved.dimension;

      sliceNote = `No dimension was given, so this is broken down by ${resolved.dimension} — ${resolved.from}. Say which slice the figures are by.`;
    }

    const result = await queryAtom(id, q);
    if (isFailure(result)) return contextFailure(result, "query_atom");

    if (isInProgress(result)) {
      return ok({ atom_id: id, pending: true, message: result.message }, "query_atom");
    }
    return ok(sliceNote ? { ...result, dimension_note: sliceNote } : result, "query_atom");
  },
});
