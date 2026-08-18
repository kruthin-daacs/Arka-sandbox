import { defineTool } from "eve/tools";
import { z } from "zod";

import { getDecision, isFailure } from "@/lib/context/client.ts";

export default defineTool({
  description:
    "Fetch one context graph (decision scope) in full, including its computed context_data: goal, drivers, guardrails, funnel levels and per-stage conversion. Get the id from list_decisions first.",
  inputSchema: z.object({
    contextGraphId: z.string().min(1).describe("The context graph id, from list_decisions."),
  }),
  async execute({ contextGraphId }) {
    const result = await getDecision(contextGraphId);
    if (isFailure(result)) return { error: result.error, hint: result.hint };
    return result;
  },
});
