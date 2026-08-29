#!/usr/bin/env node

/**
 * Guards the judgment-rejection path through observability.
 *
 * openSurface/tapFlag return a full SurfaceResult when the worker ran but the
 * validator rejected the judgment: verdict.ok is false, renderable is false, and
 * there is no `error` key. That is a successful run with an unusable judgment, so
 * the tool result stays a success and the rejection has to travel in the
 * ValidationResult instead. If it does not, the trace records error_code null and
 * validation_failure_rate reads 0 no matter how often the model invents a number.
 *
 * Run: npm run observability
 */

import { readFileSync } from "node:fs";

import { validateJudgment } from "../lib/lab/validate.ts";
import { AGENT_CONTRACT_VERSION, ValidationResultSchema, toolSuccess } from "../lib/agents/contracts.ts";
import { judgmentValidation, mergeValidation, validatePlan, verdictFrom } from "../lib/agents/validators.ts";
import { dashboardMetricsFromTraces } from "../lib/agents/metrics.ts";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;

let failed = 0;
function check(label, condition, note = "") {
  if (!condition) failed++;
  console.log(`  ${condition ? green("PASS") : red("FAIL")}  ${label}${note ? dim(` — ${note}`) : ""}`);
}

const recipe = read("lab/recipes/revenue.surface.recipe.json");
const facts = read("lab/fixtures/revenue/2025-06.facts.json");
const rejected = validateJudgment({ recipe, facts, judgment: read("lab/fixtures/revenue/broken/every-violation.judgment.json") });
const accepted = validateJudgment({ recipe, facts, judgment: read("lab/expected/revenue/2025-06.judgment.json") });

console.log(`\n${dim("agent observability check")}`);
console.log(`\n${dim("fixtures")}`);
check("broken fixture is rejected by the validator", rejected.ok === false, `${rejected.errors.length} errors`);
check("expected fixture is accepted", accepted.ok === true);

// Mirrors an openSurface rejection: everything present, verdict failing, no error key.
const surface = {
  workflow: "revenue",
  contextGraphId: "cg_test",
  facts,
  renderOrder: ["goal"],
  skill: "revenue-surface",
  recipeId: recipe.recipe_id,
  plating: { recipeId: recipe.recipe_id, noun: "recurring revenue", slots: [], notes: [] },
  judgment: null,
  verdict: rejected,
  renderable: false,
  attempts: 2,
};
const clean = { ...surface, judgment: {}, verdict: accepted, renderable: true, attempts: 1 };
const asToolData = (value) => toolSuccess(JSON.parse(JSON.stringify(value)));

console.log(`\n${dim("verdictFrom")}`);
check("a rejected surface carries no error key", !("error" in surface));
const recovered = verdictFrom(asToolData(surface));
check("verdict is recovered from the tool payload", recovered !== null);
check("recovered verdict is the rejection", recovered?.ok === false && recovered.errors.length === rejected.errors.length);
check("a clean surface recovers an ok verdict", verdictFrom(asToolData(clean))?.ok === true);
check("an unrelated payload yields null", verdictFrom(asToolData({ rows: [1, 2] })) === null);
check(
  "a failed tool result yields null",
  verdictFrom({
    contract_version: AGENT_CONTRACT_VERSION,
    success: false,
    data: null,
    error: { code: "QUERY_FAILED", message: "warehouse unavailable" },
    metadata: { contract_version: AGENT_CONTRACT_VERSION },
  }) === null,
);

console.log(`\n${dim("judgmentValidation")}`);
const judged = judgmentValidation(rejected);
check("rejection maps to valid: false", judged.valid === false);
check("every error uses the INVALID_JUDGMENT contract code", judged.errors.every((e) => e.code === "INVALID_JUDGMENT"));
const detailCodes = [...new Set(judged.errors.map((e) => e.detail_code))];
check("validator codes survive in detail_code", detailCodes.includes("number_invented") && detailCodes.includes("tone_exceeds"), `${detailCodes.length} distinct`);
check("slot is preserved on every issue", judged.errors.every((e) => typeof e.slot === "string" && e.slot.length > 0));
check("the result still satisfies its schema", (() => { try { ValidationResultSchema.parse(judged); return true; } catch { return false; } })());
check("an accepted verdict maps to valid: true", judgmentValidation(accepted).valid === true);

console.log(`\n${dim("mergeValidation")}`);
const plan = {
  contract_version: AGENT_CONTRACT_VERSION,
  request_id: "req_test",
  objective: "open the revenue surface",
  route: { contract_version: AGENT_CONTRACT_VERSION, skill: "workflow_surface", supported: true, confidence: 0.82, reason: "surface", required_context: [], missing_context: [] },
  steps: [{ id: "s1", description: "openSurface", status: "completed", tool_calls: [] }],
};
const planValidation = validatePlan(plan, { maxSteps: 1, timeoutMs: 30_000, maxRetries: 0 });
check("plan validation alone is valid", planValidation.valid === true);
const merged = mergeValidation(planValidation, judged);
check("merging a rejection invalidates the result", merged.valid === false);
check("no judgment error is dropped in the merge", merged.errors.length === judged.errors.length);
check("valid + valid stays valid", mergeValidation(planValidation, judgmentValidation(accepted)).valid === true);

console.log(`\n${dim("dashboard metrics")}`);
const trace = (validation) => ({
  schema_version: "agent-observability/v1",
  trace_id: "trace_test",
  request_id: "req_test",
  user_prompt: "Open revenue operating surface.",
  detected_intent: "surface",
  selected_skill: "workflow_surface",
  agent_plan: plan,
  tool_calls: [],
  generated_sql: [],
  validation_result: validation,
  final_response: { success: true, tool_results: [{ success: true }] },
  latency: 1200,
  token_usage: null,
  error_code: validation.errors[0]?.code ?? null,
  confidence: 0.82,
  cost_per_request: null,
  clarification_requested: false,
  created_at: "2026-08-25T00:00:00.000Z",
});

const metrics = dashboardMetricsFromTraces([
  trace(mergeValidation(planValidation, judgmentValidation(accepted))),
  trace(merged),
]);
check("one rejection in two runs reads as 0.5", metrics.validation_failure_rate === 0.5, `got ${metrics.validation_failure_rate}`);
check("error_code is greppable in the trace", trace(merged).error_code === "INVALID_JUDGMENT");
check("tool_failure_rate stays 0 because the tool did succeed", metrics.tool_failure_rate === 0);

console.log(
  failed === 0
    ? `\n  ${green("PASS")} — judgment rejections reach the trace and the dashboard\n`
    : `\n  ${red(`FAIL — ${failed} check(s)`)}\n`,
);
process.exit(failed === 0 ? 0 : 1);
