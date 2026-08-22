import { defineAgent } from "eve";

import { assistantModel, ASSISTANT_CONTEXT_WINDOW } from "@/lib/agents/model.ts";


export default defineAgent({
  model: assistantModel(),

  modelContextWindowTokens: ASSISTANT_CONTEXT_WINDOW,
});
