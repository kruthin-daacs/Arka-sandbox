import { defineTool } from "eve/tools";
import { z } from "zod";

import { resolveAtomId } from "@/lib/context/atoms.ts";
import { isFailure, materializeAtom } from "@/lib/context/client.ts";
import { isInProgress } from "@/lib/context/types.ts";
import { contextFailure, fail, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "Compute an atomic insight AND persist it as a retrievable instance. Identical to query_atom except the result is saved and gets an instance_id. This WRITES — only use it when the user asks to save, pin or promote an answer, not to look something up.",
  inputSchema: z.object({
    insight_type: z.string().optional().describe("e.g. 'summary', 'delta', 'contributor'."),
    atom_id: z.string().optional().describe("Exact catalogue id, e.g. 'A1'. Overrides insight_type."),
    fromtime: z.string().describe("ISO date, start of the window."),
    totime: z.string().describe("ISO date, end of the window."),
    metric_name: z.string().optional(),
    metrics: z.array(z.string()).optional().describe("For funnel atoms: the ordered stage metrics."),
    expected_rates: z.array(z.number().nullable()).optional().describe("For funnel atoms: expected conversion rates, one per stage, first usually null."),
    context_graph_id: z.string().optional().describe("For saved funnel atoms: the finalized context graph id that owns the named funnel."),
    funnel_name: z.string().optional().describe("For saved funnel atoms: the funnel key from get_decision_context."),
    dimension: z.string().optional(),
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
        { source: "materialize_atom" },
      );
    }

    const result = await materializeAtom(id, q);
    if (isFailure(result)) return contextFailure(result, "materialize_atom");
    if (isInProgress(result)) return ok({ atom_id: id, pending: true, message: result.message }, "materialize_atom");
    // `persisted` distinguishes this from query_atom for anything reading the
    // result downstream — the instance now exists on the service.
    return ok({ ...result, persisted: true }, "materialize_atom");
  },
});
