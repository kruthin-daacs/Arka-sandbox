#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";

import { loadRecipePair, isLibraryError } from "../lib/agents/library.ts";
import { platingPlan } from "../lib/agents/render.ts";
import { validateJudgment } from "../lib/lab/validate.ts";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const values = args.filter((a) => !a.startsWith("--"));

const skillName = values[0] ?? "revenue-surface";
const factsPath = values[1] ?? "lab/fixtures/revenue/2025-06.facts.json";
const judgmentPath = values[2] ?? "lab/expected/revenue/2025-06.judgment.json";
const outIndex = args.indexOf("--out");
const outPath = outIndex >= 0 ? args[outIndex + 1] : null;
const recipeIndex = args.indexOf("--recipe");
const explicitRecipePath = recipeIndex >= 0 ? args[recipeIndex + 1] : null;
const WORDS_ONLY = new Set([
  "flag-callout",
  "theory-statement",
  "verdict-callout",
  "save-list",
]);

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(red(`could not read JSON at ${path} — ${error.message}`));
    process.exit(2);
  }
}

function compactFacts(facts) {
  const goal = facts.goal ?? {};
  const period = facts.period ?? {};
  return {
    workflow: facts.workflow ?? null,
    shape: facts.shape ?? null,
    period,
    goal,
    guardrails: Array.isArray(facts.guardrails) ? facts.guardrails.length : 0,
    movements: Array.isArray(facts.movements)
      ? facts.movements.map((m) => ({
          name: m.name,
          kind: m.kind,
          value: m.value,
          prior_value: m.prior_value,
        }))
      : [],
    concentration: Array.isArray(facts.concentration)
      ? facts.concentration.map((c) => ({
          movement: c.movement,
          segment: c.segment,
          over_index: c.over_index,
        }))
      : [],
    trend_series: facts.trend && typeof facts.trend === "object" ? Object.keys(facts.trend) : [],
    leading: facts.leading ?? null,
    act_candidates: Array.isArray(facts.act_candidates) ? facts.act_candidates.length : 0,
    gaps: Array.isArray(facts.gaps) ? facts.gaps : [],
  };
}

const pair = await loadRecipePair(skillName);
if (isLibraryError(pair)) {
  console.error(red(pair.error));
  process.exit(2);
}

const facts = readJson(factsPath);
const judgment = readJson(judgmentPath);
const recipePath = explicitRecipePath ?? judgment._recipe ?? null;
if (recipePath) {
  const recipe = readJson(recipePath);
  pair.spec = recipe;
}
const verdict = validateJudgment({ recipe: pair.spec, facts, judgment });
const plating = platingPlan({
  recipe: pair.spec,
  facts,
  judgment: verdict.ok ? judgment : null,
});

const trace = {
  skill: pair.id,
  recipeId: pair.spec.recipe_id ?? pair.id,
  factsPath,
  judgmentPath,
  recipePath: recipePath ?? "(from skill frontmatter)",
  renderable: verdict.ok,
  factsSummary: compactFacts(facts),
  recipe: {
    slots: pair.spec.slots.map((slot) => ({
      id: slot.id,
      atoms: slot.atoms ?? [],
      conditional_atoms: slot.conditional_atoms ?? [],
      cap: slot.cap ?? null,
      skill_fills: slot.skill_fills ?? [],
    })),
    render_order: pair.spec.render_order ?? pair.spec.slots.map((s) => s.id),
  },
  judgment,
  verdict,
  plating,
};

if (flags.has("--json")) {
  const text = JSON.stringify(trace, null, 2);
  if (outPath) writeFileSync(outPath, `${text}\n`);
  else console.log(text);
  process.exit(verdict.ok ? 0 : 1);
}

console.log(`${dim("skill     ")} ${trace.skill}`);
console.log(`${dim("recipe    ")} ${trace.recipeId}`);
console.log(`${dim("facts     ")} ${factsPath}`);
console.log(`${dim("judgment  ")} ${judgmentPath}`);
console.log(`${dim("recipeSrc ")} ${trace.recipePath}`);
console.log(`${dim("renderable")} ${verdict.ok ? green("true") : red("false")}`);

const summary = trace.factsSummary;
console.log(`\n${dim("── facts summary ──")}`);
console.log(`workflow ${summary.workflow ?? "—"} · shape ${summary.shape ?? "—"}`);
console.log(`period   ${summary.period?.current ?? "—"} (${summary.period?.grain ?? "—"})`);
console.log(`goal     ${summary.goal?.metric ?? "—"} = ${summary.goal?.value ?? "—"}`);
console.log(`guards   ${summary.guardrails} · movements ${summary.movements.length} · act ${summary.act_candidates}`);
if (summary.gaps.length) {
  console.log(yellow(`gaps     ${summary.gaps.length}`));
  for (const gap of summary.gaps) console.log(yellow(`  ! ${gap}`));
}

console.log(`\n${dim("── recipe slots ──")}`);
for (const slot of trace.recipe.slots) {
  console.log(
    `  ${slot.id.padEnd(10)} atoms=${slot.atoms.join(",") || "—"} fills=${slot.skill_fills.join(",") || "—"}`,
  );
}

console.log(`\n${dim("── verdict ──")}`);
if (verdict.errors.length === 0) console.log(green("  no errors"));
for (const f of verdict.errors) console.log(red(`  ✗ [${f.slot}] ${f.code}: ${f.message}`));
if (verdict.warnings.length === 0) console.log(dim("  no warnings"));
for (const f of verdict.warnings) console.log(yellow(`  ! [${f.slot}] ${f.code}: ${f.message}`));

console.log(`\n${dim("── plating ──")}`);
console.log(`recipe ${plating.recipeId} · noun ${plating.noun ?? "—"} · slots ${plating.slots.length}`);
for (const slot of plating.slots) {
  const atoms = slot.atoms
    .map((a) => {
      if (WORDS_ONLY.has(a.atom)) return `${a.atom}:fills`;
      return `${a.atom}${a.data === null ? ":empty" : ""}`;
    })
    .join(", ");
  console.log(`  ${slot.id.padEnd(10)} judged=${String(slot.judged).padEnd(5)} atoms=${atoms || "—"}`);
}
if (plating.notes.length) {
  console.log(yellow("notes"));
  for (const note of plating.notes) console.log(yellow(`  ! ${note}`));
}

if (outPath) {
  writeFileSync(outPath, `${JSON.stringify(trace, null, 2)}\n`);
  console.log(`\n${dim("wrote")} ${outPath}`);
}

process.exit(verdict.ok ? 0 : 1);
