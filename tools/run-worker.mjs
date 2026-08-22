#!/usr/bin/env node

import { readFileSync } from "node:fs";

import { loadRecipePair, isLibraryError } from "../lib/agents/library.ts";
import { runWorker } from "../lib/agents/worker.ts";
import { judgmentTarget } from "../lib/agents/model.ts";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith("--")));

const skillName = args[0] ?? "revenue-surface";
const factsPath = args[1] ?? "lab/fixtures/revenue/2025-06.facts.json";
const goldenPath = "lab/expected/revenue/2025-06.judgment.json";

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;

const pair = await loadRecipePair(skillName);
if (isLibraryError(pair)) {
  console.error(red(pair.error));
  process.exit(2);
}

let facts;
try {
  facts = JSON.parse(readFileSync(factsPath, "utf8"));
} catch (error) {
  console.error(red(`could not read FACTS at ${factsPath} — ${error.message}`));
  process.exit(2);
}

console.log(`${dim("skill  ")} ${skillName}  ${dim(`(recipe ${pair.spec.recipe_id ?? "?"})`)}`);
console.log(`${dim("facts  ")} ${factsPath}`);
console.log(`${dim("slots  ")} ${pair.spec.slots.map((s) => s.id).join(" · ")}`);
console.log(`${dim("model  ")} ${judgmentTarget()}`);
console.log(dim("running…\n"));

const started = Date.now();
const result = await runWorker({ pair, facts });
const seconds = ((Date.now() - started) / 1000).toFixed(1);

if (result.error) {
  console.error(red(result.error));
  process.exit(1);
}

console.log(
  `${dim("attempts")} ${result.attempts}   ${dim("elapsed")} ${seconds}s   ` +
    (result.renderable ? green("RENDERABLE") : red("REJECTED — would not render")),
);

for (const f of result.verdict.errors) console.log(red(`  ✗ [${f.slot}] ${f.code}: ${f.message}`));
for (const f of result.verdict.warnings) console.log(yellow(`  ! [${f.slot}] ${f.code}: ${f.message}`));

if (result.judgment) {
  console.log(`\n${dim("── judgment ──")}`);
  console.log(JSON.stringify(result.judgment, null, 2));
}


if (flags.has("--diff") && result.judgment) {
  let golden;
  try {
    golden = JSON.parse(readFileSync(goldenPath, "utf8"));
  } catch {
    console.log(dim("\nno golden judgment to compare against"));
    process.exit(result.renderable ? 0 : 1);
  }

  const checks = [
    ["goal.tone", golden.goal?.tone, result.judgment.goal?.tone],
    ["operation.lead_mover", golden.operation?.lead_mover, result.judgment.operation?.lead_mover],
    [
      "operation.concentration.unusual",
      golden.operation?.concentration?.unusual,
      result.judgment.operation?.concentration?.unusual,
    ],
    ["coming.mode", golden.coming?.mode, result.judgment.coming?.mode],
    ["flag.won_by", golden.flag?.won_by, result.judgment.flag?.won_by],
    ["flag.slot", golden.flag?.slot, result.judgment.flag?.slot],
  ];

  console.log(`\n${dim("── vs golden (judgment calls, not phrasing) ──")}`);
  let agreed = 0;
  for (const [path, want, got] of checks) {
    const same = JSON.stringify(want) === JSON.stringify(got);
    if (same) agreed += 1;
    console.log(
      `  ${same ? green("=") : red("≠")} ${path.padEnd(34)} ${dim("golden")} ${JSON.stringify(want)}  ${dim("worker")} ${JSON.stringify(got)}`,
    );
  }
  console.log(`  ${agreed}/${checks.length} judgment calls agree`);
}

process.exit(result.renderable ? 0 : 1);
