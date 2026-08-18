import { defineTool } from "eve/tools";
import { z } from "zod";

import {
  dimensionRequiredBy,
  resolveAtomId,
  resolveBreakdownDimension,
} from "@/lib/context/atoms.ts";
import { isFailure, queryAtom } from "@/lib/context/client.ts";
import { isInProgress } from "@/lib/context/types.ts";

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
      return {
        error: insight_type
          ? `no atom in the catalogue answers "${insight_type}"`
          : "give either insight_type or atom_id",
        hint: "Call list_atoms to see the catalogue and which types each atom answers.",
      };
    }

    /* A breakdown atom with no slice is rejected by the service with a 400 the
       mirror flattens into an opaque 500. The slice is not this caller's to
       choose, though — the graph declares it — so it is resolved rather than
       demanded back. */
    const needsDimension = q.dimension ? null : await dimensionRequiredBy(id, insight_type);
    let sliceNote: string | undefined;
    if (needsDimension) {
      const resolved = await resolveBreakdownDimension(needsDimension, q.metric_name);
      if ("error" in resolved) return { atom_id: id, ...resolved };
      q.dimension = resolved.dimension;
      /* Stated, not silent: the answer is "by segment", and a reply that omits
         which slice it broke the metric down by is missing half the finding. */
      sliceNote = `No dimension was given, so this is broken down by ${resolved.dimension} — ${resolved.from}. Say which slice the figures are by.`;
    }

    const result = await queryAtom(id, q);
    if (isFailure(result)) return { error: result.error, hint: result.hint };
    /* Cataloged but unbuilt is a documented gap, not an outage — say which, or
       the model will report an outage to the user. */
    if (isInProgress(result)) {
      return { atom_id: id, pending: true, error: result.message };
    }
    return sliceNote ? { ...result, dimension_note: sliceNote } : result;
  },
});
