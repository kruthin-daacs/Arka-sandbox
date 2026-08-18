import { defineTool } from "eve/tools";
import { z } from "zod";

/**
 * Refusing, as a tool call.
 *
 * A small model follows "call this tool" far more reliably than "decline and say
 * nothing else" — left to prose it tends to refuse and then helpfully answer
 * anyway. Making refusal an ACTION gives it a move to take instead of an
 * instruction to resist, and returns the exact sentence to repeat so the wording
 * cannot drift into a partial answer.
 *
 * It also makes out-of-scope questions observable: this is the one place they are
 * all funnelled through, so logging here shows what users actually ask that the
 * workspace does not model — which is a product signal, not just a guardrail.
 */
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
    /* Server-side so it survives a page reload and shows up next to the request
       log rather than only in a browser console. */
    console.info("[assistant] out of scope:", JSON.stringify({ question, reason }));

    return {
      declined: true,
      reason,
      reply:
        "That is outside what this workspace models, so I have no data to answer it from. " +
        "I can only answer questions about the metrics, funnels, skills and periods in this workspace's context graphs.",
    };
  },
});
