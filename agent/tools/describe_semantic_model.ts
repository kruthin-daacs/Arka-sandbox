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
                : { error: "name is required for entity" }
              : section === "activities"
                ? await listActivities()
                : section === "activity"
                  ? name
                    ? await getActivity(name)
                    : { error: "name is required for activity" }
                  : name
                    ? await getMetricDefinition(name)
                    : { error: "name is required for metric" };

    if (isFailure(result)) return { error: result.error, hint: result.hint };
    return result;
  },
});
