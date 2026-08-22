
import { generateText } from "ai";

import { validateJudgment, type Facts, type Judgment, type Recipe, type Verdict } from "../lab/validate.ts";
import { judgmentConfigured, judgmentModel, judgmentTarget } from "./model.ts";
import type { RecipePair, WorkerResult } from "./types.ts";


function extractJson(text: string): { value: Judgment } | { error: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const source = fenced ? fenced[1] : text;

  const start = source.indexOf("{");
  if (start === -1) return { error: "the model returned no JSON object at all" };

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];

    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        const slice = source.slice(start, i + 1);
        try {
          const parsed = JSON.parse(slice);
          if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
            return { error: "the model returned JSON that is not an object" };
          }
          return { value: parsed as Judgment };
        } catch (error) {
          return { error: `the model's JSON did not parse — ${(error as Error).message}` };
        }
      }
    }
  }

  return { error: "the model's JSON object was never closed — likely truncated by the context window" };
}


function buildRecipeTurn(pair: RecipePair): string {
  const contract = pair.spec.slots
    .map((slot) => {
      const fills = [...(slot.skill_fills ?? []), "basis"];
      return `  "${slot.id}": { ${fills.map((f) => `"${f}": …`).join(", ")} }`;
    })
    .join(",\n");

  return [
    "## RECIPE — the fixed frame. You fill it; you never change it.",
    "```json",
    JSON.stringify(pair.spec, null, 2),
    "```",
    "",
    "## Return exactly this object and nothing else — no preamble, no fence, no commentary.",
    "Every slot below is required. `basis` is an array of FACTS paths that resolve.",
    "```json",
    "{",
    contract,
    "}",
    "```",
    "",
    "FACTS follow in the next message. Answer only after you have them.",
  ].join("\n");
}

function buildFactsTurn(facts: Facts): string {
  return [
    "## FACTS — this period's computed numbers. Every figure you emit must appear here verbatim.",
    "```json",
    JSON.stringify(facts, null, 2),
    "```",
  ].join("\n");
}

function buildRetry(previous: string, verdict: Verdict): string {
  const problems = verdict.errors
    .map((f) => `- [${f.slot}] ${f.code}: ${f.message}`)
    .join("\n");

  return [
    "Your previous answer was rejected by the validator and did not render.",
    "",
    "```json",
    previous.slice(0, 4000),
    "```",
    "",
    "Problems found:",
    problems,
    "",
    "Return the corrected JSON object only. Do not change any figure that was already",
    "correct, and do not add or remove slots — the recipe owns structure.",
  ].join("\n");
}


export async function runWorker({
  pair,
  facts,
  extraContext,
  retries = 1,
}: {
  pair: RecipePair;
  facts: Facts;
  extraContext?: string;
  retries?: number;
}): Promise<WorkerResult> {
  const empty = (message: string): Verdict => ({
    ok: false,
    errors: [{ level: "error", slot: "*", code: "setup_error", message }],
    warnings: [],
  });


  const configured = judgmentConfigured();
  if (!configured.ok) {
    return {
      judgment: null,
      verdict: empty(configured.reason),
      renderable: false,
      attempts: 0,
      error: configured.reason,
    };
  }


  const factsTurn = extraContext
    ? `${extraContext}\n\n${buildFactsTurn(facts)}`
    : buildFactsTurn(facts);

  const messages: { role: "user" | "assistant"; content: string }[] = [
    { role: "user", content: buildRecipeTurn(pair) },
    { role: "user", content: factsTurn },
  ];

  let attempts = 0;
  let lastRaw = "";
  let lastVerdict = empty("the worker did not run");

  while (attempts <= retries) {
    attempts += 1;

    let text: string;
    try {
      const result = await generateText({
        model: judgmentModel(),
        system: pair.skill,
        messages,
      });
      text = result.text ?? "";
    } catch (error) {

      return {
        judgment: null,
        verdict: empty(`the judgment model (${judgmentTarget()}) could not be reached — ${(error as Error).message}`),
        renderable: false,
        attempts,
        error: `the judgment model (${judgmentTarget()}) could not be reached — ${(error as Error).message}`,
      };
    }

    lastRaw = text;
    const extracted = extractJson(text);

    if ("error" in extracted) {
      lastVerdict = {
        ok: false,
        errors: [{ level: "error", slot: "*", code: "unparseable", message: extracted.error }],
        warnings: [],
      };
      if (attempts > retries) break;
      messages.push({ role: "assistant", content: text });
      messages.push({ role: "user", content: buildRetry(text, lastVerdict) });
      continue;
    }

    const verdict = validateJudgment({
      recipe: pair.spec as Recipe,
      facts,
      judgment: extracted.value,
    });
    lastVerdict = verdict;

    if (verdict.ok) {
      return { judgment: extracted.value, verdict, renderable: true, attempts, raw: text };
    }

    if (attempts > retries) {
      return { judgment: extracted.value, verdict, renderable: false, attempts, raw: text };
    }

    messages.push({ role: "assistant", content: text });
    messages.push({ role: "user", content: buildRetry(text, verdict) });
  }

  return { judgment: null, verdict: lastVerdict, renderable: false, attempts, raw: lastRaw };
}
