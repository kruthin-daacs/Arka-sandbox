#!/usr/bin/env node
/**
 * The bench: every judgment in the lab, validated, as one table.
 *
 * Pure — no servers, no model. Runs the Validator over each judgment paired with
 * its fixture, so a change to the skill's thresholds or the Validator's rules
 * shows its whole blast radius in one command rather than one file at a time.
 *
 * Pairing is by convention: a judgment named `<name>.judgment.json` is checked
 * against the FACTS fixture named in its `_facts` field, or the sibling
 * `<name>.facts.json`, or the workflow's default capture.
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { validateJudgment } from "../lib/lab/validate.ts";

const RECIPE = "lab/recipes/revenue.surface.recipe.json";
const DEFAULT_FACTS = "lab/fixtures/revenue/2025-06.facts.json";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));

/** Every *.judgment.json under lab/, recursively. */
function findJudgments(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) findJudgments(full, out);
    else if (entry.endsWith(".judgment.json")) out.push(full);
  }
  return out;
}

const judgments = findJudgments("lab").sort();
if (judgments.length === 0) {
  console.error("no *.judgment.json found under lab/");
  process.exit(2);
}

const recipe = read(RECIPE);
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const rows = [];
let failed = 0;

for (const path of judgments) {
  const judgment = read(path);
  const factsPath = judgment._facts ?? path.replace(/\.judgment\.json$/, ".facts.json");
  const facts = read(existsSync(factsPath) ? factsPath : DEFAULT_FACTS);
  const v = validateJudgment({ recipe, facts, judgment });
  if (!v.ok) failed++;

  const flag = judgment.flag ?? {};
  rows.push({
    name: path.replace(/^lab\//, "").replace(/\.judgment\.json$/, ""),
    verdict: v.ok ? "PASS" : "REJECT",
    errors: v.errors.length,
    warnings: v.warnings.length,
    tone: judgment.goal?.tone ?? "—",
    won_by: flag.won_by || "—",
    /* The codes, not the prose: what a threshold change breaks is the SET of
       violations, and that is what should be diffable between runs. */
    codes: [...new Set(v.errors.map((e) => e.code))].join(","),
  });
}

const w = (s, n) => String(s).padEnd(n);
console.log(
  `\n${w("fixture", 42)}${w("verdict", 9)}${w("err", 5)}${w("warn", 6)}${w("tone", 10)}${w("won_by", 10)}codes`,
);
console.log(dim("─".repeat(112)));
for (const r of rows) {
  const mark = r.verdict === "PASS" ? "\x1b[32mPASS\x1b[0m   " : "\x1b[31mREJECT\x1b[0m ";
  console.log(
    `${w(r.name, 42)}${mark}${w(r.errors, 5)}${w(r.warnings, 6)}${w(r.tone, 10)}${w(r.won_by, 10)}${dim(r.codes)}`,
  );
}
console.log(dim(`\n${rows.length} judgment(s), ${failed} rejected.\n`));

/* Non-zero only when something that should render does not. The broken fixtures
   are SUPPOSED to be rejected, so a bench where they pass is the real failure —
   that is a golden-file question, not an exit code, and belongs in phase 1. */
process.exit(0);
