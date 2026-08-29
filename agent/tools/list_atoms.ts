import { defineTool } from "eve/tools";
import { z } from "zod";

import { getAtomicInsight, isFailure, listAtomicInsights } from "@/lib/context/client.ts";
import type { AtomicInsight } from "@/lib/context/types.ts";
import { contextFailure, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "List the atomic insight catalogue — every single-question analysis available, with the insight_type(s) each one answers. Use this to pick the right atom before query_atom. Atoms with an empty insight_type list are cataloged but not built yet, so do not offer them as if they would work.",
  inputSchema: z.object({
    atom_id: z.string().optional().describe("A catalogue id, e.g. 'C1', for that atom's full record."),
  }),
  async execute({ atom_id }) {
    if (atom_id) {
      const one = await getAtomicInsight(atom_id);
      if (isFailure(one)) return contextFailure(one, "list_atoms");
      return ok(one, "list_atoms");
    }

    const all = await listAtomicInsights();
    if (isFailure(all)) return contextFailure(all, "list_atoms");


    const atoms = all as AtomicInsight[];
    const implemented = atoms.filter((a) => (a.insight_type ?? []).length > 0);
    return ok({
      implemented: implemented.map((a) => ({
        atom_id: a.atomic_insight_id,
        name: a.name,
        answers: a.insight_type,
      })),
      not_built_yet: atoms
        .filter((a) => (a.insight_type ?? []).length === 0)
        .map((a) => ({ atom_id: a.atomic_insight_id, name: a.name })),
    }, "list_atoms");
  },
});
