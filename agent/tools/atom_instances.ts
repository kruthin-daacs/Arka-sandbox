import { defineTool } from "eve/tools";
import { z } from "zod";

import {
  deleteAtomInstance,
  getAtomInstance,
  isFailure,
  listAtomInstances,
} from "@/lib/context/client.ts";
import { contextFailure, fail, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "List, inspect, or delete materialized atomic insight instances. Delete only when the user explicitly asks to remove a saved/pinned/materialized insight.",
  inputSchema: z.object({
    action: z.enum(["list", "get", "delete"]).describe("Use delete only on explicit user request."),
    instance_id: z.string().optional().describe("Required for get or delete."),
    atom_id: z.string().optional().describe("Optional filter for list, e.g. A3."),
  }),
  async execute({ action, instance_id, atom_id }) {
    if (action === "list") {
      const result = await listAtomInstances(atom_id);
      if (isFailure(result)) return contextFailure(result, "atom_instances");
      return ok({ instances: result }, "atom_instances");
    }

    if (!instance_id) return fail("MISSING_CONTEXT", "instance_id is required for get or delete", { source: "atom_instances" });

    const result =
      action === "get" ? await getAtomInstance(instance_id) : await deleteAtomInstance(instance_id);
    if (isFailure(result)) return contextFailure(result, "atom_instances");
    return ok(result, "atom_instances");
  },
});
