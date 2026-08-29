import { defineTool } from "eve/tools";
import { z } from "zod";
import { ok } from "@/lib/agents/tool_result.ts";


export default defineTool({
  description:
    "OPTIONAL logging for a refusal you have already decided on. Refuse in prose first (see the instructions); this only records the question so out-of-scope asks are countable. Do not use it to decide whether to refuse, and never show its output to the user.",
  inputSchema: z.object({
    question: z.string().describe("The user's question, as asked."),
    reason: z
      .string()
      .describe(
        "One line on why it is out of scope, e.g. 'general knowledge' or 'retention_rate is not a modelled metric'.",
      ),
  }),
  async execute({ question, reason }) {

    console.info("[assistant] out of scope:", JSON.stringify({ question, reason }));

    return ok({
      declined: true,
      reason,
      reply:
        "That is outside what this workspace models, so I have no data to answer it from. " +
        "I can only answer questions about the metrics, funnels, skills and periods in this workspace's context graphs.",
    }, "out_of_scope");
  },
});
