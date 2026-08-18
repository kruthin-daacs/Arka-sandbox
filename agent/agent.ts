import { defineAgent } from "eve";
import { ollama } from "ai-sdk-ollama";

/**
 * Local model: Ollama's qwen3:8b on localhost:11434 (ai-sdk-ollama's default
 * base URL). Chosen over ollama-ai-provider-v2 because it synthesizes a real
 * text reply after a tool call instead of returning empty text, which matters
 * for an 8B model driving the tools in agent/tools/.
 */
export default defineAgent({
  model: ollama("qwen3:8b", {
    /**
     * THINKING OFF — this is what makes the agent usable at all.
     *
     * qwen3 is a reasoning model and thinks before every tool decision. Measured
     * on this machine, one tool-call decision cost 4,527 characters of thinking,
     * 1,253 eval tokens and 61 SECONDS. A turn that needs three round trips
     * therefore ran past three minutes, which is what made eve's local workflow
     * transport give up mid-turn (`TypeError: fetch failed`) and retry forever —
     * the assistant never produced an answer to a question that needed more than
     * one tool.
     *
     * The same request with `think: false` returned the same correct tool call in
     * 3.2 seconds on 64 eval tokens. Nineteen times faster, and nothing is lost
     * that matters here: the reasoning this agent needs is "which tool, which
     * arguments", which the instructions already spell out step by step. Long
     * private deliberation about business meaning is exactly what it must NOT do,
     * because every claim has to come from a tool result.
     *
     * Turn it back on only if tool SELECTION starts going wrong — and expect to
     * pay a minute per step for it.
     */
    think: false,

    /**
     * Short on purpose. Keeping the model resident avoids a cold load on the next
     * question, but a resident qwen3:8b is GIGABYTES, and this app shares the
     * machine with a Next dev server that recompiles routes on demand.
     */
    keep_alive: "5m",

    options: {
      /* Deterministic enough to be debuggable: the same question should pick the
         same tool twice in a row, or a failure cannot be reproduced. */
      temperature: 0,
      /**
       * NOT the model's full 32k, and that is a memory decision rather than a
       * capability one.
       *
       * Measured here: at num_ctx 32768 Ollama held 9.83 GB resident — 56% of
       * system memory, free memory down to 9%, 5.4 million pageouts. Next's dev
       * server then took 60 SECONDS to compile a route, and eve's local workflow
       * transport failed its delivery mid-turn (`TypeError: fetch failed`)
       * because it was posting into a server that could not answer. The symptom
       * looked like a broken agent; the cause was the KV cache starving
       * everything else.
       *
       * 16k is comfortably above what a turn needs — the system prompt carries
       * the 76-metric scope list (~600 tokens) plus instructions and ten tool
       * schemas — while roughly halving the allocation.
       */
      num_ctx: 16_384,
    },
  }),
  /**
   * Must match `num_ctx` above. A direct AI SDK model has no AI Gateway catalog
   * entry, so eve cannot look this up and uses it to decide when to compact. Tell
   * it 32k while Ollama is only given 16k and eve would let a conversation grow
   * past what the model can actually see, with Ollama silently dropping the
   * oldest tokens — including the scope list the whole grounding policy rests on.
   */
  modelContextWindowTokens: 16_384,
});
