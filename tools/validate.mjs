#!/usr/bin/env node
/**
 * Run the Validator over a judgment. Pure — no servers, no model, no network.
 *
 *   node tools/validate.mjs lab/fixtures/revenue/2025-06.facts.json \
 *                           lab/expected/revenue/2025-06.judgment.json
 *
 * Exits 1 when the judgment would be rejected, so it works in CI as-is.
 */
import { readFileSync } from "node:fs";
import { validateJudgment } from "../lib/lab/validate.ts";

const [factsPath, judgmentPath, recipePath = "lab/recipes/revenue.surface.recipe.json"] =
  process.argv.slice(2);

if (!factsPath || !judgmentPath) {
  console.error("usage: node tools/validate.mjs <facts.json> <judgment.json> [recipe.json]");
  process.exit(2);
}

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const verdict = validateJudgment({
  recipe: read(recipePath),
  facts: read(factsPath),
  judgment: read(judgmentPath),
});

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;

console.log(`\n${dim(judgmentPath)}`);
console.log(
  verdict.ok
    ? green(`  PASS — renders. ${verdict.warnings.length} warning(s).`)
    : red(`  REJECTED — does not render. ${verdict.errors.length} error(s).`),
);

for (const f of verdict.errors) console.log(`  ${red("×")} ${dim(`[${f.slot}/${f.code}]`)} ${f.message}`);
for (const f of verdict.warnings) console.log(`  ${yellow("!")} ${dim(`[${f.slot}/${f.code}]`)} ${f.message}`);
console.log();

process.exit(verdict.ok ? 0 : 1);
