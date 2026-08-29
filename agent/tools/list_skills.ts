import { defineTool } from "eve/tools";
import { z } from "zod";

import { getSkill, isFailure, listSkills } from "@/lib/context/client.ts";
import { contextFailure, ok } from "@/lib/agents/tool_result.ts";

export default defineTool({
  description:
    "List the declared skills — the named, ordered reading procedures this workspace has (e.g. 'review', 'operate'), with their cadence and step count. Pass a name to get that skill's full ordered steps. Call this before run_skill so the skill name and its steps are real.",
  inputSchema: z.object({
    name: z.string().optional().describe("A skill name, for its full step list."),
  }),
  async execute({ name }) {
    const result = name ? await getSkill(name) : await listSkills();
    if (isFailure(result)) return contextFailure(result, "list_skills");
    return ok(result, "list_skills");
  },
});
