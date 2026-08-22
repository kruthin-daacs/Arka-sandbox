
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
export { assistantTarget } from "./model-label.ts";

export const JUDGMENT_MODEL =
  process.env.AGENT_JUDGMENT_MODEL ?? "deepseek/deepseek-v4-flash-0731";


export const ASSISTANT_MODEL = process.env.AGENT_ASSISTANT_MODEL ?? JUDGMENT_MODEL;

const PROVIDER_ORDER = (process.env.AGENT_PROVIDER_ORDER ?? "BaseTen")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOW_FALLBACKS = process.env.AGENT_ALLOW_FALLBACKS === "1";


export const ASSISTANT_CONTEXT_WINDOW = Number(
  process.env.AGENT_ASSISTANT_CONTEXT ?? 131_072,
);

function configured(hint: string): { ok: true } | { ok: false; reason: string } {
  if (process.env.OPENROUTER_API_KEY) return { ok: true };
  return {
    ok: false,
    reason: `OPENROUTER_API_KEY is not set, so ${hint} cannot run. Add it to .env.local.`,
  };
}

export const judgmentConfigured = () => configured("the judgment tier");
export const assistantConfigured = () => configured("the assistant");

export function judgmentTarget(): string {
  return `${JUDGMENT_MODEL} via OpenRouter → ${PROVIDER_ORDER.join(", ")}${
    ALLOW_FALLBACKS ? " (fallbacks on)" : " (pinned)"
  }`;
}

function client() {
  return createOpenRouter({
    apiKey: process.env.OPENROUTER_API_KEY ?? "",

    headers: {
      "HTTP-Referer": process.env.OPENROUTER_SITE_URL ?? "http://localhost:3000",
      "X-Title": "Arka",
    },
    extraBody: {
      provider: { order: PROVIDER_ORDER, allow_fallbacks: ALLOW_FALLBACKS },

      usage: { include: true },
    },
  });
}


export function judgmentModel(): LanguageModel {
  return client().chat(JUDGMENT_MODEL, { temperature: 0 });
}

export function assistantModel(): LanguageModel {
  return client().chat(ASSISTANT_MODEL, { temperature: 0 });
}
