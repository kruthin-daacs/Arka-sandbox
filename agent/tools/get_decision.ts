import { defineTool } from "eve/tools";
import { z } from "zod";

import { getDecision, isFailure } from "@/lib/context/client.ts";
import { contextFailure, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "Fetch one context graph (decision scope) in full, including its computed context_data: goal, prior value, drivers, guardrails, funnel levels, segment concentration and per-stage conversion. Get the id from list_decisions first. For Revenue questions like 'How is MRR moving?', use this before atoms: the graph distinguishes MRR current-vs-prior movement from bridge drivers such as new_mrr and churned_mrr.",
  inputSchema: z.object({
    contextGraphId: z.string().min(1).describe("The context graph id, from list_decisions."),
  }),
  async execute({ contextGraphId }) {
    const result = await getDecision(contextGraphId);
    if (isFailure(result)) return contextFailure(result, "get_decision");
    return ok(result, "get_decision");
  },
});
