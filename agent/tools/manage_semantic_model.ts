import { defineTool } from "eve/tools";
import { z } from "zod";

import {
  createActivity,
  createEntity,
  createMetric,
  deleteActivity,
  deleteEntity,
  deleteMetric,
  isFailure,
} from "@/lib/context/client.ts";
import { contextFailure, fail, ok } from "@/lib/agents/tool_result.ts";

const jsonObject = z.record(z.string(), z.unknown());

export default defineTool({
  description:
    "Create or delete semantic-model entities, activities, and metrics through MCP. This writes to the model; use only when the user explicitly asks to create or delete model metadata.",
  inputSchema: z.object({
    resource: z.enum(["entity", "activity", "metric"]),
    action: z.enum(["create", "delete"]),
    name: z.string().optional().describe("Required for delete. Also useful as a human-readable echo."),
    payload: jsonObject.optional().describe("Required for create. Must match the MCP REST request schema."),
  }),
  async execute({ resource, action, name, payload }) {
    if (action === "delete") {
      if (!name) return fail("MISSING_CONTEXT", "name is required for delete", { source: "manage_semantic_model" });
      const result =
        resource === "entity"
          ? await deleteEntity(name)
          : resource === "activity"
            ? await deleteActivity(name)
            : await deleteMetric(name);
      if (isFailure(result)) return contextFailure(result, "manage_semantic_model");
      return ok(result, "manage_semantic_model");
    }

    if (!payload) return fail("MISSING_CONTEXT", "payload is required for create", { source: "manage_semantic_model" });

    const result =
      resource === "entity"
        ? await createEntity(payload as unknown as Parameters<typeof createEntity>[0])
        : resource === "activity"
        ? await createActivity(payload as unknown as Parameters<typeof createActivity>[0])
        : await createMetric(payload as Parameters<typeof createMetric>[0]);
    if (isFailure(result)) return contextFailure(result, "manage_semantic_model");
    return ok(result, "manage_semantic_model");
  },
});
