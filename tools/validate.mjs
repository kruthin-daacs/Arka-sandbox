#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { validateJudgment } from "../lib/lab/validate.ts";

const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(
    "usage: node tools/validate.mjs [facts.json] [judgment.json] [recipe.json]\n" +
      "defaults: lab/fixtures/revenue/2025-06.facts.json lab/expected/revenue/2025-06.judgment.json lab/recipes/revenue.surface.recipe.json",
  );
  process.exit(0);
}

const [
  factsPath = "lab/fixtures/revenue/2025-06.facts.json",
  judgmentPath = "lab/expected/revenue/2025-06.judgment.json",
  recipePath = "lab/recipes/revenue.surface.recipe.json",
] = args;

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
