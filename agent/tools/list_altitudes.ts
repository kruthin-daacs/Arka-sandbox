import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure, listAltitudes, listAltitudeWorkflows } from "@/lib/context/client.ts";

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
      if (isFailure(result)) return { error: result.error, hint: result.hint };
      return { altitude_id, workflows: result };
    }

    const result = await listAltitudes();
    if (isFailure(result)) return { error: result.error, hint: result.hint };
    return { altitudes: result };
  },
});
