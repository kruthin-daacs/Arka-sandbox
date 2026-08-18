import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure, listDecisions } from "@/lib/context/client.ts";

export default defineTool({
  description:
    "List every context graph (decision scope) in the workspace — id, space name, goal, cadence, dimensions and driver names. Call this first when you don't already have a context graph id.",
  inputSchema: z.object({}),
  async execute() {
    const result = await listDecisions();
    if (isFailure(result)) return { error: result.error, hint: result.hint };
    return result;
  },
});
