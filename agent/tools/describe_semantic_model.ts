import { defineTool } from "eve/tools";
import { z } from "zod";

import {
  getActivity,
  getEntity,
  getMetricDefinition,
  getWorkspace,
  isFailure,
  listActivities,
  listEntities,
  listWorkspaces,
} from "@/lib/context/client.ts";
import { contextFailure, fail, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "Inspect semantic-model metadata from MCP: workspaces, entities, activities, and full metric definitions. Use this for model-shape questions, not for computing metric values.",
  inputSchema: z.object({
    section: z.enum(["workspaces", "workspace", "entities", "entity", "activities", "activity", "metric"]),
    name: z.string().optional().describe("Required for entity, activity, or metric. Optional workspace_id for workspace."),
  }),
  async execute({ section, name }) {
    const result =
      section === "workspaces"
        ? await listWorkspaces()
        : section === "workspace"
          ? await getWorkspace(name)
          : section === "entities"
            ? await listEntities()
            : section === "entity"
              ? name
                ? await getEntity(name)
                : fail("MISSING_CONTEXT", "name is required for entity", { source: "describe_semantic_model" })
              : section === "activities"
                ? await listActivities()
                : section === "activity"
                  ? name
                    ? await getActivity(name)
                    : fail("MISSING_CONTEXT", "name is required for activity", { source: "describe_semantic_model" })
                  : name
                    ? await getMetricDefinition(name)
                    : fail("MISSING_CONTEXT", "name is required for metric", { source: "describe_semantic_model" });

    if ("success" in result) return result;
    if (isFailure(result)) return contextFailure(result, "describe_semantic_model");
    return ok(result, "describe_semantic_model");
  },
});
