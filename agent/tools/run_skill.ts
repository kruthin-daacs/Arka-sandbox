import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure, runSkill } from "@/lib/context/client.ts";
import type { SkillRun } from "@/lib/context/types.ts";

export default defineTool({
  description:
    "Run a whole declared skill against one finalized context graph — six ordered steps over the warehouse. This is how you produce a REVIEW of a period rather than a single figure. Use list_skills for skill names and list_decisions for context graph ids. Only a finalized graph is eligible.",
  inputSchema: z.object({
    skill: z.string().describe("Skill name, e.g. 'review' or 'operate'."),
    context_graph_id: z.string().describe("A finalized context graph id, e.g. 'dcg_76344ab31e0a'."),
    fromtime: z.string().optional().describe("ISO date. Defaults to the graph's own window."),
    totime: z.string().optional().describe("ISO date. Defaults to the graph's own window."),
  }),
  async execute({ skill, context_graph_id, fromtime, totime }) {
    const result = await runSkill(skill, context_graph_id, {
      ...(fromtime ? { fromtime } : {}),
      ...(totime ? { totime } : {}),
    });
    if (isFailure(result)) return { error: result.error, hint: result.hint };

    const run = result as SkillRun;
    /* Flattened for an 8B model: the raw run nests each step's rows under
       `data`, which buries the questions and their status in a wall of numbers.
       `reading` is a POINTER ("h1"), so the sentence is resolved here — handing
       the model the literal string "h1" would get it quoted back verbatim. */
    return {
      skill: run.skill_name,
      space: run.space_name,
      period: run.period,
      steps: (run.steps ?? []).map((s) => {
        const data = (s.data ?? {}) as Record<string, unknown>;
        const tier = s.reading ? `${s.reading}_interpretation` : "h1_interpretation";
        const reading = data[tier];
        return {
          step: s.step,
          question: s.question,
          atom: s.atom,
          status: s.status,
          ...(s.reason ? { reason: s.reason } : {}),
          reading: typeof reading === "string" ? reading : null,
          data: s.data ?? null,
        };
      }),
    };
  },
});
