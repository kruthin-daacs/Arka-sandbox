import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure, listAltitudes, listAltitudeWorkflows } from "@/lib/context/client.ts";
import { contextFailure, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "Browse the workspace by altitude: Financial, Company, Functional, Operational. Use this when the user asks what scopes/workflows exist top-down or where a context graph sits.",
  inputSchema: z.object({
    altitude_id: z
      .string()
      .optional()
      .describe("An altitude_id from this tool. If present, returns the workflows under that altitude."),
    include_testing: z.boolean().optional().describe("Include non-finalized workflows. Defaults to false."),
  }),
  async execute({ altitude_id, include_testing }) {
    if (altitude_id) {
      const result = await listAltitudeWorkflows(altitude_id, include_testing ?? false);
      if (isFailure(result)) return contextFailure(result, "list_altitudes");
      return ok({ altitude_id, workflows: result }, "list_altitudes");
    }

    const result = await listAltitudes();
    if (isFailure(result)) return contextFailure(result, "list_altitudes");
    return ok({ altitudes: result }, "list_altitudes");
  },
});
